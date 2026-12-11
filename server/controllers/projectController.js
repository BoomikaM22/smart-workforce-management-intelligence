const Project = require('../models/Project');
const Task = require('../models/Task');
const { isAdmin, isManager } = require('../middleware/auth');
const { logAuditEvent } = require('../utils/auditLogger');

exports.listProjects = async (req, res) => {
  try {
    const { page = 1, limit = 20, search = '', department = '' } = req.query;
    const query = {};

    if (!isAdmin(req.user)) {
      if (isManager(req.user)) {
        query.$or = [
          { department: req.user.department },
          { sourceDataset: 'GRYZZLY_28114247' }
        ];
      } else {
        const myTaskProjIds = await Task.distinct('projectId', { assignedTo: req.user._id });
        query.$or = [
          { owner: req.user._id },
          { externalId: { $in: myTaskProjIds.filter(Boolean) } }
        ];
      }
    } else if (department && department !== 'All') {
      query.department = String(department).trim();
    }

    if (search && String(search).trim()) {
      const safe = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.name = safe;
    }

    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
    const safePage = Math.max(1, Number(page) || 1);
    const skip = (safePage - 1) * safeLimit;

    const [projects, total] = await Promise.all([
      Project.find(query).sort({ updatedAt: -1, _id: -1 }).skip(skip).limit(safeLimit).lean(),
      Project.countDocuments(query)
    ]);

    res.json({ success: true, total, page: safePage, limit: safeLimit, projects });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createProject = async (req, res) => {
  try {
    if (!isAdmin(req.user) && !isManager(req.user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Manager or Admin required.' });
    }
    const { name, description, department, status, startDate, dueDate } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Project name is required.' });
    }

    const targetDept = isAdmin(req.user) ? (department || req.user.department || 'Engineering') : req.user.department;
    const project = await Project.create({
      name: name.trim(),
      description: String(description || ''),
      department: targetDept,
      owner: req.user._id,
      status: status || 'active',
      startDate: startDate ? new Date(startDate) : null,
      dueDate: dueDate ? new Date(dueDate) : null,
      sourceDataset: 'INTERNAL'
    });

    await logAuditEvent(req, {
      actor: req.user,
      action: 'PROJECT_CREATED',
      targetModel: 'Project',
      targetId: project._id,
      description: `Project "${project.name}" created in ${targetDept}`
    });

    res.status(201).json({ success: true, project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getProjectTasks = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id).lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found.' });

    if (!isAdmin(req.user) && isManager(req.user)) {
      if (project.department && req.user.department && project.department !== req.user.department && project.sourceDataset !== 'GRYZZLY_28114247') {
        return res.status(403).json({ success: false, message: `Forbidden: Project belongs to ${project.department}.` });
      }
    }

    const taskFilter = project.externalId
      ? { $or: [{ projectId: project.externalId }, { project: project.name }] }
      : { project: project.name };

    if (!isAdmin(req.user) && !isManager(req.user)) {
      taskFilter.assignedTo = req.user._id;
    }

    const tasks = await Task.find(taskFilter)
      .populate('assignedTo', 'name email employeeIdCode department')
      .limit(100)
      .lean();

    res.json({ success: true, project, tasks });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
