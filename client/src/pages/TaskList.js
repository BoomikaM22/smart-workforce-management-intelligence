import React, { useState, useEffect, useCallback } from 'react';
import { getAllTasks, getTask, createTask, predictTaskDuration, getEmployees, recommendTaskAssignee } from '../services/api';

const TaskList = () => {
  const [tasks, setTasks]                 = useState([]);
  const [totalCount, setTotalCount]       = useState(0);
  const [page, setPage]                   = useState(1);
  const [totalPages, setTotalPages]       = useState(1);
  const [loading, setLoading]             = useState(true);
  const [filter, setFilter]               = useState('all'); // 'all', 'computed', 'base'
  const [search, setSearch]               = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [taskDetail, setTaskDetail]       = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Phase 3: Create Task with Machine Learning Duration Inference
  const [createModalOpen, setCreateModalOpen]       = useState(false);
  const [newTitle, setNewTitle]                     = useState('');
  const [newProject, setNewProject]                 = useState('P-PRODUCTION');
  const [newPlannedHours, setNewPlannedHours]       = useState('8');
  const [newPriority, setNewPriority]               = useState('medium');
  const [newIsContainer, setNewIsContainer]         = useState(false);
  const [newAssignedTo, setNewAssignedTo]           = useState('');
  const [employeesList, setEmployeesList]           = useState([]);
  const [predictingDuration, setPredictingDuration] = useState(false);
  const [predictedResult, setPredictedResult]       = useState(null);
  const [createError, setCreateError]               = useState(null);
  const [submitting, setSubmitting]                 = useState(false);

  // Phase 4: Smart Task Assignment Recommendations
  const [recommendations, setRecommendations]       = useState([]);
  const [recommending, setRecommending]             = useState(false);
  const [assignmentMode, setAssignmentMode]         = useState('manual');
  const [assignmentScore, setAssignmentScore]       = useState(null);
  const [assignmentReason, setAssignmentReason]     = useState('');

  const currentUser = JSON.parse(localStorage.getItem('emp_user') || '{}');
  const canCreateTask = !!currentUser.isAdmin || currentUser.role === 'Manager' || currentUser.role === 'Department Manager';

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page,
        limit: 25,
        search,
        hasComputedMetrics: filter === 'computed' ? 'true' : filter === 'base' ? 'false' : undefined,
        paginate: 'true'
      };

      const res = await getAllTasks(params);
      if (res.data?.tasks) {
        setTasks(res.data.tasks);
        setTotalCount(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
      } else if (Array.isArray(res.data)) {
        setTasks(res.data);
        const total = parseInt(res.headers['x-total-count']) || res.data.length;
        setTotalCount(total);
        setTotalPages(Math.ceil(total / 25) || 1);
      }
    } catch (err) {
      console.error('Failed to fetch tasks:', err);
    } finally {
      setLoading(false);
    }
  }, [page, search, filter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTasks();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchTasks]);

  const handleFilterChange = (f) => {
    setFilter(f);
    setPage(1);
  };

  const handleSearchChange = (e) => {
    setSearch(e.target.value);
    setPage(1);
  };

  const handleOpenTask = async (id) => {
    setSelectedTaskId(id);
    setDetailLoading(true);
    try {
      const res = await getTask(id);
      setTaskDetail(res.data);
    } catch (err) {
      console.error('Failed to fetch task details:', err);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCloseTask = () => {
    setSelectedTaskId(null);
    setTaskDetail(null);
  };

  useEffect(() => {
    if (createModalOpen && employeesList.length === 0) {
      getEmployees({ limit: 100 })
        .then(res => {
          if (Array.isArray(res.data?.employees)) {
            setEmployeesList(res.data.employees);
            if (res.data.employees.length > 0) setNewAssignedTo(res.data.employees[0]._id);
          } else if (Array.isArray(res.data)) {
            setEmployeesList(res.data);
            if (res.data.length > 0) setNewAssignedTo(res.data[0]._id);
          }
        })
        .catch(err => console.warn('Failed to load employee list:', err.message));
    }
  }, [createModalOpen, employeesList.length]);

  const handlePredictDuration = async () => {
    if (!newPlannedHours || isNaN(newPlannedHours) || Number(newPlannedHours) <= 0) {
      setCreateError('Please specify a positive planned duration in hours.');
      return;
    }
    setPredictingDuration(true);
    setCreateError(null);
    try {
      const res = await predictTaskDuration({
        planned_hours: Number(newPlannedHours),
        task_title: newTitle || 'New Task',
        project_id: newProject || undefined,
        is_container: newIsContainer
      });
      if (res.data?.prediction) {
        setPredictedResult(res.data.prediction);
      }
    } catch (err) {
      setCreateError(err.response?.data?.message || 'Error communicating with ML microservice.');
    } finally {
      setPredictingDuration(false);
    }
  };

  const handleRecommendAssignees = async () => {
    setRecommending(true);
    setCreateError(null);
    try {
      const res = await recommendTaskAssignee({
        title: newTitle || 'Task',
        priority: newPriority,
        plannedHours: Number(newPlannedHours) || 8,
        project: newProject || undefined,
        department: currentUser.isAdmin ? undefined : currentUser.department,
        limit: 4
      });
      setRecommendations(res.data?.recommendations || []);
    } catch (err) {
      setCreateError(err.response?.data?.message || 'Unable to fetch smart assignee recommendations.');
    } finally {
      setRecommending(false);
    }
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      setCreateError('Task title is required.');
      return;
    }
    if (!newAssignedTo) {
      setCreateError('Assigned employee is required.');
      return;
    }

    setSubmitting(true);
    setCreateError(null);
    try {
      await createTask({
        title: newTitle.trim(),
        project: newProject.trim(),
        plannedHours: Number(newPlannedHours) || 8,
        priority: newPriority,
        isContainer: newIsContainer,
        assignedTo: newAssignedTo,
        department: currentUser.department,
        assignmentMode,
        assignmentScore,
        assignmentReason
      });

      setCreateModalOpen(false);
      setNewTitle('');
      setPredictedResult(null);
      setRecommendations([]);
      setAssignmentMode('manual');
      setAssignmentScore(null);
      setAssignmentReason('');
      fetchTasks();
    } catch (err) {
      setCreateError(err.response?.data?.message || 'Failed to create task in database.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {/* ── Page Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>
            Tasks & Project Catalog
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
            Comprehensive index of 717,470 tasks with planned vs. elapsed duration variance and computed overlay metrics
          </p>
        </div>

        {canCreateTask && (
          <button
            onClick={() => setCreateModalOpen(true)}
            style={{
              background: '#2563eb',
              color: '#ffffff',
              border: 'none',
              padding: '10px 18px',
              borderRadius: 8,
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 2px 8px rgba(37,99,235,0.25)'
            }}
          >
            ➕ Create New Task (ML Assisted)
          </button>
        )}
      </div>

      {/* ── Summary KPI Tiles (Live API Metrics) ── */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Matching Tasks
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#2563eb', marginTop: 4 }}>
            {loading ? '—' : totalCount.toLocaleString()}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            Live count from MongoDB task catalog
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Computed Metrics (Page)
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#059669', marginTop: 4 }}>
            {loading ? '—' : `${tasks.filter(t => t.hasComputedMetrics).length} Tasks`}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            Duration variance & overlay metrics on current view
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Base Tasks (Page)
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#7c3aed', marginTop: 4 }}>
            {loading ? '—' : `${tasks.filter(t => !t.hasComputedMetrics).length} Tasks`}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            Unmatched base records on current view
          </div>
        </div>
      </div>

      {/* ── Search & Filter Bar ── */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="form-input"
            placeholder="🔍 Search tasks by task UUID, project UUID or title..."
            value={search}
            onChange={handleSearchChange}
            style={{ flex: 1, minWidth: 260 }}
          />

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              { label: 'All Tasks', val: 'all' },
              { label: 'Overlaid Duration', val: 'computed' },
              { label: 'Base Preserved', val: 'base' }
            ].map((f) => (
              <button
                key={f.val}
                onClick={() => handleFilterChange(f.val)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: filter === f.val ? 'var(--blue-500)' : 'var(--bg-elevated)',
                  color: filter === f.val ? '#ffffff' : 'var(--text-secondary)',
                  border: filter === f.val ? 'none' : '1px solid var(--border)',
                  transition: 'all 0.15s'
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Tasks Table ── */}
      <div className="card">
        <div className="card-title">
          <div>
            📋 Tasks Catalog
            <div className="card-subtitle">
              Showing page {page} of {totalPages.toLocaleString()} ({totalCount.toLocaleString()} tasks matching query)
            </div>
          </div>
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Task Identifier</th>
                <th>Project Reference</th>
                <th>Planned Duration</th>
                <th>Elapsed Duration</th>
                <th>Variance (Hrs)</th>
                <th>Container Task</th>
                <th>Metrics Provenance</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                    Loading tasks from database...
                  </td>
                </tr>
              ) : tasks.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                    No tasks found matching criteria.
                  </td>
                </tr>
              ) : (
                tasks.map((t) => (
                  <tr key={t.externalId || t._id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{t.title}</div>
                      <div style={{ fontFamily: 'monospace', fontSize: 10, color: 'var(--text-muted)' }}>
                        {t.externalId || t._id}
                      </div>
                    </td>

                    <td>
                      <div style={{ fontWeight: 500 }}>
                        {t.projectId ? `Project ${t.projectId.slice(0, 8)}` : 'General Backlog'}
                      </div>
                      <div style={{ fontFamily: 'monospace', fontSize: 10, color: 'var(--text-muted)' }}>
                        {t.projectId ? t.projectId.slice(0, 16) + '...' : '—'}
                      </div>
                    </td>

                    <td style={{ fontFamily: 'monospace', fontSize: 12 }}>
                      {t.plannedDuration || '—'}
                    </td>

                    <td style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 600, color: '#2563eb' }}>
                      {t.elapsedDuration || '—'}
                    </td>

                    <td>
                      {t.varianceHours !== null ? (
                        <span style={{
                          fontWeight: 700,
                          color: t.varianceHours > 0 ? '#dc2626' : t.varianceHours < 0 ? '#059669' : 'var(--text-muted)'
                        }}>
                          {t.varianceHours > 0 ? `+${t.varianceHours}h` : `${t.varianceHours}h`}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>

                    <td>
                      <span className={t.isContainer ? 'status-badge status-active' : 'status-badge'}>
                        {t.isContainer ? 'Container' : 'Leaf Task'}
                      </span>
                    </td>

                    <td>
                      <span className={t.hasComputedMetrics ? 'badge-verified' : 'badge-anonymous'}>
                        {t.hasComputedMetrics ? 'Computed Overlaid' : 'Base Task'}
                      </span>
                    </td>

                    <td>
                      <button
                        className="btn-secondary"
                        onClick={() => handleOpenTask(t.externalId || t._id)}
                        style={{ padding: '4px 10px', fontSize: 11 }}
                      >
                        Inspect Task
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* ── Pagination ── */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 16,
          paddingTop: 12,
          borderTop: '1px solid var(--border)',
          flexWrap: 'wrap',
          gap: 12
        }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Showing page {page} of {totalPages.toLocaleString()}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn-secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ← Previous
            </button>
            <button
              className="btn-secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next →
            </button>
          </div>
        </div>
      </div>

      {/* ── MODAL: TASK DETAIL (Condition 1 & 4) ── */}
      {selectedTaskId && (
        <div className="modal-overlay" onClick={handleCloseTask}>
          <div className="modal-content" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Task Specification & Telemetry</div>
              <button className="modal-close" onClick={handleCloseTask}>✕</button>
            </div>

            <div className="modal-body">
              {detailLoading || !taskDetail ? (
                <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                  Loading task telemetry and duration analysis...
                </div>
              ) : (
                <div>
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800 }}>
                        {taskDetail.title}
                      </h2>
                      <span className={taskDetail.hasComputedMetrics ? 'badge-verified' : 'badge-anonymous'}>
                        {taskDetail.metricsStatus}
                      </span>
                      <span className={taskDetail.isContainer ? 'status-badge status-active' : 'status-badge'}>
                        {taskDetail.isContainer ? 'Container Task' : 'Leaf Task'}
                      </span>
                    </div>
                    <div style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                      Task UUID: {taskDetail.externalId || taskDetail._id}
                    </div>
                  </div>

                  {/* Planned vs Elapsed Variance Tiles */}
                  <div className="grid-3" style={{ marginBottom: 20 }}>
                    <div className="card" style={{ padding: 12 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        Planned Duration
                      </div>
                      <div style={{ fontFamily: 'monospace', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginTop: 4 }}>
                        {taskDetail.plannedDuration || 'Unspecified'}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        {taskDetail.plannedSeconds ? `${(taskDetail.plannedSeconds / 3600).toFixed(1)} hrs` : 'No plan budget'}
                      </div>
                    </div>

                    <div className="card" style={{ padding: 12 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        Elapsed Duration
                      </div>
                      <div style={{ fontFamily: 'monospace', fontSize: 16, fontWeight: 700, color: '#2563eb', marginTop: 4 }}>
                        {taskDetail.elapsedDuration || '0s'}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        {taskDetail.elapsedSeconds ? `${(taskDetail.elapsedSeconds / 3600).toFixed(1)} hrs` : '0 hrs logged'}
                      </div>
                    </div>

                    <div className="card" style={{ padding: 12 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        Duration Variance
                      </div>
                      <div style={{
                        fontFamily: 'monospace',
                        fontSize: 16,
                        fontWeight: 700,
                        color: taskDetail.varianceHours > 0 ? '#dc2626' : taskDetail.varianceHours < 0 ? '#059669' : 'var(--text-muted)',
                        marginTop: 4
                      }}>
                        {taskDetail.varianceHours !== null ? `${taskDetail.varianceHours > 0 ? '+' : ''}${taskDetail.varianceHours}h` : 'N/A'}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        {taskDetail.varianceHours > 0 ? 'Over planned estimate' : taskDetail.varianceHours < 0 ? 'Under planned estimate' : 'No baseline comparison'}
                      </div>
                    </div>
                  </div>

                  {/* Condition 1 Note: Do not infer completion from duration */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 14, marginBottom: 20 }}>
                    <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--text-primary)', marginBottom: 4 }}>
                      ⚠️ Audit Compliance Principle (Condition 1):
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      Task completion is <strong>never calculated or inferred from elapsed work duration</strong>. In accordance with dataset standards, elapsed duration represents aggregated declaration logs and can exceed planned estimates without completing the task.
                    </div>
                  </div>

                  {/* Associated Project Information */}
                  <div style={{ background: 'var(--bg-elevated)', borderRadius: 8, padding: 14 }}>
                    <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--text-primary)', marginBottom: 8 }}>
                      Associated Project Context:
                    </div>
                    {taskDetail.project ? (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, fontSize: 12 }}>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Project:</span>{' '}
                          <strong>{taskDetail.project.name}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Project UUID:</span>{' '}
                          <span style={{ fontFamily: 'monospace' }}>{taskDetail.project.externalId}</span>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Planned Project Time:</span>{' '}
                          <span style={{ fontFamily: 'monospace' }}>{taskDetail.project.plannedDuration || '—'}</span>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Elapsed Project Time:</span>{' '}
                          <span style={{ fontFamily: 'monospace' }}>{taskDetail.project.elapsedDuration || '—'}</span>
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Linked Project UUID: {taskDetail.projectId || 'General Task Repository'}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button className="btn-secondary" onClick={handleCloseTask}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ── Create Task with ML Estimation Modal (Phase 3) ── */}
      {createModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: 600 }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">➕ Create New Task</h3>
                <p className="modal-subtitle">Assign work with AI-assisted duration estimation from historical Gryzzly priors</p>
              </div>
              <button className="modal-close" onClick={() => setCreateModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleCreateTask}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {createError && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '10px 14px', borderRadius: 8, fontSize: 13 }}>
                    ⚠️ {createError}
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
                    Task Title *
                  </label>
                  <input
                    className="form-input"
                    placeholder="e.g. Implement authentication refresh rotation"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    required
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
                      Project Reference
                    </label>
                    <input
                      className="form-input"
                      placeholder="e.g. PROJ-ENTERPRISE"
                      value={newProject}
                      onChange={(e) => setNewProject(e.target.value)}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
                      Planned Duration (Hours) *
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="200"
                      className="form-input"
                      value={newPlannedHours}
                      onChange={(e) => setNewPlannedHours(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
                      Priority
                    </label>
                    <select
                      className="form-input"
                      value={newPriority}
                      onChange={(e) => setNewPriority(e.target.value)}
                    >
                      <option value="low">Low Priority</option>
                      <option value="medium">Medium Priority</option>
                      <option value="high">High Priority</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
                      Assignee *
                    </label>
                    <select
                      className="form-input"
                      value={newAssignedTo}
                      onChange={(e) => setNewAssignedTo(e.target.value)}
                      required
                    >
                      {employeesList.map(e => (
                        <option key={e._id} value={e._id}>
                          {e.name} ({e.department || 'Staff'})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  <input
                    type="checkbox"
                    id="containerCheckbox"
                    checked={newIsContainer}
                    onChange={(e) => setNewIsContainer(e.target.checked)}
                  />
                  <label htmlFor="containerCheckbox" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    Container task (holds sub-deliverables)
                  </label>
                </div>

                {/* ── ML Inference Section ── */}
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginTop: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>
                      🤖 AI Duration Prediction
                    </span>
                    <button
                      type="button"
                      onClick={handlePredictDuration}
                      disabled={predictingDuration}
                      style={{
                        background: '#e0e7ff',
                        color: '#3730a3',
                        border: '1px solid #c7d2fe',
                        padding: '4px 10px',
                        borderRadius: 6,
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: predictingDuration ? 'not-allowed' : 'pointer'
                      }}
                    >
                      {predictingDuration ? 'Predicting...' : '⚡ Predict Duration (ML)'}
                    </button>
                  </div>

                  {predictedResult ? (
                    <div style={{ fontSize: 12, color: '#334155' }}>
                      <div>Predicted: <strong>{predictedResult.predicted_duration_hours}h</strong> ({predictedResult.predicted_duration_minutes}m)</div>
                      <div style={{ color: '#64748b', fontSize: 11, marginTop: 2 }}>
                        Expected Window: [{predictedResult.confidence_interval_hours?.join(', ')}]h • Model: {predictedResult.model_name}
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>
                      Click 'Predict Duration' to calculate ML estimates against trained HistGradientBoosting Regressor priors.
                    </div>
                  )}
                </div>

                {/* ── Phase 4 Smart Task Assignment Section ── */}
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: 12, marginTop: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#14532d' }}>
                      ✨ Smart Assignee Recommendation
                    </span>
                    <button
                      type="button"
                      onClick={handleRecommendAssignees}
                      disabled={recommending}
                      style={{
                        background: '#dcfce7',
                        color: '#166534',
                        border: '1px solid #86efac',
                        padding: '4px 10px',
                        borderRadius: 6,
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: recommending ? 'not-allowed' : 'pointer'
                      }}
                    >
                      {recommending ? 'Scoring...' : '🎯 Recommend Best Fit'}
                    </button>
                  </div>

                  {recommendations.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {recommendations.map((rec) => {
                        const selected = String(newAssignedTo) === String(rec.employee._id);
                        return (
                          <div
                            key={rec.employee._id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                              padding: '6px 8px',
                              borderRadius: 6,
                              background: selected ? '#dcfce7' : '#ffffff',
                              border: `1px solid ${selected ? '#22c55e' : '#e2e8f0'}`,
                              fontSize: 11
                            }}
                          >
                            <div>
                              <strong>{rec.employee.name}</strong> ({rec.employee.department} · Score: <strong>{rec.score}/100</strong>)
                              <div style={{ color: '#475569', marginTop: 2 }}>{rec.reasons.slice(0, 2).join(' · ')}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setNewAssignedTo(rec.employee._id);
                                setAssignmentMode('smart_recommended');
                                setAssignmentScore(rec.score);
                                setAssignmentReason(rec.reasons.join('; '));
                              }}
                              style={{
                                padding: '4px 8px',
                                borderRadius: 4,
                                border: 'none',
                                background: selected ? '#16a34a' : '#2563eb',
                                color: '#ffffff',
                                fontWeight: 700,
                                fontSize: 11,
                                cursor: 'pointer'
                              }}
                            >
                              {selected ? '✓ Selected' : 'Select'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: '#15803d' }}>
                      Click 'Recommend Best Fit' to rank available employees by skills, workload, priority, and historical completion.
                    </div>
                  )}
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setCreateModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    background: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    padding: '8px 18px',
                    borderRadius: 6,
                    fontWeight: 700,
                    cursor: submitting ? 'not-allowed' : 'pointer'
                  }}
                >
                  {submitting ? 'Creating...' : 'Create & Assign Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default TaskList;
