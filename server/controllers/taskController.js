const Task     = require('../models/Task');
const Employee = require('../models/Employee');
const mongoose = require('mongoose');
const crypto   = require('crypto');
const mlService = require('../services/mlService');
const smartAssignmentService = require('../services/smartAssignmentService');
const { isAdmin, isManager } = require('../middleware/auth');
const { logAuditEvent } = require('../utils/auditLogger');

exports.getAllTasks = async (req, res) => {
  try {
    const filter = {};
    if (req.query.empId) filter.assignedTo = req.query.empId;
    if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
    if (req.query.priority && req.query.priority !== 'all') filter.priority = req.query.priority;
    if (req.query.hasComputedMetrics !== undefined) {
      filter.hasComputedMetrics = req.query.hasComputedMetrics === 'true';
    }
    if (req.query.isContainer !== undefined) {
      filter.isContainer = req.query.isContainer === 'true';
    }
    if (req.query.projectId) {
      filter.projectId = req.query.projectId;
    }

    // Role-based Department Isolation for Tasks
    if (!req.user?.isAdmin) {
      const isMgr = req.user?.role === 'Manager' || req.user?.role === 'Department Manager' || String(req.user?.role).toLowerCase() === 'manager';
      if (isMgr && req.user?.department) {
        const deptEmps = await Employee.find({ department: req.user.department }).select('_id').lean();
        const deptEmpIds = deptEmps.map(e => e._id);
        const deptFilter = { $or: [{ department: req.user.department }, { assignedTo: { $in: deptEmpIds } }] };
        if (filter.$or) {
          filter.$and = [{ $or: filter.$or }, deptFilter];
          delete filter.$or;
        } else {
          Object.assign(filter, deptFilter);
        }
      }
    }
    if (req.query.search) {
      const q = req.query.search.trim();
      filter.$or = [
        { title: { $regex: q, $options: 'i' } },
        { externalId: { $regex: q, $options: 'i' } },
        { projectId: { $regex: q, $options: 'i' } }
      ];
    }

    const page = parseInt(req.query.page) || 1;
    const limit = req.query.limit === 'all' ? 1000 : (parseInt(req.query.limit) || 50);
    const skip = (page - 1) * limit;

    const [tasks, total] = await Promise.all([
      Task.find(filter)
        .populate('assignedTo', 'name role department')
        .sort('-createdAt')
        .skip(skip)
        .limit(limit)
        .lean(),
      filter.title || filter.externalId || filter.projectId || filter.status || filter.priority
        ? Task.countDocuments(filter)
        : Task.estimatedDocumentCount()
    ]);

    // Format tasks with computed duration variance
    const enrichedTasks = tasks.map(t => {
      let varianceHours = null;
      if (t.plannedSeconds && t.elapsedSeconds) {
        varianceHours = Number(((t.elapsedSeconds - t.plannedSeconds) / 3600).toFixed(2));
      }
      return {
        ...t,
        id: t.externalId || t._id,
        varianceHours,
        isDatasetTask: !!t.sourceDataset,
        metricsStatus: t.hasComputedMetrics ? 'Computed Metrics Available' : 'Base Task (No Overlay)'
      };
    });

    if (req.query.paginate === 'true' || req.query.page) {
      return res.json({
        tasks: enrichedTasks,
        total,
        page,
        totalPages: Math.ceil(total / limit)
      });
    }

    res.set('X-Total-Count', total);
    res.set('X-Total-Pages', Math.ceil(total / limit));
    res.json(enrichedTasks);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getTask = async (req, res) => {
  try {
    const id = req.params.id;
    let task = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      task = await Task.findById(id).populate('assignedTo', 'name role department').lean();
    }
    if (!task) {
      task = await Task.findOne({ externalId: id }).populate('assignedTo', 'name role department').lean();
    }

    if (!task) return res.status(404).json({ message: 'Task not found.' });

    // Look up project info
    const db = mongoose.connection.db;
    let project = null;
    if (task.projectId) {
      project = await db.collection('projects').findOne({ externalId: task.projectId });
    }

    // Look up declaration count for this task
    let declarationCount = 0;
    const taskUuid = task.externalId || (task._id ? task._id.toString() : null);
    if (taskUuid) {
      declarationCount = await db.collection('activities').countDocuments({ taskId: taskUuid });
    }

    let varianceHours = null;
    if (task.plannedSeconds && task.elapsedSeconds) {
      varianceHours = Number(((task.elapsedSeconds - task.plannedSeconds) / 3600).toFixed(2));
    }

    res.json({
      ...task,
      project: project ? {
        externalId: project.externalId,
        name: project.name,
        plannedDuration: project.plannedDuration,
        elapsedDuration: project.elapsedDuration
      } : null,
      declarationCount,
      varianceHours,
      metricsStatus: task.hasComputedMetrics ? 'Computed Duration Metrics Overlaid' : 'Base Task Preserved'
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createTask = async (req, res) => {
  try {
    const taskData = { ...req.body, assignedBy: req.user._id };
    if (!taskData.externalId) {
      taskData.externalId = 'task_' + crypto.randomUUID();
    }

    // Phase 3 Machine Learning Task Duration Overlay
    if (req.body.plannedHours && Number(req.body.plannedHours) > 0) {
      try {
        const mlRes = await mlService.predictTaskDuration({
          planned_hours: Number(req.body.plannedHours),
          project_id: req.body.project || undefined,
          task_title: req.body.title,
          is_container: !!req.body.isContainer
        });
        const pred = mlRes?.prediction || mlRes;
        if (pred && pred.predicted_duration_hours !== undefined) {
          taskData.mlPredictedHours = pred.predicted_duration_hours;
          taskData.mlPlanningWindow = pred.confidence_interval_hours || pred.planning_range_hours;
          taskData.mlPredictionModel = pred.model_name;
        }
      } catch (mlErr) {
        // Non-blocking: continue task creation even if ML microservice is busy
        console.warn('ML Task Duration inference overlay notice:', mlErr.message);
      }
    }

    const task = await Task.create(taskData);

    // Increment employee tasksAssigned counter
    if (task.assignedTo) {
      await Employee.findByIdAndUpdate(task.assignedTo, { $inc: { tasksAssigned: 1 } });
    }

    await task.populate('assignedTo', 'name role email department');

    // Phase 4: Record initial assignment in assignmentHistory
    if (task.assignedTo) {
      task.assignmentHistory = [{
        employeeId: task.assignedTo._id,
        employeeName: task.assignedTo.name,
        assignedBy: req.user._id,
        assignedByName: req.user.name,
        mode: req.body.assignmentMode || 'manual',
        score: typeof req.body.assignmentScore === 'number' ? req.body.assignmentScore : undefined,
        reason: req.body.assignmentReason || 'Initial task creation assignment',
        timestamp: new Date()
      }];
      await task.save();
    }

    // Audit log
    await logAuditEvent(req, {
      action: 'TASK_CREATE',
      targetModel: 'Task',
      targetId: task._id,
      description: `Task "${task.title}" created with planned duration ${task.plannedHours || 0}h`
    });

    // Real-time dispatch via Socket.IO
    if (req.io && task.assignedTo) {
      req.io.to(`user_${task.assignedTo._id || task.assignedTo}`).emit('task_assigned', task);
    }

    res.status(201).json(task);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.updateTask = async (req, res) => {
  try {
    const task = await Task.findByIdAndUpdate(req.params.id, req.body, { new: true })
      .populate('assignedTo', 'name role');
    if (!task) return res.status(404).json({ message: 'Task not found.' });
    res.json(task);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.completeTask = async (req, res) => {
  try {
    const task = await Task.findByIdAndUpdate(
      req.params.id,
      { status: 'completed', completedAt: new Date() },
      { new: true }
    );
    if (!task) return res.status(404).json({ message: 'Task not found.' });

    // Increment employee tasksDone counter
    if (task.assignedTo) {
      await Employee.findByIdAndUpdate(task.assignedTo, { $inc: { tasksDone: 1 } });
    }

    res.json(task);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.deleteTask = async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found.' });

    // Authorization: only Admin, Manager, or task assigner can delete
    if (!req.user.isAdmin && req.user.role !== 'Manager' && String(task.assignedBy) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Unauthorized to delete this task.' });
    }

    await Task.findByIdAndDelete(req.params.id);
    res.json({ message: 'Task deleted.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Phase 4 Smart Task Assignment Endpoints ───────────────────────────────────
exports.recommendAssignee = async (req, res) => {
  try {
    const result = await smartAssignmentService.recommendAssignees({
      user: req.user,
      taskId: req.body.taskId || req.query.taskId,
      title: req.body.title,
      description: req.body.description,
      priority: req.body.priority,
      plannedHours: req.body.plannedHours,
      department: req.body.department,
      project: req.body.project,
      requiredSkills: req.body.requiredSkills,
      limit: req.body.limit
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

exports.assignTask = async (req, res) => {
  try {
    const task = await smartAssignmentService.assignTaskToEmployee({
      req,
      taskId: req.params.id,
      employeeId: req.body.employeeId,
      mode: req.body.mode || 'smart_recommended',
      score: req.body.score,
      reason: req.body.reason
    });
    res.json({ success: true, task });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

exports.getAssignmentHistory = async (req, res) => {
  try {
    const id = req.params.id;
    let task = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      task = await Task.findById(id).select('title department assignedTo assignmentHistory').lean();
    }
    if (!task) {
      task = await Task.findOne({ externalId: id }).select('title department assignedTo assignmentHistory').lean();
    }
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found.' });
    }

    // RBAC check: Admin, Manager of same department, or assigned employee
    if (!isAdmin(req.user)) {
      if (isManager(req.user)) {
        if (task.department && req.user.department && task.department !== req.user.department) {
          return res.status(403).json({ success: false, message: 'Forbidden: Task belongs to another department.' });
        }
      } else if (String(task.assignedTo) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Forbidden: You can only view assignment history for your own tasks.' });
      }
    }

    res.json({
      success: true,
      taskId: task._id,
      title: task.title,
      assignmentHistory: (task.assignmentHistory || []).slice().reverse()
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
