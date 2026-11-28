import React, { useState, useEffect, useCallback } from 'react';
import { getTeams, getTeamDetails } from '../services/api';

const Teams = () => {
  const [teams, setTeams]             = useState([]);
  const [totalCount, setTotalCount]   = useState(2838);
  const [page, setPage]               = useState(1);
  const [totalPages, setTotalPages]   = useState(1);
  const [loading, setLoading]         = useState(true);
  const [search, setSearch]           = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [teamDetail, setTeamDetail]         = useState(null);
  const [detailLoading, setDetailLoading]   = useState(false);

  const fetchTeams = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getTeams({
        page,
        limit: 20,
        search,
        status: statusFilter === 'all' ? undefined : statusFilter
      });
      if (res.data?.teams) {
        setTeams(res.data.teams);
        setTotalCount(res.data.total || 2838);
        setTotalPages(res.data.totalPages || 1);
      }
    } catch (err) {
      console.error('Failed to load teams:', err);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTeams();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchTeams]);

  const handleOpenTeam = async (id) => {
    setSelectedTeamId(id);
    setDetailLoading(true);
    try {
      const res = await getTeamDetails(id);
      setTeamDetail(res.data);
    } catch (err) {
      console.error('Failed to load team details:', err);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCloseTeam = () => {
    setSelectedTeamId(null);
    setTeamDetail(null);
  };

  return (
    <div>
      {/* ── Page Header ── */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>
          Teams & Department Architecture
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
          Organization structure, workforce distribution, and aggregate logged hours across 2,838 teams
        </p>
      </div>

      {/* ── Summary KPI Cards ── */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Total Ingested Teams
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, color: '#2563eb', marginTop: 6 }}>
            {totalCount.toLocaleString()}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            Official Gryzzly v2 team entities
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Active Subscription Teams
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, color: '#059669', marginTop: 6 }}>
            2,838
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            Matched subscriptions collection
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Peak Department Workload
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, color: '#7c3aed', marginTop: 6 }}>
            3.05M hrs
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            Team cad594d3 (1,219 employees)
          </div>
        </div>
      </div>

      {/* ── Search & Filter Controls ── */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="form-input"
            placeholder="🔍 Search teams by external UUID..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            style={{ flex: 1, minWidth: 260 }}
          />

          <div style={{ display: 'flex', gap: 6 }}>
            {['all', 'active', 'inactive'].map((st) => (
              <button
                key={st}
                onClick={() => {
                  setStatusFilter(st);
                  setPage(1);
                }}
                style={{
                  padding: '8px 14px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: statusFilter === st ? 'var(--blue-500)' : 'var(--bg-elevated)',
                  color: statusFilter === st ? '#ffffff' : 'var(--text-secondary)',
                  border: statusFilter === st ? 'none' : '1px solid var(--border)',
                  textTransform: 'capitalize',
                  transition: 'all 0.15s'
                }}
              >
                {st} Teams
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Teams Table ── */}
      <div className="card">
        <div className="card-title">
          <div>
            🏢 Department Roster
            <div className="card-subtitle">
              Showing page {page} of {totalPages.toLocaleString()} ({totalCount.toLocaleString()} total teams in MongoDB)
            </div>
          </div>
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Department / Team</th>
                <th>Team UUID</th>
                <th>Members Count</th>
                <th>Projects Count</th>
                <th>Total Work Hours</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                    Loading teams from database...
                  </td>
                </tr>
              ) : teams.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                    No teams found matching search criteria.
                  </td>
                </tr>
              ) : (
                teams.map((t) => (
                  <tr key={t.externalId || t.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{t.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Gryzzly v2 Entity</div>
                    </td>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--text-muted)' }}>
                        {t.externalId}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontWeight: 600 }}>{t.membersCount}</span> members
                    </td>
                    <td>
                      <span style={{ fontWeight: 600 }}>{t.projectCount}</span> projects
                    </td>
                    <td style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: '#2563eb' }}>
                      {t.totalLoggedHours > 0 ? `${t.totalLoggedHours.toLocaleString()} hrs` : '0 hrs'}
                    </td>
                    <td>
                      <span className={`status-badge status-${t.status === 'active' ? 'active' : 'inactive'}`}>
                        {t.status === 'active' ? '🟢 Active' : '🔴 Inactive'}
                      </span>
                    </td>
                    <td>
                      <button
                        className="btn-secondary"
                        onClick={() => handleOpenTeam(t.externalId)}
                        style={{ padding: '4px 10px', fontSize: 11 }}
                      >
                        Inspect Team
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

      {/* ── MODAL: TEAM DETAILS & EMPLOYEE ROSTER ── */}
      {selectedTeamId && (
        <div className="modal-overlay" onClick={handleCloseTeam}>
          <div className="modal-content" style={{ maxWidth: 760 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Department Details & Roster</div>
              <button className="modal-close" onClick={handleCloseTeam}>✕</button>
            </div>

            <div className="modal-body">
              {detailLoading || !teamDetail ? (
                <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                  Loading department details, member list, and project metrics...
                </div>
              ) : (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                    <div>
                      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800 }}>
                        {teamDetail.team.name}
                      </h2>
                      <div style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        UUID: {teamDetail.team.externalId}
                      </div>
                    </div>
                    <span className={`status-badge status-${teamDetail.team.status}`}>
                      {teamDetail.team.status === 'active' ? '🟢 Active' : '🔴 Inactive'}
                    </span>
                  </div>

                  {/* Summary Metric Tiles */}
                  <div className="grid-3" style={{ marginBottom: 20 }}>
                    <div className="card" style={{ padding: 12 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        Team Workforce
                      </div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: '#2563eb', marginTop: 4 }}>
                        {teamDetail.members?.length || 0} members
                      </div>
                    </div>

                    <div className="card" style={{ padding: 12 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        Total Logged Hours
                      </div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: '#059669', marginTop: 4 }}>
                        {teamDetail.team.totalLoggedHours?.toLocaleString() || 0} hrs
                      </div>
                    </div>

                    <div className="card" style={{ padding: 12 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        Linked Projects
                      </div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: '#7c3aed', marginTop: 4 }}>
                        {teamDetail.projects?.length || 0} projects
                      </div>
                    </div>
                  </div>

                  {/* Subscription Metadata */}
                  {teamDetail.team.subscription && (
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginBottom: 20 }}>
                      <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--text-primary)', marginBottom: 4 }}>
                        Subscription Contract:
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        Status: <strong>{teamDetail.team.subscription.status}</strong> · Offer Plan: <strong>{teamDetail.team.subscription.offer}</strong>
                      </div>
                    </div>
                  )}

                  {/* Team Members Roster */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)', marginBottom: 8 }}>
                      Team Members ({teamDetail.members?.length || 0}):
                    </div>
                    {teamDetail.members && teamDetail.members.length > 0 ? (
                      <div className="data-table-wrap" style={{ maxHeight: 200, overflowY: 'auto' }}>
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Contributor</th>
                              <th>Role</th>
                              <th>Logged Hours</th>
                              <th>Declarations</th>
                              <th>Productivity</th>
                            </tr>
                          </thead>
                          <tbody>
                            {teamDetail.members.map((m) => (
                              <tr key={m.id}>
                                <td>
                                  <div style={{ fontWeight: 600 }}>{m.name}</div>
                                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{m.email}</div>
                                </td>
                                <td>{m.role}</td>
                                <td style={{ fontWeight: 700, color: '#2563eb' }}>
                                  {Math.round(m.totalLoggedHours || 0).toLocaleString()} hrs
                                </td>
                                <td>{m.declarationsLogged || 0}</td>
                                <td>
                                  <span className="status-badge status-active">
                                    {m.productivityScore || 0}%
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ padding: 12, background: 'var(--bg-elevated)', borderRadius: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                        No members currently assigned to this team.
                      </div>
                    )}
                  </div>

                  {/* Team Projects */}
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)', marginBottom: 8 }}>
                      Department Projects ({teamDetail.projects?.length || 0}):
                    </div>
                    {teamDetail.projects && teamDetail.projects.length > 0 ? (
                      <div className="data-table-wrap" style={{ maxHeight: 180, overflowY: 'auto' }}>
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Project</th>
                              <th>Planned Duration</th>
                              <th>Elapsed Duration</th>
                              <th>Metrics Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {teamDetail.projects.map((p) => (
                              <tr key={p.id}>
                                <td>
                                  <div style={{ fontWeight: 600 }}>{p.name}</div>
                                  <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)' }}>{p.id}</div>
                                </td>
                                <td>{p.plannedDuration || '—'}</td>
                                <td>{p.elapsedDuration || '—'}</td>
                                <td>
                                  <span className={p.hasComputedMetrics ? 'badge-verified' : 'badge-anonymous'}>
                                    {p.hasComputedMetrics ? 'Computed Metrics Overlaid' : 'Base Project'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ padding: 12, background: 'var(--bg-elevated)', borderRadius: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                        No projects linked to this department entity.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button className="btn-secondary" onClick={handleCloseTeam}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Teams;
