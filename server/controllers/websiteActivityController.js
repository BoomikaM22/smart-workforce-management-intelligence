const WebsiteActivity = require('../models/WebsiteActivity');
const WebsitePolicy   = require('../models/WebsitePolicy');
const NotificationLog = require('../models/NotificationLog');
const Employee        = require('../models/Employee');
const { isAdmin, isManager } = require('../middleware/auth');
const { sendWebsiteActivityAlert, sendAdminViolationAlert, verifySmtpConfiguration } = require('../utils/emailService');
const mongoose        = require('mongoose');

// Seed default policies (Condition 3)
const ensureDefaultPolicies = async () => {
  const count = await WebsitePolicy.countDocuments();
  if (count === 0) {
    const defaults = [
      { domain: 'youtube.com', category: 'NON_PRODUCTIVE', thresholdSeconds: 300, notes: 'Video streaming entertainment (Admin can override for training channels)' },
      { domain: 'instagram.com', category: 'NON_PRODUCTIVE', thresholdSeconds: 300, notes: 'Social media network' },
      { domain: 'facebook.com', category: 'NON_PRODUCTIVE', thresholdSeconds: 300, notes: 'Social media network' },
      { domain: 'tiktok.com', category: 'NON_PRODUCTIVE', thresholdSeconds: 300, notes: 'Short-form entertainment media' },
      { domain: 'twitter.com', category: 'NON_PRODUCTIVE', thresholdSeconds: 300, notes: 'Microblogging network' },
      { domain: 'x.com', category: 'NON_PRODUCTIVE', thresholdSeconds: 300, notes: 'Microblogging network' },
      { domain: 'netflix.com', category: 'NON_PRODUCTIVE', thresholdSeconds: 300, notes: 'Video streaming entertainment' },
      { domain: 'reddit.com', category: 'NON_PRODUCTIVE', thresholdSeconds: 300, notes: 'Public discussion forums' },
      { domain: 'github.com', category: 'PRODUCTIVE', thresholdSeconds: 0, notes: 'Engineering source code repository' },
      { domain: 'stackoverflow.com', category: 'PRODUCTIVE', thresholdSeconds: 0, notes: 'Technical Q&A resource' },
      { domain: 'gitlab.com', category: 'PRODUCTIVE', thresholdSeconds: 0, notes: 'Version control and CI/CD tools' },
      { domain: 'slack.com', category: 'PRODUCTIVE', thresholdSeconds: 0, notes: 'Corporate team collaboration' },
      { domain: 'atlassian.com', category: 'PRODUCTIVE', thresholdSeconds: 0, notes: 'Project tracking & documentation' },
      { domain: 'jira.com', category: 'PRODUCTIVE', thresholdSeconds: 0, notes: 'Project sprint tracking' },
      { domain: 'google.com', category: 'NEUTRAL', thresholdSeconds: 0, notes: 'Search engine portal' },
      { domain: 'wikipedia.org', category: 'NEUTRAL', thresholdSeconds: 0, notes: 'General reference encyclopedia' }
    ];
    await WebsitePolicy.insertMany(defaults);
    console.log('✅ Seeded default website classification policies.');
  }
};

/**
 * ── Policies CRUD ──
 */
