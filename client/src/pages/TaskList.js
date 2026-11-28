import React, { useState, useEffect, useCallback } from 'react';
import { getAllTasks, getTask } from '../services/api';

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

  return (
    <div>
      {/* ── Page Header ── */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>
          Tasks & Project Catalog
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
          Comprehensive index of 717,470 tasks with planned vs. elapsed duration variance and computed overlay metrics
        </p>
      </div>

      {/* ── Summary KPI Tiles ── */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Total Ingested Tasks
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#2563eb', marginTop: 4 }}>
            717,470
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            100% preserved base dataset
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Computed Metrics Overlaid
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#059669', marginTop: 4 }}>
            628,466 Tasks
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            87.6% overlay with planned & elapsed duration
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Base Tasks Preserved
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#7c3aed', marginTop: 4 }}>
            89,004 Tasks
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            12.4% unmatched records kept intact
          </div>
        </div>
      </div>

      {/* ── Search & Filter Bar ── */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="form-input"
            placeholder="🔍 Search across 717,470 tasks by task UUID, project UUID or title..."
            value={search}
            onChange={handleSearchChange}
            style={{ flex: 1, minWidth: 260 }}
          />

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              { label: 'All Tasks (717k)', val: 'all' },
              { label: 'Overlaid Duration (628k)', val: 'computed' },
              { label: 'Base Preserved (89k)', val: 'base' }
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
    </div>
  );
};

export default TaskList;
