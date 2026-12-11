import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getMyEmployeeDashboard,
  getMyWorkdayTimeline,
  checkInAttendance,
  checkOutAttendance,
  startAttendanceBreak,
  endAttendanceBreak
} from '../services/api';
import { LoadingState, ErrorState } from '../components/ui/StateFeedback';
import AnimatedValue from '../components/ui/AnimatedValue';
import {
  IconClock,
  IconClipboardList,
  IconZap,
  IconFolder,
  IconBell
} from '../components/AttendanceIcons';

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtMinutes(mins) {
  if (!mins || mins <= 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function todayYMD() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const EmployeeDashboard = () => {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [actionErr, setActionErr] = useState('');
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [dashRes, tlRes] = await Promise.all([
        getMyEmployeeDashboard(),
        getMyWorkdayTimeline({ date: todayYMD(), tzOffsetMinutes: new Date().getTimezoneOffset(), limit: 15 })
      ]);
      setData(dashRes.data);
      setTimeline(tlRes.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load your personal employee dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAttendanceAction = async (fn, successLabel) => {
    setBusy(true);
    setActionMsg('');
    setActionErr('');
    try {
      await fn();
      setActionMsg(successLabel);
      await loadAll();
    } catch (err) {
      setActionErr(err.response?.data?.message || 'Attendance action could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return <LoadingState message="Loading your personal workspace..." />;
  }

  if (error && !data) {
    return <ErrorState message={error} onRetry={loadAll} />;
  }

  const profile = data?.profile || {};
  const todayAtt = data?.attendance?.today || null;
  const attHistory = data?.attendance?.history || [];
  const taskCounts = data?.tasks?.counts || {};
  const tasks = data?.tasks?.items || [];
  const projects = data?.projects || [];
  const leaveBalances = data?.leaves?.balances || [];
  const leaveHistory = data?.leaves?.history || [];
  const notifications = data?.notifications || [];
  const sharedDocs = data?.documents?.shared || [];
  const docRequests = data?.documents?.accessRequests || [];
  const productivity = data?.productivity || {};
  const timelineEvents = timeline?.events || [];

  const activeBreak = (todayAtt?.breaks || []).find((b) => !b.breakEnd);
  const isCheckedIn = Boolean(todayAtt?.checkInTime);
  const isCheckedOut = Boolean(todayAtt?.checkOutTime);

  return (
    <div style={{ maxWidth: 1220, margin: '0 auto' }}>
      {/* Hero Profile & Workspace Header */}
      <div className="dash-hero-banner" style={{ marginBottom: 18 }}>
        <div className="dash-hero-content">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="dash-hero-title">Welcome, {profile.name || 'Employee'}</h1>
              <span className="dash-pill-glass">
                {profile.employeeIdCode || 'Employee'}
              </span>
              <span className="dash-pill-glass" style={{ textTransform: 'capitalize', color: '#86efac', borderColor: 'rgba(134, 239, 172, 0.3)' }}>
                <span className="live-dot" style={{ width: 6, height: 6 }} />
                {profile.status || 'active'}
              </span>
            </div>
            <p className="dash-hero-subtitle">
              {profile.role || 'Team Member'} · {profile.department || 'General'} · {profile.email}
              {profile.reportingManager ? ` · Reports to ${profile.reportingManager.name}` : ''}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="dash-hero-btn dash-hero-btn-primary"
              onClick={() => navigate('/workday-timeline')}
            >
              <IconClock size={14} />
              <span>Workday Timeline →</span>
            </button>
            <button
              type="button"
              className="dash-hero-btn"
              onClick={() => navigate('/profile')}
            >
              My Profile
            </button>
          </div>
        </div>
      </div>

      {/* Password Update Advisory if Temporary Credential */}
      {profile.mustChangePassword && (
        <div style={{
          marginBottom: 16,
          padding: '12px 16px',
          borderRadius: 10,
          background: 'var(--yellow-bg)',
          border: '1px solid var(--yellow-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10
        }}>
          <div style={{ fontSize: 13, color: '#8a5d14', fontWeight: 500 }}>
            Security Notice: You are using an initial temporary password. Please set your personal password in Account Security.
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => navigate('/onboarding')}
            style={{ padding: '5px 12px', fontSize: 12 }}
          >
            Change Password →
          </button>
        </div>
      )}

      {actionMsg && (
        <div style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 8, background: 'var(--green-bg)', border: '1px solid var(--green-border)', color: 'var(--green)', fontSize: 13, fontWeight: 600 }}>
          {actionMsg}
        </div>
      )}
      {actionErr && (
        <div style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 8, background: 'var(--red-bg)', border: '1px solid var(--red-border)', color: 'var(--red)', fontSize: 13, fontWeight: 600 }}>
          {actionErr}
        </div>
      )}

      {/* Today's Attendance & Break Controls */}
      <div className="ds-card ds-stagger-item" style={{ marginBottom: 18, '--stagger-idx': 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)' }}>
              Today&apos;s Attendance ({todayYMD()})
            </div>
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginTop: 8, fontSize: 13 }}>
              <span>
                Status: <strong style={{ textTransform: 'capitalize' }}>{todayAtt?.status || 'Not checked in'}</strong>
              </span>
              <span>Check-in: <strong>{fmtTime(todayAtt?.checkInTime)}</strong></span>
              <span>Check-out: <strong>{fmtTime(todayAtt?.checkOutTime)}</strong></span>
              <span>Breaks: <strong>{fmtMinutes(todayAtt?.totalBreakMinutes)}</strong> ({(todayAtt?.breaks || []).length})</span>
              <span>Working: <strong>{fmtMinutes(todayAtt?.totalWorkingMinutes)}</strong></span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {!isCheckedIn && (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => handleAttendanceAction(() => checkInAttendance({}), 'Checked in successfully.')}
                style={{ width: 'auto', padding: '8px 16px' }}
              >
                Check In
              </button>
            )}
            {isCheckedIn && !isCheckedOut && !activeBreak && (
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={() => handleAttendanceAction(() => startAttendanceBreak({ reason: 'Break' }), 'Break started.')}
                style={{ padding: '8px 14px' }}
              >
                Start Break
              </button>
            )}
            {isCheckedIn && !isCheckedOut && activeBreak && (
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={() => handleAttendanceAction(() => endAttendanceBreak(), 'Break ended.')}
                style={{ padding: '8px 14px', borderColor: 'var(--yellow)', color: '#8a5d14' }}
              >
                End Break
              </button>
            )}
            {isCheckedIn && !isCheckedOut && (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => handleAttendanceAction(() => checkOutAttendance(), 'Checked out successfully.')}
                style={{ width: 'auto', padding: '8px 16px' }}
              >
                Check Out
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4 Compact Summary KPI Cards */}
      <div className="ds-grid-4" style={{ marginBottom: 20 }}>
        <div
          className="ds-card ds-card-interactive ds-stagger-item"
          style={{ '--stagger-idx': 1, '--card-accent': 'linear-gradient(90deg, #5267d9, #38bdf8)' }}
          onClick={() => navigate('/tasks')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="ds-stat-label">Assigned Tasks</div>
            <span className="ds-card-icon" style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(82, 103, 217, 0.12)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <IconClipboardList size={15} color="#5267d9" />
            </span>
          </div>
          <div className="ds-stat-value" style={{ color: '#2563eb' }}>
            <AnimatedValue value={taskCounts.total ?? 0} />
          </div>
          <div className="ds-stat-sub">
            {taskCounts.completed ?? 0} completed · {(taskCounts.pending ?? 0) + (taskCounts.inProgress ?? 0)} active
          </div>
        </div>

        <div
          className="ds-card ds-card-interactive ds-stagger-item"
          style={{ '--stagger-idx': 2, '--card-accent': 'linear-gradient(90deg, #059669, #34d399)', cursor: 'default' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="ds-stat-label">Personal Productivity</div>
            <span className="ds-card-icon" style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(5, 150, 105, 0.12)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <IconZap size={15} color="#059669" />
            </span>
          </div>
          <div className="ds-stat-value" style={{ color: '#059669' }}>
            {productivity?.score != null ? <AnimatedValue value={`${productivity.score}/100`} /> : '—'}
          </div>
          <div className="ds-stat-sub">
            {productivity?.grade ? `Grade ${productivity.grade} · ${productivity.category}` : 'Calculated from verified records'}
          </div>
        </div>

        <div
          className="ds-card ds-card-interactive ds-stagger-item"
          style={{ '--stagger-idx': 3, '--card-accent': 'linear-gradient(90deg, #7c3aed, #a78bfa)' }}
          onClick={() => navigate('/projects')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="ds-stat-label">Assigned Projects</div>
            <span className="ds-card-icon" style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(124, 58, 237, 0.12)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <IconFolder size={15} color="#7c3aed" />
            </span>
          </div>
          <div className="ds-stat-value" style={{ color: '#7c3aed' }}>
            <AnimatedValue value={projects.length} />
          </div>
          <div className="ds-stat-sub">
            {projects.length > 0 ? projects.slice(0, 2).map((p) => p.name).join(', ') : 'No projects assigned'}
          </div>
        </div>

        <div
          className="ds-card ds-card-interactive ds-stagger-item"
          style={{ '--stagger-idx': 4, '--card-accent': 'linear-gradient(90deg, #d97706, #fbbf24)' }}
          onClick={() => navigate('/notifications')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="ds-stat-label">Notifications & Docs</div>
            <span className="ds-card-icon" style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(217, 119, 6, 0.12)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <IconBell size={15} color="#d97706" />
            </span>
          </div>
          <div className="ds-stat-value" style={{ color: '#d97706' }}>
            <AnimatedValue value={notifications.length} />
          </div>
          <div className="ds-stat-sub">
            {sharedDocs.length} accessible document(s) · {docRequests.length} request(s)
          </div>
        </div>
      </div>

      {/* Main 2-Column Content */}
      <div className="ds-grid-2" style={{ marginBottom: 20 }}>
        {/* Assigned Tasks */}
        <div className="ds-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>My Assigned Tasks</h3>
            <button type="button" className="btn-secondary" onClick={() => navigate('/tasks')} style={{ padding: '4px 10px', fontSize: 12 }}>
              View All →
            </button>
          </div>
          {tasks.length === 0 ? (
            <div style={{ padding: '20px 0', color: 'var(--text-muted)', fontSize: 13 }}>
              No tasks currently assigned to your account.
            </div>
          ) : (
            <div className="ds-table-wrap">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Project</th>
                    <th>Status</th>
                    <th>Due</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.slice(0, 6).map((t) => (
                    <tr key={t._id}>
                      <td style={{ fontWeight: 600 }}>{t.title}</td>
                      <td>{t.project || '—'}</td>
                      <td>
                        <span className="ds-badge" style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', textTransform: 'capitalize' }}>
                          {t.status}
                        </span>
                      </td>
                      <td>{t.dueDate ? new Date(t.dueDate).toLocaleDateString() : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Today's Personal Workday Timeline Preview */}
        <div className="ds-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Today&apos;s Workday Timeline</h3>
            <button type="button" className="btn-secondary" onClick={() => navigate('/workday-timeline')} style={{ padding: '4px 10px', fontSize: 12 }}>
              Full Timeline →
            </button>
          </div>
          {timelineEvents.length === 0 ? (
            <div style={{ padding: '20px 0', color: 'var(--text-muted)', fontSize: 13 }}>
              No recorded workday activity for today yet. Check in or start a task to record events.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {timelineEvents.slice(0, 6).map((ev) => (
                <div key={ev.eventId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: 'var(--bg-base)', borderRadius: 8, border: '1px solid var(--border)' }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{ev.title}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{ev.description}</div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
                    {fmtTime(ev.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom 2-Column Row: Attendance History + Leave & Documents */}
      <div className="ds-grid-2" style={{ marginBottom: 20 }}>
        {/* Attendance & Break History */}
        <div className="ds-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Recent Attendance & Breaks</h3>
            <button type="button" className="btn-secondary" onClick={() => navigate('/attendance')} style={{ padding: '4px 10px', fontSize: 12 }}>
              Attendance Page →
            </button>
          </div>
          {attHistory.length === 0 ? (
            <div style={{ padding: '16px 0', color: 'var(--text-muted)', fontSize: 13 }}>
              No attendance history recorded yet.
            </div>
          ) : (
            <div className="ds-table-wrap">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>In</th>
                    <th>Out</th>
                    <th>Breaks</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {attHistory.slice(0, 5).map((a) => (
                    <tr key={a._id}>
                      <td>{a.attendanceDate}</td>
                      <td>{fmtTime(a.checkInTime)}</td>
                      <td>{fmtTime(a.checkOutTime)}</td>
                      <td>{fmtMinutes(a.totalBreakMinutes)}</td>
                      <td style={{ textTransform: 'capitalize' }}>{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Leave Balances, Leave History & Notifications */}
        <div className="ds-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Leave Balance & Notifications</h3>
            <button type="button" className="btn-secondary" onClick={() => navigate('/leave')} style={{ padding: '4px 10px', fontSize: 12 }}>
              Apply Leave →
            </button>
          </div>

          {leaveBalances.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              {leaveBalances.map((lb) => (
                <div key={lb.leaveType} style={{ padding: '6px 10px', background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}>
                  <strong>{lb.leaveType}:</strong> {lb.availableDays}d
                </div>
              ))}
            </div>
          )}

          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
            Recent Leave Requests ({leaveHistory.length})
          </div>
          {leaveHistory.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
              No leave requests submitted.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
              {leaveHistory.slice(0, 3).map((lv) => (
                <div key={lv._id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                  <span>{lv.leaveType} ({lv.days}d)</span>
                  <strong>{lv.status}</strong>
                </div>
              ))}
            </div>
          )}

          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
            Recent Notifications ({notifications.length})
          </div>
          {notifications.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No notifications recorded.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {notifications.slice(0, 3).map((n) => (
                <div key={n._id} style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  • {n.emailSubject || n.emailBodyPreview || n.notificationType}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Productivity Methodology & Transparency Note */}
      <div className="ds-card" style={{ background: 'var(--bg-base)' }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
          Personal Productivity Breakdown
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {productivity?.formula || 'Derived from verified assigned task completion, schedule adherence, on-time delivery, and platform session status.'}
        </div>
      </div>
    </div>
  );
};

export default EmployeeDashboard;
