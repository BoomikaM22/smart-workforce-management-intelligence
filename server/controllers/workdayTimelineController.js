const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const { isAdmin, isManager } = require('../middleware/auth');
const workdayTimelineService = require('../services/workdayTimelineService');

function handleErr(res, err) {
  return res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || 'Unable to load workday timeline.'
  });
}

exports.getMyTimeline = async (req, res) => {
  try {
    // Strictly bind to authenticated session identity; ignore any client-supplied employeeId
    const data = await workdayTimelineService.buildEmployeeTimeline({
      employeeDoc: req.user,
      date: req.query.date,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      tzOffsetMinutes: req.query.tzOffsetMinutes,
      category: req.query.category || 'all',
      search: req.query.search || '',
      page: req.query.page,
      limit: req.query.limit
    });
    res.json({ success: true, ...data });
  } catch (err) {
    handleErr(res, err);
  }
};

exports.getDepartmentTimeline = async (req, res) => {
  try {
    const admin = isAdmin(req.user);
    const requestedDept = req.query.department || null;

    if (!admin) {
      if (requestedDept && requestedDept !== 'all' && requestedDept !== req.user.department) {
        return res.status(403).json({
          success: false,
          message: `Forbidden: Managers cannot view timeline data for department "${requestedDept}".`
        });
      }
      if (requestedDept === 'all') {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Organization-wide timeline overview requires administrator privileges.'
        });
      }
    }

    const effectiveDept = admin ? (requestedDept || 'Engineering') : req.user.department;
    const data = await workdayTimelineService.getDepartmentOverview({
      department: effectiveDept,
      isAdmin: admin,
      date: req.query.date,
      tzOffsetMinutes: req.query.tzOffsetMinutes,
      search: req.query.search || '',
      attendanceStatus: req.query.attendanceStatus || 'all',
      page: req.query.page,
      limit: req.query.limit
    });

    res.json({ success: true, ...data });
  } catch (err) {
    handleErr(res, err);
  }
};

exports.getEmployeeTimeline = async (req, res) => {
  try {
    const rawId = String(req.params.employeeId || '').trim();
    if (!rawId) {
      return res.status(400).json({ success: false, message: 'employeeId is required.' });
    }

    const query = mongoose.Types.ObjectId.isValid(rawId)
      ? { $or: [{ _id: rawId }, { employeeIdCode: rawId }] }
      : { employeeIdCode: rawId };

    const target = await Employee.findOne(query).select('-password -refreshTokens').lean();
    if (!target) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    const admin = isAdmin(req.user);
    const manager = isManager(req.user);
    const isSelf = String(target._id) === String(req.user._id);

    if (!admin) {
      if (manager) {
        if (target.department !== req.user.department && !isSelf) {
          return res.status(403).json({
            success: false,
            message: 'Forbidden: Managers can only inspect timelines within their own department.'
          });
        }
      } else if (!isSelf) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Employees may only access their own workday timeline.'
        });
      }
    }

    const data = await workdayTimelineService.buildEmployeeTimeline({
      employeeDoc: target,
      date: req.query.date,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      tzOffsetMinutes: req.query.tzOffsetMinutes,
      category: req.query.category || 'all',
      search: req.query.search || '',
      page: req.query.page,
      limit: req.query.limit
    });

    res.json({ success: true, ...data });
  } catch (err) {
    handleErr(res, err);
  }
};