exports.getWebsitePolicies = async (req, res) => {
  try {
    await ensureDefaultPolicies();
    const filter = {};
    if (req.query.category && req.query.category !== 'all') {
      filter.category = req.query.category;
    }
    if (req.query.search) {
      filter.domain = { $regex: req.query.search.trim().toLowerCase(), $options: 'i' };
    }
    const policies = await WebsitePolicy.find(filter).sort({ domain: 1 });
    res.json(policies);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createWebsitePolicy = async (req, res) => {
  try {
    const { domain, category, thresholdSeconds, notes } = req.body;
    if (!domain || !category) {
      return res.status(400).json({ message: 'Domain and category are required.' });
    }

    const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const policy = await WebsitePolicy.findOneAndUpdate(
      { domain: cleanDomain },
      {
        domain: cleanDomain,
        category,
        thresholdSeconds: Number(thresholdSeconds) || 300,
        notes: notes || '',
        updatedBy: req.user?.name || 'Administrator',
        updatedAt: new Date()
      },
      { upsert: true, new: true }
    );

    res.status(201).json(policy);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.updateWebsitePolicy = async (req, res) => {
  try {
    const policy = await WebsitePolicy.findByIdAndUpdate(
      req.params.id,
      { ...req.body, updatedBy: req.user?.name || 'Administrator', updatedAt: new Date() },
      { new: true }
    );
    if (!policy) return res.status(404).json({ message: 'Policy not found.' });
    res.json(policy);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

/**
 * ── Record Activity Events (Tab Switch & Website Duration) ──
 */
exports.recordActivityEvent = async (req, res) => {
  try {
    await ensureDefaultPolicies();
    const {
      employeeId,
      employeeExternalId,
      employeeName,
      employeeEmail,
      department,
      domain,
      eventType,
      startedAt,
      endedAt,
      durationSeconds,
      monitoringSource,
      monitoringConsent
    } = req.body;

    if (!domain) {
      return res.status(400).json({ message: 'Domain is required.' });
    }

    const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');

    // Look up policy category
    const policy = await WebsitePolicy.findOne({ domain: cleanDomain });
    const category = policy ? policy.category : 'NEUTRAL';

    // Calculate duration
    let dur = Number(durationSeconds) || 0;
    const start = startedAt ? new Date(startedAt) : new Date();
    const end = endedAt ? new Date(endedAt) : new Date();
    if (dur <= 0 && endedAt && startedAt) {
      dur = Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000));
    }

    // Determine employee reference — enforce authenticated session identity for non-admins
    let emp = req.user;
    if (isAdmin(req.user)) {
      if (employeeId && mongoose.Types.ObjectId.isValid(employeeId)) {
        emp = await Employee.findById(employeeId).select('name email department externalId');
      } else if (employeeExternalId) {
        emp = await Employee.findOne({ externalId: employeeExternalId }).select('name email department externalId');
      }
    } else if (
      (employeeId && String(employeeId) !== String(req.user._id)) ||
      (employeeExternalId && req.user.externalId && String(employeeExternalId) !== String(req.user.externalId))
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Cannot record website activity under another employee identity.'
      });
    }

    let finalEmpId = req.user._id;
    let finalName = req.user.name;
    let finalEmail = req.user.email;
    let finalDept = req.user.department || department || 'General';

    if (emp) {
      finalEmpId = emp._id;
      finalName = emp.name;
      finalEmail = emp.email;
      finalDept = emp.department || finalDept;
    }

    // Threshold assessment
    let thresholdExceeded = false;
    let thresholdLevelMinutes = 0;
    if (category === 'NON_PRODUCTIVE' || category === 'BLOCKED_BY_POLICY') {
      const durationMin = Math.floor(dur / 60);
      if (durationMin >= 15) {
        thresholdLevelMinutes = 15;
        thresholdExceeded = true;
      } else if (durationMin >= 10) {
        thresholdLevelMinutes = 10;
        thresholdExceeded = true;
      } else if (durationMin >= 5) {
        thresholdLevelMinutes = 5;
        thresholdExceeded = true;
      } else if (durationMin >= 1) {
        thresholdLevelMinutes = 1;
      }
    }

    const activity = await WebsiteActivity.create({
      employee: finalEmpId,
      employeeExternalId: employeeExternalId || emp?.externalId,
      employeeName: finalName || 'Active Contributor',
      employeeEmail: finalEmail,
      department: finalDept,
      domain: cleanDomain,
      category,
      eventType: eventType || 'domain_active',
      startedAt: start,
      endedAt: end,
      durationSeconds: dur,
      monitoringSource: monitoringSource || 'browser_extension',
      monitoringConsent: monitoringConsent !== undefined ? !!monitoringConsent : true,
      isHistorical: false,
      thresholdExceeded,
      thresholdLevelMinutes
    });

    // Send threshold email alert if condition met (Section 4 & 5)
    if (thresholdExceeded && thresholdLevelMinutes >= 5 && finalEmail) {
      try {
        const alertRes = await sendWebsiteActivityAlert({
          employeeId: finalEmpId,
          employeeName: finalName,
          employeeEmail: finalEmail,
          domain: cleanDomain,
          category,
          durationMinutes: thresholdLevelMinutes,
          thresholdMinutes: thresholdLevelMinutes,
          timestamp: start,
          activityId: activity._id
        });

        if (alertRes && alertRes.deliveryStatus) {
          activity.notificationSent = true;
          await activity.save();
        }

        // Admin alert on 15-minute repeated threshold
        if (thresholdLevelMinutes >= 15) {
          const admin = await Employee.findOne({ isAdmin: true }).select('email');
          if (admin && admin.email) {
            await sendAdminViolationAlert({
              adminEmail: admin.email,
              employeeName: finalName,
              employeeEmail: finalEmail,
              domain: cleanDomain,
              category,
              durationMinutes: thresholdLevelMinutes,
              totalViolations: 1
            });
          }
        }
      } catch (alertErr) {
        console.error('Threshold alert execution error:', alertErr.message);
      }
    }

    res.status(201).json({
      success: true,
      activity: {
        id: activity._id,
        domain: activity.domain,
        category: activity.category,
        durationSeconds: activity.durationSeconds,
        thresholdExceeded: activity.thresholdExceeded,
        thresholdLevelMinutes: activity.thresholdLevelMinutes,
        notificationSent: activity.notificationSent
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * ── Get Website Activities (with Role-Based Access) ──
 */
exports.getAllActivities = async (req, res) => {
  try {
    const filter = {};
    const adm = isAdmin(req.user);
    const mgr = isManager(req.user);

    // Condition 11: Non-admin employees see only self; Managers see strictly their department
    if (!adm) {
      if (mgr) {
        if (req.query.department && req.query.department !== 'all' && req.query.department !== req.user.department) {
          return res.status(403).json({ success: false, message: `Forbidden: Managers can only access activity for ${req.user.department}.` });
        }
        filter.department = req.user.department;
        if (req.query.employeeId) {
          const targetEmp = mongoose.Types.ObjectId.isValid(req.query.employeeId)
            ? await Employee.findById(req.query.employeeId).select('department').lean()
            : await Employee.findOne({ externalId: req.query.employeeId }).select('department').lean();
          if (targetEmp && targetEmp.department !== req.user.department) {
            return res.status(403).json({ success: false, message: 'Forbidden: Employee belongs to another department.' });
          }
          if (mongoose.Types.ObjectId.isValid(req.query.employeeId)) filter.employee = req.query.employeeId;
          else filter.employeeExternalId = req.query.employeeId;
        }
      } else {
        filter.employee = req.user._id;
      }
    } else if (req.query.employeeId) {
      if (mongoose.Types.ObjectId.isValid(req.query.employeeId)) {
        filter.employee = req.query.employeeId;
      } else {
        filter.employeeExternalId = req.query.employeeId;
      }
    }

    if (req.query.category && req.query.category !== 'all') {
      filter.category = req.query.category;
    }

    if (adm && req.query.department && req.query.department !== 'all') {
      filter.department = req.query.department;
    }

    if (req.query.domain) {
      filter.domain = { $regex: req.query.domain.trim().toLowerCase(), $options: 'i' };
    }

    if (req.query.search) {
      const q = req.query.search.trim();
      filter.$or = [
        { domain: { $regex: q, $options: 'i' } },
        { employeeName: { $regex: q, $options: 'i' } },
        { employeeEmail: { $regex: q, $options: 'i' } }
      ];
    }

    // Date range filter
    if (req.query.startDate || req.query.endDate) {
      filter.startedAt = {};
      if (req.query.startDate) filter.startedAt.$gte = new Date(req.query.startDate);
      if (req.query.endDate) filter.startedAt.$lte = new Date(req.query.endDate);
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 25;
    const skip = (page - 1) * limit;

    const [activities, total] = await Promise.all([
      WebsiteActivity.find(filter)
        .sort({ startedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      WebsiteActivity.countDocuments(filter)
    ]);

    res.json({
      activities,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * ── Get Specific Employee Activity ──
 */
exports.getEmployeeActivity = async (req, res) => {
  try {
    const targetId = req.params.id;
    const adm = isAdmin(req.user);
    const mgr = isManager(req.user);
    const isSelf = req.user?._id.toString() === targetId || req.user?.externalId === targetId;

    // Authorization check
    if (!adm && !isSelf) {
      if (mgr) {
        const targetEmp = mongoose.Types.ObjectId.isValid(targetId)
          ? await Employee.findById(targetId).select('department').lean()
          : await Employee.findOne({ $or: [{ externalId: targetId }, { employeeIdCode: targetId }] }).select('department').lean();
        if (!targetEmp) return res.status(404).json({ message: 'Employee not found.' });
        if (targetEmp.department !== req.user.department) {
          return res.status(403).json({ message: `Forbidden. Managers can only view activity in ${req.user.department}.` });
        }
      } else {
        return res.status(403).json({ message: 'Forbidden. You may only view your own activity records.' });
      }
    }

    const query = mongoose.Types.ObjectId.isValid(targetId)
      ? { $or: [{ employee: targetId }, { employeeExternalId: targetId }] }
      : { employeeExternalId: targetId };

    const activities = await WebsiteActivity.find(query)
      .sort({ startedAt: -1 })
      .limit(100)
      .lean();

    const nonWorkDuration = activities
      .filter(a => a.category === 'NON_PRODUCTIVE')
      .reduce((sum, a) => sum + (a.durationSeconds || 0), 0);

    const productiveDuration = activities
      .filter(a => a.category === 'PRODUCTIVE')
      .reduce((sum, a) => sum + (a.durationSeconds || 0), 0);

    res.json({
      employeeId: targetId,
      totalEvents: activities.length,
      nonWorkDurationSeconds: nonWorkDuration,
      productiveDurationSeconds: productiveDuration,
      activities
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * ── Summary KPI Metrics ──
 */
exports.getSummaryMetrics = async (req, res) => {
  try {
    const adm = isAdmin(req.user);
    const mgr = isManager(req.user);
    if (!adm && !mgr) {
      return res.status(403).json({ message: 'Forbidden: Manager or Admin required.' });
    }
    const deptFilter = !adm && mgr ? { department: req.user.department } : {};

    const [
      monitoredEmployees,
      totalSwitches,
      nonWorkAgg,
      thresholdEmployees,
      notificationsSent
    ] = await Promise.all([
      Employee.countDocuments({ monitoringConsent: true, ...deptFilter }),
      WebsiteActivity.countDocuments({ ...deptFilter, eventType: { $in: ['tab_switch_away', 'tab_switch_back'] } }),
      WebsiteActivity.aggregate([
        { $match: { ...deptFilter, category: 'NON_PRODUCTIVE' } },
        { $group: { _id: null, totalSeconds: { $sum: '$durationSeconds' } } }
      ]),
      WebsiteActivity.distinct('employee', { ...deptFilter, thresholdExceeded: true }),
      NotificationLog.countDocuments(deptFilter)
    ]);

    const totalNonWorkSeconds = nonWorkAgg[0]?.totalSeconds || 0;

    // Daily activity trends (last 7 days)
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000);
    const dailyTrends = await WebsiteActivity.aggregate([
      { $match: { ...deptFilter, startedAt: { $gte: sevenDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$startedAt' } },
          productiveSeconds: {
            $sum: { $cond: [{ $eq: ['$category', 'PRODUCTIVE'] }, '$durationSeconds', 0] }
          },
          nonProductiveSeconds: {
            $sum: { $cond: [{ $eq: ['$category', 'NON_PRODUCTIVE'] }, '$durationSeconds', 0] }
          },
          neutralSeconds: {
            $sum: { $cond: [{ $eq: ['$category', 'NEUTRAL'] }, '$durationSeconds', 0] }
          },
          switches: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]);

    res.json({
      monitoredEmployeesCount: monitoredEmployees,
      totalWebsiteSwitches: totalSwitches,
      totalNonWorkBrowsingSeconds: totalNonWorkSeconds,
      totalNonWorkBrowsingMinutes: Math.round(totalNonWorkSeconds / 60),
      employeesAboveThresholdCount: thresholdEmployees.length,
      emailNotificationsSentCount: notificationsSent,
      dailyTrends: dailyTrends.map(d => ({
        date: d._id,
        productiveMinutes: Math.round(d.productiveSeconds / 60),
        nonProductiveMinutes: Math.round(d.nonProductiveSeconds / 60),
        neutralMinutes: Math.round(d.neutralSeconds / 60),
        switches: d.switches
      }))
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * ── Top Accessed Domains ──
 */
exports.getTopDomains = async (req, res) => {
  try {
    const adm = isAdmin(req.user);
    const mgr = isManager(req.user);
    if (!adm && !mgr) {
      return res.status(403).json({ message: 'Forbidden: Manager or Admin required.' });
    }
    const matchStage = !adm && mgr ? [{ $match: { department: req.user.department } }] : [];

    const topDomains = await WebsiteActivity.aggregate([
      ...matchStage,
      {
        $group: {
          _id: '$domain',
          category: { $first: '$category' },
          totalSeconds: { $sum: '$durationSeconds' },
          visitCount: { $sum: 1 }
        }
      },
      { $sort: { totalSeconds: -1 } },
      { $limit: 15 }
    ]);

    res.json(topDomains.map(d => ({
      domain: d._id,
      category: d.category,
      totalSeconds: d.totalSeconds,
      totalMinutes: Math.round(d.totalSeconds / 60),
      visitCount: d.visitCount
    })));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * ── Submit Activity Explanation (Section 5 & 10) ──
 */
exports.submitExplanation = async (req, res) => {
  try {
    const { activityId, explanation } = req.body;
    if (!activityId || !explanation) {
      return res.status(400).json({ message: 'Activity ID and explanation are required.' });
    }

    const activity = await WebsiteActivity.findById(activityId);
    if (!activity) return res.status(404).json({ message: 'Activity record not found.' });

    // Authorization: User can explain their own activity
    if (!req.user?.isAdmin && activity.employee && activity.employee.toString() !== req.user?._id.toString()) {
      return res.status(403).json({ message: 'Forbidden. You can only submit explanations for your own activity.' });
    }

    activity.explanation = explanation;
    activity.explanationStatus = 'pending';
    activity.explanationSubmittedAt = new Date();
    await activity.save();

    res.json({ message: 'Explanation submitted successfully.', activity });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * ── Notifications Audit Logs & Real-Time Notification Management ──
 */
function buildNotificationScopeFilter(user) {
  const filter = {};
  if (!isAdmin(user)) {
    if (isManager(user)) {
      filter.$or = [
        { employee: user._id },
        { recipient: user.email },
        { department: user.department }
      ];
    } else {
      filter.$or = [
        { employee: user._id },
        { recipient: user.email }
      ];
    }
  }
  return filter;
}

exports.getNotifications = async (req, res) => {
  try {
    const filter = buildNotificationScopeFilter(req.user);
    if (req.query.unreadOnly === 'true') {
      filter.read = { $ne: true };
    }
    if (req.query.type && req.query.type !== 'all') {
      filter.notificationType = req.query.type;
    }
    const notifications = await NotificationLog.find(filter)
      .sort({ sentAt: -1 })
      .limit(100)
      .lean();
    res.json(notifications);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getUnreadCount = async (req, res) => {
  try {
    const filter = buildNotificationScopeFilter(req.user);
    filter.read = { $ne: true };
    const unreadCount = await NotificationLog.countDocuments(filter);
    res.json({ success: true, unreadCount });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getNotificationById = async (req, res) => {
  try {
    const notif = await NotificationLog.findById(req.params.id);
    if (!notif) {
      return res.status(404).json({ message: 'Notification not found.' });
    }

    // Role-based notification authorization
    if (!isAdmin(req.user)) {
      const isMgr = isManager(req.user);
      const isRecipient = notif.recipient && notif.recipient.toLowerCase() === req.user.email.toLowerCase();
      const isOwner = notif.employee && String(notif.employee) === String(req.user._id);
      const isDeptMgr = isMgr && notif.department && notif.department === req.user.department;

      if (!isRecipient && !isOwner && !isDeptMgr) {
        return res.status(403).json({ message: 'Forbidden. You do not have permission to view this notification.' });
      }
    }

    res.json(notif);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.markNotificationRead = async (req, res) => {
  try {
    const notif = await NotificationLog.findById(req.params.id);
    if (!notif) {
      return res.status(404).json({ message: 'Notification not found.' });
    }

    // Authorization: User can only mark their own or permitted department notifications
    if (!isAdmin(req.user)) {
      const isMgr = isManager(req.user);
      const isRecipient = notif.recipient && notif.recipient.toLowerCase() === req.user.email.toLowerCase();
      const isOwner = notif.employee && String(notif.employee) === String(req.user._id);
      const isDeptMgr = isMgr && notif.department && notif.department === req.user.department;

      if (!isRecipient && !isOwner && !isDeptMgr) {
        return res.status(403).json({ message: 'Forbidden. You do not have permission to modify this notification.' });
      }
    }

    notif.read = true;
    notif.readAt = new Date();
    await notif.save();

    res.json({ success: true, message: 'Notification marked as read.', notification: notif });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.markAllNotificationsRead = async (req, res) => {
  try {
    const filter = {
      read: { $ne: true },
      ...buildNotificationScopeFilter(req.user)
    };

    const result = await NotificationLog.updateMany(filter, {
      $set: { read: true, readAt: new Date() }
    });

    res.json({
      success: true,
      message: 'All notifications marked as read.',
      modifiedCount: result.modifiedCount || 0
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getEmailStatus = async (req, res) => {
  try {
    const deptFilter = !isAdmin(req.user) && isManager(req.user) ? { department: req.user.department } : {};
    const [sent, failed, simulated, skipped, smtpInfo] = await Promise.all([
      NotificationLog.countDocuments({ ...deptFilter, deliveryStatus: 'sent' }),
      NotificationLog.countDocuments({ ...deptFilter, deliveryStatus: 'failed' }),
      NotificationLog.countDocuments({ ...deptFilter, deliveryStatus: 'simulated_test' }),
      NotificationLog.countDocuments({ ...deptFilter, deliveryStatus: 'skipped_unverified' }),
      verifySmtpConfiguration()
    ]);

    res.json({
      total: sent + failed + simulated + skipped,
      sent,
      failed,
      simulatedTest: simulated,
      skippedUnverified: skipped,
      smtpConfigured: smtpInfo.configured,
      smtpMessage: smtpInfo.message
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

