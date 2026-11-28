const mongoose = require('mongoose');

exports.getAllTeams = async (req, res) => {
  try {
    const db = mongoose.connection.db;
    const filter = {};

    if (req.query.status && req.query.status !== 'all') {
      filter.status = req.query.status;
    }

    if (req.query.search) {
      const q = req.query.search.trim();
      filter.externalId = { $regex: q, $options: 'i' };
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const [teams, total] = await Promise.all([
      db.collection('teams')
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      filter.externalId || filter.status ? db.collection('teams').countDocuments(filter) : db.collection('teams').estimatedDocumentCount()
    ]);

    // Format teams with metadata and names
    const teamIds = teams.map(t => t.externalId);

    // Look up employee counts for this page's teams
    const empCounts = await db.collection('employees').aggregate([
      { $match: { teamId: { $in: teamIds } } },
      { $group: { _id: '$teamId', memberCount: { $sum: 1 }, totalLoggedHours: { $sum: '$totalLoggedWorkHours' } } }
    ]).toArray();

    const empCountMap = {};
    empCounts.forEach(e => {
      empCountMap[e._id] = {
        memberCount: e.memberCount,
        totalHours: Math.round(e.totalHours || 0)
      };
    });

    // Look up project counts for this page's teams
    const projectCounts = await db.collection('projects').aggregate([
      { $match: { teamId: { $in: teamIds } } },
      { $group: { _id: '$teamId', projectCount: { $sum: 1 } } }
    ]).toArray();

    const projCountMap = {};
    projectCounts.forEach(p => {
      projCountMap[p._id] = p.projectCount;
    });

    const enrichedTeams = teams.map(t => ({
      id: t._id,
      externalId: t.externalId,
      name: `Team ${t.externalId.slice(0, 8)}`,
      status: t.status || (t.deletedAt ? 'inactive' : 'active'),
      createdAt: t.createdAt,
      deletedAt: t.deletedAt,
      membersCount: empCountMap[t.externalId]?.memberCount || 0,
      totalLoggedHours: empCountMap[t.externalId]?.totalHours || 0,
      projectCount: projCountMap[t.externalId] || 0,
      source: t.sourceDataset || 'GRYZZLY_28114247'
    }));

    res.json({
      teams: enrichedTeams,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getTeamDetails = async (req, res) => {
  try {
    const db = mongoose.connection.db;
    const teamId = req.params.id;

    // Search by externalId or ObjectId
    let team = await db.collection('teams').findOne({ externalId: teamId });
    if (!team && mongoose.Types.ObjectId.isValid(teamId)) {
      team = await db.collection('teams').findOne({ _id: new mongoose.Types.ObjectId(teamId) });
    }

    if (!team) {
      return res.status(404).json({ message: 'Team not found.' });
    }

    const extId = team.externalId;

    // Fetch team members
    const members = await db.collection('employees')
      .find({ teamId: extId })
      .project({ password: 0 })
      .sort({ totalLoggedWorkHours: -1 })
      .limit(50)
      .toArray();

    // Fetch team projects
    const projects = await db.collection('projects')
      .find({ teamId: extId })
      .limit(20)
      .toArray();

    // Fetch subscription info
    const subscription = await db.collection('subscriptions').findOne({ teamId: extId });

    const totalHours = members.reduce((sum, m) => sum + (m.totalLoggedWorkHours || 0), 0);

    res.json({
      team: {
        id: team._id,
        externalId: team.externalId,
        name: `Team ${team.externalId.slice(0, 8)}`,
        status: team.status || (team.deletedAt ? 'inactive' : 'active'),
        createdAt: team.createdAt,
        deletedAt: team.deletedAt,
        source: team.sourceDataset || 'GRYZZLY_28114247',
        membersCount: members.length,
        totalLoggedHours: Math.round(totalHours),
        projectsCount: projects.length,
        subscription: subscription ? {
          status: subscription.status,
          offer: subscription.offer,
          subscribeAt: subscription.subscribeAt,
          trialStartAt: subscription.trialStartAt,
          trialEndAt: subscription.trialEndAt
        } : null
      },
      members: members.map(m => ({
        id: m.externalId || m._id,
        name: m.name,
        email: m.email,
        role: m.role,
        department: m.department,
        status: m.status,
        totalLoggedHours: m.totalLoggedWorkHours || 0,
        declarationsLogged: m.declarationsLogged || 0,
        productivityScore: m.productivityScore || 0,
        isSyntheticProfile: !!m.isSyntheticProfile
      })),
      projects: projects.map(p => ({
        id: p.externalId || p._id,
        name: p.name,
        plannedDuration: p.plannedDuration,
        elapsedDuration: p.elapsedDuration,
        hasComputedMetrics: !!p.hasComputedMetrics,
        createdAt: p.createdAt
      }))
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

