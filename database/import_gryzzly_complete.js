const fs = require('fs');
const readline = require('readline');
const path = require('path');
const { MongoClient } = require('../server/node_modules/mongodb');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017';
const DB_NAME = 'emp-monitor';
const DATA_DIR = path.resolve(__dirname, '28114247');

// Duration parser: handles optional negative sign, hours, minutes, seconds
const DURATION_REGEX = /^(-?)(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/;
function parseDuration(d) {
  if (!d || d === '0s') return 0;
  const m = DURATION_REGEX.exec(d);
  if (!m) return null;
  const sign = m[1] === '-' ? -1 : 1;
  const h = parseInt(m[2] || 0, 10);
  const mi = parseInt(m[3] || 0, 10);
  const s = parseInt(m[4] || 0, 10);
  return sign * (h * 3600 + mi * 60 + s);
}

async function run() {
  const startTime = Date.now();
  console.log('🚀 Starting Gryzzly Dataset Ingestion Pipeline...');
  console.log('MongoDB:', MONGO_URI, '| DB:', DB_NAME);

  const client = new MongoClient(MONGO_URI);
  await client.connect();
  const db = client.db(DB_NAME);

  const stats = {
    teams: { total: 0, inserted: 0, skipped: 0, duplicates: 0 },
    subscriptions: { total: 0, inserted: 0, skipped: 0, duplicates: 0 },
    users: { total: 0, inserted: 0, skipped: 0, duplicates: 0 },
    projects: { total: 0, inserted: 0, overlaid: 0, unmatched: 0, duplicates: 0 },
    tasks: { total: 0, inserted: 0, overlaid: 0, unmatched: 0, duplicates: 0 },
    declarations: {
      total: 0,
      inserted: 0,
      duplicates: 0,
      dateCorrections: 0,
      zeroDurations: 0,
      negativeDurations: 0
    }
  };

  // ── PHASE 1: Ensure Indexes ────────────────────────────────────────────────
  console.log('\n[1/7] Creating unique and relational indexes...');
  await db.collection('teams').createIndex({ externalId: 1 }, { unique: true });
  await db.collection('subscriptions').createIndex({ teamId: 1 }, { unique: true });
  await db.collection('employees').createIndex({ externalId: 1 }, { unique: true, sparse: true });
  await db.collection('projects').createIndex({ externalId: 1 }, { unique: true });
  await db.collection('projects').createIndex({ teamId: 1 });
  await db.collection('tasks').createIndex({ externalId: 1 }, { unique: true });
  await db.collection('tasks').createIndex({ projectId: 1 });
  await db.collection('tasks').createIndex({ parentId: 1 });
  await db.collection('activities').createIndex({ externalId: 1 }, { unique: true });
  await db.collection('activities').createIndex({ userId: 1 });
  await db.collection('activities').createIndex({ taskId: 1 });
  await db.collection('activities').createIndex({ date: -1 });
  console.log('✅ Indexes configured.');

  // ── PHASE 2: Teams ─────────────────────────────────────────────────────────
  console.log('\n[2/7] Ingesting teams.csv...');
  {
    const rl = readline.createInterface({
      input: fs.createReadStream(path.join(DATA_DIR, 'teams.csv')),
      crlfDelay: Infinity
    });
    let isHeader = true;
    let batch = [];
    for await (const line of rl) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      stats.teams.total++;
      const [id, created_at, deleted_at] = line.split(',');
      batch.push({
        externalId: id,
        createdAt: new Date(created_at),
        deletedAt: deleted_at ? new Date(deleted_at) : null,
        status: deleted_at ? 'inactive' : 'active',
        sourceDataset: 'GRYZZLY_28114247'
      });
      if (batch.length === 5000) {
        try {
          const res = await db.collection('teams').insertMany(batch, { ordered: false });
          stats.teams.inserted += res.insertedCount;
        } catch (err) {
          if (err.insertedDocs) stats.teams.inserted += err.insertedDocs.length;
          if (err.writeErrors) stats.teams.duplicates += err.writeErrors.length;
        }
        batch = [];
      }
    }
    if (batch.length > 0) {
      try {
        const res = await db.collection('teams').insertMany(batch, { ordered: false });
        stats.teams.inserted += res.insertedCount;
      } catch (err) {
        if (err.insertedDocs) stats.teams.inserted += err.insertedDocs.length;
        if (err.writeErrors) stats.teams.duplicates += err.writeErrors.length;
      }
    }
    console.log(`✅ Teams done: ${stats.teams.inserted} inserted (${stats.teams.duplicates} duplicates) of ${stats.teams.total}`);
  }

  // ── PHASE 3: Subscriptions ─────────────────────────────────────────────────
  console.log('\n[3/7] Ingesting subscriptions.csv...');
  {
    const rl = readline.createInterface({
      input: fs.createReadStream(path.join(DATA_DIR, 'subscriptions.csv')),
      crlfDelay: Infinity
    });
    let isHeader = true;
    let batch = [];
    for await (const line of rl) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      stats.subscriptions.total++;
      const [team_id, subscribe_at, disabled_at, status_val, offer, trial_start_at, trial_end_at] = line.split(',');
      batch.push({
        teamId: team_id,
        subscribeAt: subscribe_at ? new Date(subscribe_at) : null,
        disabledAt: disabled_at ? new Date(disabled_at) : null,
        status: status_val || 'unknown',
        offer: offer || 'none',
        trialStartAt: trial_start_at ? new Date(trial_start_at) : null,
        trialEndAt: trial_end_at ? new Date(trial_end_at) : null,
        sourceDataset: 'GRYZZLY_28114247'
      });
      if (batch.length === 5000) {
        try {
          const res = await db.collection('subscriptions').insertMany(batch, { ordered: false });
          stats.subscriptions.inserted += res.insertedCount;
        } catch (err) {
          if (err.insertedDocs) stats.subscriptions.inserted += err.insertedDocs.length;
          if (err.writeErrors) stats.subscriptions.duplicates += err.writeErrors.length;
        }
        batch = [];
      }
    }
    if (batch.length > 0) {
      try {
        const res = await db.collection('subscriptions').insertMany(batch, { ordered: false });
        stats.subscriptions.inserted += res.insertedCount;
      } catch (err) {
        if (err.insertedDocs) stats.subscriptions.inserted += err.insertedDocs.length;
        if (err.writeErrors) stats.subscriptions.duplicates += err.writeErrors.length;
      }
    }
    console.log(`✅ Subscriptions done: ${stats.subscriptions.inserted} inserted (${stats.subscriptions.duplicates} duplicates) of ${stats.subscriptions.total}`);
  }

  // ── PHASE 4: Users / Employees ─────────────────────────────────────────────
  console.log('\n[4/7] Ingesting users.csv into employees collection...');
  {
    const rl = readline.createInterface({
      input: fs.createReadStream(path.join(DATA_DIR, 'users.csv')),
      crlfDelay: Infinity
    });
    let isHeader = true;
    let batch = [];
    for await (const line of rl) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      stats.users.total++;
      const [id, created_at, deleted_at, team_id] = line.split(',');
      batch.push({
        externalId: id,
        name: `User ${id.slice(0, 8)}`,
        email: `user_${id}@gryzzly.anonymous`,
        role: 'Team Member',
        department: `Team ${team_id.slice(0, 8)}`,
        teamId: team_id,
        createdAt: new Date(created_at),
        deletedAt: deleted_at ? new Date(deleted_at) : null,
        status: deleted_at ? 'inactive' : 'active',
        isAdmin: false,
        tasksAssigned: 0,
        tasksDone: 0,
        totalLoginHours: 0,
        productivityScore: 0,
        isSyntheticProfile: true,
        sourceDataset: 'GRYZZLY_28114247'
      });
      if (batch.length === 5000) {
        try {
          const res = await db.collection('employees').insertMany(batch, { ordered: false });
          stats.users.inserted += res.insertedCount;
        } catch (err) {
          if (err.insertedDocs) stats.users.inserted += err.insertedDocs.length;
          if (err.writeErrors) stats.users.duplicates += err.writeErrors.length;
        }
        batch = [];
      }
    }
    if (batch.length > 0) {
      try {
        const res = await db.collection('employees').insertMany(batch, { ordered: false });
        stats.users.inserted += res.insertedCount;
      } catch (err) {
        if (err.insertedDocs) stats.users.inserted += err.insertedDocs.length;
        if (err.writeErrors) stats.users.duplicates += err.writeErrors.length;
      }
    }
    console.log(`✅ Employees done: ${stats.users.inserted} inserted (${stats.users.duplicates} duplicates) of ${stats.users.total}`);
  }

  // ── PHASE 5: Projects (Base + Overlay) ─────────────────────────────────────
  console.log('\n[5/7] Ingesting projects (Base: projects.csv + Overlay: projects_computed.csv)...');
  {
    // Step 5A: Insert all base projects
    console.log('  5A: Ingesting 71,792 base projects...');
    const rl = readline.createInterface({
      input: fs.createReadStream(path.join(DATA_DIR, 'projects.csv')),
      crlfDelay: Infinity
    });
    let isHeader = true;
    let batch = [];
    for await (const line of rl) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      stats.projects.total++;
      const [id, created_at, team_id] = line.split(',');
      batch.push({
        externalId: id,
        name: `Project ${id.slice(0, 8)}`,
        teamId: team_id,
        createdAt: new Date(created_at),
        plannedDuration: null,
        elapsedDuration: null,
        plannedSeconds: 0,
        elapsedSeconds: 0,
        hasComputedMetrics: false,
        sourceDataset: 'GRYZZLY_28114247'
      });
      if (batch.length === 5000) {
        try {
          const res = await db.collection('projects').insertMany(batch, { ordered: false });
          stats.projects.inserted += res.insertedCount;
        } catch (err) {
          if (err.insertedDocs) stats.projects.inserted += err.insertedDocs.length;
          if (err.writeErrors) stats.projects.duplicates += err.writeErrors.length;
        }
        batch = [];
      }
    }
    if (batch.length > 0) {
      try {
        const res = await db.collection('projects').insertMany(batch, { ordered: false });
        stats.projects.inserted += res.insertedCount;
      } catch (err) {
        if (err.insertedDocs) stats.projects.inserted += err.insertedDocs.length;
        if (err.writeErrors) stats.projects.duplicates += err.writeErrors.length;
      }
    }
    console.log(`  ✅ Base projects inserted: ${stats.projects.inserted}`);

    // Step 5B: Overlay metrics from projects_computed.csv
    console.log('  5B: Overlaying metrics from projects_computed.csv...');
    const rlComp = readline.createInterface({
      input: fs.createReadStream(path.join(DATA_DIR, 'projects_computed.csv')),
      crlfDelay: Infinity
    });
    isHeader = true;
    let updateOps = [];
    for await (const line of rlComp) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      const [id, created_at, team_id, planned_duration, elapsed_duration] = line.split(',');
      const plannedSec = parseDuration(planned_duration);
      const elapsedSec = parseDuration(elapsed_duration);

      updateOps.push({
        updateOne: {
          filter: { externalId: id },
          update: {
            $set: {
              plannedDuration: planned_duration,
              elapsedDuration: elapsed_duration,
              plannedSeconds: plannedSec,
              elapsedSeconds: elapsedSec,
              hasComputedMetrics: true
            }
          }
        }
      });

      if (updateOps.length === 5000) {
        const res = await db.collection('projects').bulkWrite(updateOps, { ordered: false });
        stats.projects.overlaid += res.modifiedCount;
        updateOps = [];
      }
    }
    if (updateOps.length > 0) {
      const res = await db.collection('projects').bulkWrite(updateOps, { ordered: false });
      stats.projects.overlaid += res.modifiedCount;
    }
    stats.projects.unmatched = stats.projects.total - stats.projects.overlaid;
    console.log(`  ✅ Projects overlaid with metrics: ${stats.projects.overlaid} (Unmatched base projects: ${stats.projects.unmatched})`);
  }

  // ── PHASE 6: Tasks (Base + Overlay) ────────────────────────────────────────
  console.log('\n[6/7] Ingesting tasks (Base: tasks.csv + Overlay: tasks_computed.csv)...');
  {
    // Step 6A: Insert all base tasks
    console.log('  6A: Ingesting 717,470 base tasks in batches of 5,000...');
    const rl = readline.createInterface({
      input: fs.createReadStream(path.join(DATA_DIR, 'tasks.csv')),
      crlfDelay: Infinity
    });
    let isHeader = true;
    let batch = [];
    for await (const line of rl) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      stats.tasks.total++;
      const [id, created_at, is_container, parent_id, project_id] = line.split(',');
      batch.push({
        externalId: id,
        title: `Task ${id.slice(0, 8)}`,
        isContainer: is_container === 't' || is_container === 'true',
        parentId: parent_id || null,
        projectId: project_id,
        createdAt: new Date(created_at),
        plannedDuration: null,
        elapsedDuration: null,
        plannedSeconds: 0,
        elapsedSeconds: 0,
        hasComputedMetrics: false,
        status: 'open', // Condition 12: Do not infer completion from duration alone
        sourceDataset: 'GRYZZLY_28114247'
      });
      if (batch.length === 5000) {
        try {
          const res = await db.collection('tasks').insertMany(batch, { ordered: false });
          stats.tasks.inserted += res.insertedCount;
        } catch (err) {
          if (err.insertedDocs) stats.tasks.inserted += err.insertedDocs.length;
          if (err.writeErrors) stats.tasks.duplicates += err.writeErrors.length;
        }
        if (stats.tasks.total % 100000 === 0) {
          console.log(`    ...processed ${stats.tasks.total} base tasks (${stats.tasks.inserted} inserted)`);
        }
        batch = [];
      }
    }
    if (batch.length > 0) {
      try {
        const res = await db.collection('tasks').insertMany(batch, { ordered: false });
        stats.tasks.inserted += res.insertedCount;
      } catch (err) {
        if (err.insertedDocs) stats.tasks.inserted += err.insertedDocs.length;
        if (err.writeErrors) stats.tasks.duplicates += err.writeErrors.length;
      }
    }
    console.log(`  ✅ Base tasks inserted: ${stats.tasks.inserted}`);

    // Step 6B: Overlay metrics from tasks_computed.csv
    console.log('  6B: Overlaying metrics from tasks_computed.csv (628,466 records)...');
    const rlComp = readline.createInterface({
      input: fs.createReadStream(path.join(DATA_DIR, 'tasks_computed.csv')),
      crlfDelay: Infinity
    });
    isHeader = true;
    let updateOps = [];
    let countComp = 0;
    for await (const line of rlComp) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      countComp++;
      const [id, created_at, is_container, parent_id, project_id, planned_duration, elapsed_duration] = line.split(',');
      const plannedSec = parseDuration(planned_duration);
      const elapsedSec = parseDuration(elapsed_duration);

      updateOps.push({
        updateOne: {
          filter: { externalId: id },
          update: {
            $set: {
              plannedDuration: planned_duration,
              elapsedDuration: elapsed_duration,
              plannedSeconds: plannedSec,
              elapsedSeconds: elapsedSec,
              hasComputedMetrics: true
            }
          }
        }
      });

      if (updateOps.length === 5000) {
        const res = await db.collection('tasks').bulkWrite(updateOps, { ordered: false });
        stats.tasks.overlaid += res.modifiedCount;
        if (countComp % 100000 === 0) {
          console.log(`    ...overlaid ${countComp} tasks with duration metrics`);
        }
        updateOps = [];
      }
    }
    if (updateOps.length > 0) {
      const res = await db.collection('tasks').bulkWrite(updateOps, { ordered: false });
      stats.tasks.overlaid += res.modifiedCount;
    }
    stats.tasks.unmatched = stats.tasks.total - stats.tasks.overlaid;
    console.log(`  ✅ Tasks overlaid with metrics: ${stats.tasks.overlaid} (Unmatched base tasks: ${stats.tasks.unmatched})`);
  }

  // ── PHASE 7: Declarations Streaming (4.45M records) ───────────────────────
  console.log('\n[7/7] Ingesting declarations.csv (4,446,669 records) in streaming batches of 5,000...');
  {
    const rl = readline.createInterface({
      input: fs.createReadStream(path.join(DATA_DIR, 'declarations.csv')),
      crlfDelay: Infinity
    });
    let isHeader = true;
    let batch = [];
    let progressCounter = 0;
    const streamStart = Date.now();

    for await (const line of rl) {
      if (isHeader) { isHeader = false; continue; }
      if (!line.trim()) continue;
      stats.declarations.total++;
      progressCounter++;

      const [id, created_at, raw_date, duration_str, source, user_id, task_id] = line.split(',');
      const durNs = BigInt(duration_str);
      const durHours = Number((Number(durNs) / 3.6e12).toFixed(4));

      if (durNs === 0n) stats.declarations.zeroDurations++;
      if (durNs < 0n) stats.declarations.negativeDurations++;

      // Condition 14: Preserve original date and document date corrections
      let dateVal = raw_date;
      let dateCorrected = false;
      if (raw_date === '0001-01-01' || !raw_date) {
        dateVal = created_at.split(' ')[0];
        dateCorrected = true;
        stats.declarations.dateCorrections++;
      }

      batch.push({
        externalId: id,
        createdAt: new Date(created_at),
        date: dateVal,
        rawDate: raw_date,
        dateCorrected: dateCorrected,
        durationNs: duration_str, // Exact integer string preserved
        durationHours: durHours,
        source: source,
        userId: user_id,
        taskId: task_id,
        type: 'task',
        employeeName: `User ${user_id.slice(0, 8)}`,
        message: `Work declaration via ${source} (${durHours}h)`,
        sourceDataset: 'GRYZZLY_28114247'
      });

      if (batch.length === 5000) {
        try {
          const res = await db.collection('activities').insertMany(batch, { ordered: false });
          stats.declarations.inserted += res.insertedCount;
        } catch (err) {
          if (err.insertedDocs) stats.declarations.inserted += err.insertedDocs.length;
          if (err.writeErrors) stats.declarations.duplicates += err.writeErrors.length;
        }

        if (progressCounter % 250000 === 0) {
          const elapsedSec = ((Date.now() - streamStart) / 1000).toFixed(1);
          const rate = Math.round(progressCounter / ((Date.now() - streamStart) / 1000));
          console.log(`    ...streamed ${progressCounter.toLocaleString()} / 4,446,669 declarations (${rate} docs/sec, elapsed: ${elapsedSec}s)`);
        }
        batch = [];
      }
    }

    if (batch.length > 0) {
      try {
        const res = await db.collection('activities').insertMany(batch, { ordered: false });
        stats.declarations.inserted += res.insertedCount;
      } catch (err) {
        if (err.insertedDocs) stats.declarations.inserted += err.insertedDocs.length;
        if (err.writeErrors) stats.declarations.duplicates += err.writeErrors.length;
      }
    }
    console.log(`✅ Declarations done: ${stats.declarations.inserted.toLocaleString()} inserted of ${stats.declarations.total.toLocaleString()}`);
  }

  // ── PHASE 7B: Aggregate Employee Hours & Completed Tasks from Declarations ─
  console.log('\n[7B] Aggregating active metrics from declarations into employees collection...');
  try {
    const userAgg = await db.collection('activities').aggregate([
      {
        $group: {
          _id: '$userId',
          totalHours: { $sum: '$durationHours' },
          declarationCount: { $sum: 1 }
        }
      }
    ]).toArray();
    console.log(`  Aggregated stats for ${userAgg.length} active users. Updating employees in batches...`);

    let bulkEmpOps = [];
    let updatedUsers = 0;
    for (const u of userAgg) {
      bulkEmpOps.push({
        updateOne: {
          filter: { externalId: u._id },
          update: {
            $set: {
              totalLoginHours: Number(Math.max(0, u.totalHours).toFixed(2)),
              tasksDone: u.declarationCount,
              hasActiveDeclarations: true
            }
          }
        }
      });
      if (bulkEmpOps.length === 5000) {
        const res = await db.collection('employees').bulkWrite(bulkEmpOps, { ordered: false });
        updatedUsers += res.modifiedCount;
        bulkEmpOps = [];
      }
    }
    if (bulkEmpOps.length > 0) {
      const res = await db.collection('employees').bulkWrite(bulkEmpOps, { ordered: false });
      updatedUsers += res.modifiedCount;
    }
    console.log(`  ✅ Successfully updated metrics on ${updatedUsers} employees.`);
  } catch (err) {
    console.warn('  ⚠️ Note: User aggregation step warning:', err.message);
  }

  // ── PHASE 8: Foreign Key & Integrity Validation Pass ───────────────────────
  console.log('\n[8/8] Performing post-import foreign-key & database integrity validation...');
  const collStats = {};
  for (const c of ['teams', 'subscriptions', 'employees', 'projects', 'tasks', 'activities']) {
    const count = await db.collection(c).countDocuments();
    const storageStats = await db.command({ collStats: c });
    collStats[c] = {
      count,
      sizeBytes: storageStats.size,
      storageSizeMB: (storageStats.storageSize / (1024 * 1024)).toFixed(2)
    };
  }

  // Foreign key validation checks
  console.log('  Validating referential integrity in MongoDB...');
  const orphanUsers = await db.collection('employees').aggregate([
    { $match: { teamId: { $exists: true } } },
    { $lookup: { from: 'teams', localField: 'teamId', foreignField: 'externalId', as: 't' } },
    { $match: { t: { $size: 0 } } },
    { $count: 'orphans' }
  ]).toArray();

  const orphanProjects = await db.collection('projects').aggregate([
    { $lookup: { from: 'teams', localField: 'teamId', foreignField: 'externalId', as: 't' } },
    { $match: { t: { $size: 0 } } },
    { $count: 'orphans' }
  ]).toArray();

  const orphanTasks = await db.collection('tasks').aggregate([
    { $match: { projectId: { $exists: true, $ne: null } } },
    { $lookup: { from: 'projects', localField: 'projectId', foreignField: 'externalId', as: 'p' } },
    { $match: { p: { $size: 0 } } },
    { $count: 'orphans' }
  ]).toArray();

  const orphanActivitiesSample = await db.collection('activities').aggregate([
    { $sample: { size: 10000 } },
    { $lookup: { from: 'tasks', localField: 'taskId', foreignField: 'externalId', as: 'tsk' } },
    { $lookup: { from: 'employees', localField: 'userId', foreignField: 'externalId', as: 'emp' } },
    { $match: { $or: [{ tsk: { $size: 0 } }, { emp: { $size: 0 } }] } },
    { $count: 'orphans' }
  ]).toArray();

  const totalTimeSec = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n🎉 INGESTION COMPLETE in ${totalTimeSec} seconds!`);

  const summary = {
    totalDurationSeconds: totalTimeSec,
    stats,
    collections: collStats,
    integrityValidation: {
      orphanUsers: orphanUsers[0]?.orphans || 0,
      orphanProjects: orphanProjects[0]?.orphans || 0,
      orphanTasks: orphanTasks[0]?.orphans || 0,
      orphanActivitiesSample10k: orphanActivitiesSample[0]?.orphans || 0
    }
  };

  fs.writeFileSync(
    path.resolve(__dirname, 'import_summary.json'),
    JSON.stringify(summary, null, 2)
  );

  await client.close();
}

run().catch(err => {
  console.error('❌ Pipeline error:', err);
  process.exit(1);
});
