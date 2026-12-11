const Task     = require('../models/Task');
const Employee = require('../models/Employee');
const NotificationLog = require('../models/NotificationLog');
const mongoose = require('mongoose');
const crypto   = require('crypto');
const mlService = require('../services/mlService');
const smartAssignmentService = require('../services/smartAssignmentService');
const { isAdmin, isManager } = require('../middleware/auth');
const { logAuditEvent } = require('../utils/auditLogger');

exports.getAllTasks = async (req, res) => {
  try {
    const andClauses = [];
    if (req.query.empId) {
      andClauses.push({ assignedTo: req.query.empId });
    }
    if (req.query.status && req.query.status !== 'all') {
      if (req.query.status === 'pending_approval') {
        andClauses.push({ status: 'submitted' });
      } else if (req.query.status === 'assigned') {
        andClauses.push({ status: { $in: ['pending', 'reopened'] } });
      } else {
        andClauses.push({ status: req.query.status });
      }
    }
    if (req.query.priority && req.query.priority !== 'all') {
      andClauses.push({ priority: req.query.priority });
    }
    if (req.query.hasComputedMetrics !== undefined) {
      andClauses.push({ hasComputedMetrics: req.query.hasComputedMetrics === 'true' });
    }
    if (req.query.isContainer !== undefined) {
      andClauses.push({ isContainer: req.query.isContainer === 'true' });
    }
    if (req.query.projectId) {
      andClauses.push({ projectId: req.query.projectId });
    }
    if (req.query.startDate || req.query.endDate) {
      const df = {};
      if (req.query.startDate) df.$gte = new Date(req.query.startDate);
      if (req.query.endDate) df.$lte = new Date(req.query.endDate);
      andClauses.push({ createdAt: df });
    }

    // Role-based Department & Self Isolation for Tasks
    if (!isAdmin(req.user)) {
      if (isManager(req.user)) {
        if (!req.user.department) {
          return res.status(403).json({ success: false, message: 'Forbidden: No department assigned to manager.' });
        }
        if (req.query.department && req.query.department !== 'all' && req.query.department !== req.user.department) {
          return res.status(403).json({ success: false, message: `Forbidden: Managers can only access tasks in ${req.user.department}.` });
        }
        const deptEmps = await Employee.find({ department: req.user.department }).select('_id').lean();
        const deptEmpIds = deptEmps.map(e => e._id);
        andClauses.push({
          $or: [
            { department: req.user.department },
            { assignedTo: { $in: deptEmpIds } }
          ]
        });
      } else {
        andClauses.push({ assignedTo: req.user._id });
      }
    } else if (req.query.department && req.query.department !== 'all') {
      andClauses.push({ department: req.query.department });
    }

    if (req.query.search && req.query.search.trim()) {
      const q = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      andClauses.push({
        $or: [
          { title: { $regex: q, $options: 'i' } },
          { externalId: { $regex: q, $options: 'i' } },
          { projectId: { $regex: q, $options: 'i' } },
          { project: { $regex: q, $options: 'i' } }
        ]
      });
    }

    const filter = andClauses.length > 0 ? (andClauses.length === 1 ? andClauses[0] : { $and: andClauses }) : {};

    const page = parseInt(req.query.page) || 1;
    const limit = req.query.limit === 'all' ? 1000 : (parseInt(req.query.limit) || 50);
    const skip = (page - 1) * limit;

    const [tasks, total] = await Promise.all([
      Task.find(filter)
        .populate('assignedTo', 'name email employeeIdCode role department')
        .sort('-createdAt')
        .skip(skip)
        .limit(limit)
        .lean(),
      andClauses.length > 0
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

    const access = await verifyTaskAccess(task, req.user);
    if (!access.allowed) {
      return res.status(403).json({ success: false, message: access.message });
    }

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
    if (!isAdmin(req.user) && !isManager(req.user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Only Managers and Administrators can create tasks.' });
    }

    const taskData = { ...req.body, assignedBy: req.user._id };

    if (isManager(req.user) && !isAdmin(req.user)) {
      if (req.body.department && req.body.department !== req.user.department) {
        return res.status(403).json({ success: false, message: `Forbidden: Managers can only create tasks in ${req.user.department}.` });
      }
      taskData.department = req.user.department;
      if (req.body.assignedTo) {
        const targetEmp = await Employee.findById(req.body.assignedTo).select('department name email').lean();
        if (!targetEmp) {
          return res.status(404).json({ success: false, message: 'Assigned employee not found.' });
        }
        if (targetEmp.department !== req.user.department) {
          return res.status(403).json({ success: false, message: `Forbidden: Cannot assign tasks to employees outside ${req.user.department}.` });
        }
      }
    }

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

    // Real-time dispatch & notification
    if (task.assignedTo) {
      if (req.io) {
        req.io.to(`user_${task.assignedTo._id || task.assignedTo}`).emit('task_assigned', task);
      }
      try {
        const notif = await NotificationLog.create({
          employee: task.assignedTo._id || task.assignedTo,
          employeeName: task.assignedTo.name || 'Employee',
          employeeEmail: task.assignedTo.email,
          department: task.department || task.assignedTo.department || req.user.department,
          recipient: task.assignedTo.email || 'employee@company.com',
          notificationType: 'task_assigned',
          emailSubject: `New Task Assigned: ${task.title}`,
          emailBodyPreview: `Assigned by ${req.user.name} (Priority: ${task.priority || 'medium'})`,
          deliveryStatus: 'sent',
          sentAt: new Date()
        });
        if (req.io) {
          req.io.to(`user_${task.assignedTo._id || task.assignedTo}`).emit('notification', notif);
        }
      } catch (e) { /* non-blocking */ }
    }

    res.status(201).json(task);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const ADMIN_MGR_UPDATABLE_FIELDS = new Set([
  'title', 'description', 'priority', 'status', 'dueDate',
  'plannedHours', 'project', 'isContainer', 'requiredSkills'
]);
const EMPLOYEE_UPDATABLE_FIELDS = new Set(['status']);
const VALID_TASK_STATUSES = new Set(['pending', 'in-progress', 'completed']);
const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);

function hasUnsafeOperators(obj) {
  if (!obj || typeof obj !== 'object') return false;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) return true;
    if (typeof obj[key] === 'object' && obj[key] !== null && hasUnsafeOperators(obj[key])) return true;
  }
  return false;
}

async function verifyTaskAccess(task, user) {
  if (isAdmin(user)) return { allowed: true };
  if (isManager(user)) {
    let taskDept = task.department;
    if (!taskDept && task.assignedTo) {
      const assignee = await Employee.findById(task.assignedTo).select('department').lean();
      taskDept = assignee?.department;
    }
    if (taskDept && user.department && taskDept !== user.department) {
      return { allowed: false, message: `Forbidden: Managers can only access tasks in their own department (${user.department}).` };
    }
    return { allowed: true };
  }
  if (task.assignedTo && String(task.assignedTo) === String(user._id)) {
    return { allowed: true };
  }
  return { allowed: false, message: 'Forbidden: Employees can only modify their own assigned tasks.' };
}

exports.updateTask = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid task ID format.' });
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ message: 'Invalid request payload.' });
    }
    if (hasUnsafeOperators(req.body)) {
      return res.status(400).json({ message: 'Unsafe query operators are not permitted in payload.' });
    }

    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found.' });

    const access = await verifyTaskAccess(task, req.user);
    if (!access.allowed) {
      return res.status(403).json({ success: false, message: access.message });
    }

    const isPrivileged = isAdmin(req.user) || isManager(req.user);
    const allowedSet = isPrivileged ? ADMIN_MGR_UPDATABLE_FIELDS : EMPLOYEE_UPDATABLE_FIELDS;

    const incomingKeys = Object.keys(req.body);
    if (incomingKeys.length === 0) {
      return res.status(400).json({ message: 'No updatable fields provided.' });
    }

    const disallowedKeys = incomingKeys.filter(k => !allowedSet.has(k));
    if (disallowedKeys.length > 0) {
      return res.status(403).json({
        message: `Forbidden: You are not permitted to modify protected or disallowed fields (${disallowedKeys.join(', ')}).`
      });
    }

    const sanitizedUpdate = {};
    for (const key of incomingKeys) {
      const val = req.body[key];
      if (key === 'status') {
        if (!VALID_TASK_STATUSES.has(val)) {
          return res.status(400).json({ message: 'Invalid task status value.' });
        }
        sanitizedUpdate.status = val;
        if (val === 'completed' && !task.completedAt) {
          sanitizedUpdate.completedAt = new Date();
        }
      } else if (key === 'priority') {
        if (!VALID_PRIORITIES.has(val)) {
          return res.status(400).json({ message: 'Invalid task priority value.' });
        }
        sanitizedUpdate.priority = val;
      } else if (key === 'plannedHours') {
        const num = Number(val);
        if (isNaN(num) || num < 0) {
          return res.status(400).json({ message: 'plannedHours must be a non-negative number.' });
        }
        sanitizedUpdate.plannedHours = num;
      } else {
        sanitizedUpdate[key] = val;
      }
    }

    const updated = await Task.findByIdAndUpdate(
      task._id,
      { $set: sanitizedUpdate },
      { new: true, runValidators: true }
    ).populate('assignedTo', 'name role department');

    await logAuditEvent(req, {
      action: 'TASK_UPDATED',
      targetModel: 'Task',
      targetId: task._id,
      description: `Task "${task.title}" updated fields [${incomingKeys.join(', ')}] by ${req.user.name}`
    });

    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.completeTask = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid task ID format.' });
    }

    const existing = await Task.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Task not found.' });

    const access = await verifyTaskAccess(existing, req.user);
    if (!access.allowed) {
      return res.status(403).json({ message: access.message });
    }

    const wasAlreadyCompleted = existing.status === 'completed';
    const task = await Task.findByIdAndUpdate(
      existing._id,
      { $set: { status: 'completed', completedAt: existing.completedAt || new Date() } },
      { new: true }
    ).populate('assignedTo', 'name role department');

    // Increment employee tasksDone counter only on transition to completed
    if (!wasAlreadyCompleted && task.assignedTo) {
      await Employee.findByIdAndUpdate(task.assignedTo._id || task.assignedTo, { $inc: { tasksDone: 1 } });
    }

    await logAuditEvent(req, {
      action: 'TASK_COMPLETED',
      targetModel: 'Task',
      targetId: task._id,
      description: `Task "${task.title}" marked completed by ${req.user.name}`
    });

    res.json(task);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.deleteTask = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid task ID format.' });
    }

    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found.' });

    const access = await verifyTaskAccess(task, req.user);
    if (!access.allowed) {
      return res.status(403).json({ success: false, message: access.message });
    }

    // Authorization: Admin, same-department Manager, or task assigner
    if (!isAdmin(req.user)) {
      if (isManager(req.user)) {
        if (task.department && req.user.department && task.department !== req.user.department) {
          return res.status(403).json({ message: 'Forbidden: Cannot delete tasks outside your department.' });
        }
      } else if (String(task.assignedBy) !== String(req.user._id)) {
        return res.status(403).json({ message: 'Unauthorized to delete this task.' });
      }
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
    const access = await verifyTaskAccess(task, req.user);
    if (!access.allowed) {
      return res.status(403).json({ success: false, message: access.message });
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

// ── Extended Task Submission & Review Lifecycle ───────────────────────────────
exports.submitTaskWork = async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ success: false, message: 'Task not found.' });

    const access = await verifyTaskAccess(task, req.user);
    if (!access.allowed) {
      return res.status(403).json({ success: false, message: access.message });
    }

    const { summary, artifactUrl = '' } = req.body || {};
    if (!summary || typeof summary !== 'string' || !summary.trim()) {
      return res.status(400).json({ success: false, message: 'Submission summary is required.' });
    }

    task.workSubmissions = task.workSubmissions || [];
    task.workSubmissions.push({
      submittedBy: req.user._id,
      summary: summary.trim().substring(0, 1000),
      artifactUrl: String(artifactUrl || '').trim().substring(0, 300),
      submittedAt: new Date(),
      reviewStatus: 'pending_review'
    });
    task.status = 'submitted';
    await task.save();

    try {
      const dept = task.department || req.user.department || 'Engineering';
      const notif = await NotificationLog.create({
        employee: req.user._id,
        employeeName: req.user.name,
        employeeEmail: req.user.email,
        department: dept,
        recipient: req.user.email || 'manager@company.com',
        notificationType: 'task_submitted',
        emailSubject: `Task Submitted for Review: ${task.title}`,
        emailBodyPreview: `${req.user.name} submitted work for "${task.title}"`,
        deliveryStatus: 'sent',
        sentAt: new Date()
      });
      if (req.io) {
        req.io.to(`dept_${dept}`).to('admin_room').emit('notification', notif);
      }
    } catch (e) { /* non-blocking */ }

    res.json({ success: true, task });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.reviewTaskSubmission = async (req, res) => {
  try {
    if (!isAdmin(req.user) && !isManager(req.user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Manager or Admin required to review submissions.' });
    }
    const task = await Task.findById(req.params.id).populate('assignedTo', 'name email department');
    if (!task) return res.status(404).json({ success: false, message: 'Task not found.' });

    const access = await verifyTaskAccess(task, req.user);
    if (!access.allowed) {
      return res.status(403).json({ success: false, message: access.message });
    }

    const assigneeId = task.assignedTo?._id || task.assignedTo;
    if (!isAdmin(req.user) && assigneeId && String(assigneeId) === String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Managers cannot review their own task submissions.' });
    }

    const { decision, reviewNotes = '' } = req.body || {};
    if (!['accepted', 'reopened'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'decision must be "accepted" or "reopened".' });
    }
    if (decision === 'reopened' && (!reviewNotes || !String(reviewNotes).trim())) {
      return res.status(400).json({ success: false, message: 'Feedback notes are required when rejecting/reopening a task submission.' });
    }

    const wasAlreadyAccepted = task.status === 'accepted' || task.status === 'completed';
    const latest = task.workSubmissions && task.workSubmissions.length > 0
      ? task.workSubmissions[task.workSubmissions.length - 1]
      : null;
    if (latest) {
      latest.reviewStatus = decision;
      latest.reviewedBy = req.user._id;
      latest.reviewNotes = String(reviewNotes || '').substring(0, 500);
      latest.reviewedAt = new Date();
    }
    task.status = decision === 'accepted' ? 'accepted' : 'reopened';
    if (decision === 'accepted' && !task.completedAt) {
      task.completedAt = new Date();
    }
    await task.save();

    if (decision === 'accepted' && !wasAlreadyAccepted && assigneeId) {
      await Employee.findByIdAndUpdate(assigneeId, { $inc: { tasksDone: 1 } });
    }

    await logAuditEvent(req, {
      action: 'TASK_REVIEWED',
      targetModel: 'Task',
      targetId: task._id,
      description: `Task "${task.title}" submission ${decision} by ${req.user.name}`
    });

    if (assigneeId) {
      try {
        const notif = await NotificationLog.create({
          employee: assigneeId,
          employeeName: task.assignedTo?.name || 'Employee',
          employeeEmail: task.assignedTo?.email,
          department: task.department || task.assignedTo?.department || req.user.department,
          recipient: task.assignedTo?.email || 'employee@company.com',
          notificationType: 'task_review',
          emailSubject: `Task Submission ${decision === 'accepted' ? 'Approved' : 'Reopened'}: ${task.title}`,
          emailBodyPreview: reviewNotes ? `Reviewer feedback: ${String(reviewNotes).slice(0, 140)}` : `Reviewed by ${req.user.name}`,
          deliveryStatus: 'sent',
          sentAt: new Date()
        });
        if (req.io) {
          req.io.to(`user_${assigneeId}`).emit('notification', notif);
        }
      } catch (e) { /* non-blocking */ }
    }

    res.json({ success: true, task });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
