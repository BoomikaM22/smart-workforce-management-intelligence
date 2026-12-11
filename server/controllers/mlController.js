const Employee   = require('../models/Employee');
const Attendance = require('../models/Attendance');
const Activity   = require('../models/Activity');
const mlService  = require('../services/mlService');
const mongoose   = require('mongoose');

const isManagerUser = (user) => {
  if (!user || !user.role) return false;
  const r = String(user.role).trim().toLowerCase();
  return r === 'manager' || r === 'department manager' || r === 'team lead';
};

const round = (val, decimals = 2) => Number(Number(val || 0).toFixed(decimals));

/**
 * POST /api/ml/predict-duration
 * Predict task completion duration based on planned hours, project, and task characteristics.
 */
exports.predictTaskDuration = async (req, res) => {
  try {
    const { task_title, planned_hours, project_id, is_container, has_parent, department } = req.body;

    if (planned_hours !== undefined && Number(planned_hours) < 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid planned_hours: planned duration cannot be negative.'
      });
    }

    const payload = {
      task_title: task_title || 'New Task',
      planned_hours: Number(planned_hours || 0),
      project_id: project_id || null,
      is_container: Boolean(is_container),
      has_parent: Boolean(has_parent),
      department: department || req.user?.department || 'Engineering'
    };

    const prediction = await mlService.predictTaskDuration(payload);
    res.json({
      success: true,
      prediction
    });
  } catch (err) {
    console.error('predictTaskDuration error:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/ml/workload-anomaly/:employeeId?
 * Detect workload anomaly score and contributing indicators for an employee.
 * Strictly enforces department and peer data isolation.
 */
exports.getEmployeeWorkloadAnomaly = async (req, res) => {
  try {
    const targetId = req.params.employeeId || req.user._id;

    const targetEmp = await Employee.findById(targetId).select('-password').lean();
    if (!targetEmp) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    // Role-based Access Control & Department Isolation
    if (!req.user.isAdmin) {
      if (isManagerUser(req.user)) {
        if (targetEmp.department !== req.user.department) {
          return res.status(403).json({
            success: false,
            message: `Unauthorized. Department Managers can only evaluate workload anomalies within their assigned department (${req.user.department}).`
          });
        }
      } else if (String(targetId) !== String(req.user._id)) {
        return res.status(403).json({
          success: false,
          message: 'Unauthorized. Employees are only permitted to view their own workload intelligence.'
        });
      }
    }

    // Aggregate real operational attendance sessions for this employee
    const attendances = await Attendance.find({ employee: targetId }).lean();
    const daysLogged = attendances.length;

    let payload = {
      user_id: targetEmp.name,
      department: targetEmp.department || 'Engineering',
      days_logged: daysLogged
    };

    if (daysLogged >= 5) {
      const dailyHours = attendances.map(a => Number((a.totalWorkingMinutes || 0) / 60));
      const meanH = dailyHours.reduce((a, b) => a + b, 0) / daysLogged;
      const variance = dailyHours.reduce((a, b) => a + Math.pow(b - meanH, 2), 0) / daysLogged;
      const stdH = Math.sqrt(variance);
      const maxH = Math.max(...dailyHours);
      const overtimeDays = dailyHours.filter(h => h > 8.5).length;
      const otRatio = overtimeDays / daysLogged;

      payload = {
        ...payload,
        daily_mean_hours: round(meanH, 2),
        daily_std_hours: round(stdH, 2),
        daily_max_hours: round(maxH, 2),
        weekly_hours: round(meanH * 5, 2),
        overtime_ratio: round(otRatio, 2),
        weekend_ratio: 0.05
      };
    }

    const anomalyResult = await mlService.detectWorkloadAnomaly(payload);

    res.json({
      success: true,
      employee: {
        id: targetEmp._id,
        name: targetEmp.name,
        email: targetEmp.email,
        role: targetEmp.role,
        department: targetEmp.department
      },
      workloadAnomaly: anomalyResult
    });
  } catch (err) {
    console.error('getEmployeeWorkloadAnomaly error:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/ml/department-workload
 * Evaluate workload anomaly across all subordinates in caller's department.
 * Restricted to Manager (scoped to their department) and Admin.
 */
exports.getDepartmentWorkloadOverview = async (req, res) => {
  try {
    let department = req.user.department;
    if (req.user.isAdmin && req.query.department) {
      department = req.query.department;
    }

    if (!department) {
      return res.status(400).json({ success: false, message: 'No department specified or assigned.' });
    }

    const team = await Employee.find({
      department,
      isSyntheticAccount: false,
      isSyntheticProfile: false
    }).select('-password').lean();

    const evaluations = [];
    let highAnomalyCount = 0;
    let elevatedCount = 0;
    let normalCount = 0;

    for (const member of team) {
      const attendances = await Attendance.find({ employee: member._id }).lean();
      const daysLogged = attendances.length;

      let payload = {
        user_id: member.name,
        department,
        days_logged: daysLogged
      };

      if (daysLogged >= 5) {
        const dailyHours = attendances.map(a => Number((a.totalWorkingMinutes || 0) / 60));
        const meanH = dailyHours.reduce((a, b) => a + b, 0) / daysLogged;
        const variance = dailyHours.reduce((a, b) => a + Math.pow(b - meanH, 2), 0) / daysLogged;
        const stdH = Math.sqrt(variance);
        const maxH = Math.max(...dailyHours);
        const overtimeDays = dailyHours.filter(h => h > 8.5).length;

        payload = {
          ...payload,
          daily_mean_hours: Number(meanH.toFixed(2)),
          daily_std_hours: Number(stdH.toFixed(2)),
          daily_max_hours: Number(maxH.toFixed(2)),
          weekly_hours: Number((meanH * 5).toFixed(2)),
          overtime_ratio: Number((overtimeDays / daysLogged).toFixed(2)),
          weekend_ratio: 0.04
        };
      }

      const resAnomaly = await mlService.detectWorkloadAnomaly(payload);
      if (resAnomaly.anomaly_category === 'High Workload Anomaly') highAnomalyCount++;
      else if (resAnomaly.anomaly_category === 'Elevated Workload') elevatedCount++;
      else normalCount++;

      evaluations.push({
        employeeId: member._id,
        name: member.name,
        role: member.role,
        productivityScore: member.productivityScore || 0,
        daysLogged,
        anomalyScore: resAnomaly.anomaly_score,
        anomalyCategory: resAnomaly.anomaly_category,
        isAnomaly: resAnomaly.is_anomaly,
        isColdStartFallback: resAnomaly.is_cold_start_fallback,
        fallbackReason: resAnomaly.fallback_reason,
        contributingIndicators: resAnomaly.contributing_indicators,
        analyzedMetrics: resAnomaly.analyzed_metrics
      });
    }

    res.json({
      success: true,
      department,
      teamSize: team.length,
      summary: {
        normalCount,
        elevatedCount,
        highAnomalyCount,
        anomalyRate: team.length > 0 ? Number(((highAnomalyCount / team.length) * 100).toFixed(1)) : 0.0
      },
      evaluations,
      disclaimer: "Workload anomaly detection evaluates statistical work patterns only. It is NOT a medical burnout diagnosis or psychological assessment."
    });
  } catch (err) {
    console.error('getDepartmentWorkloadOverview error:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/ml/metrics
 * Retrieve empirical model comparison benchmarks, training metadata, and performance.
 */
exports.getModelMetrics = async (req, res) => {
  try {
    const metrics = await mlService.getModelMetrics();
    res.json({
      success: true,
      metrics
    });
  } catch (err) {
    console.error('getModelMetrics error:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};
