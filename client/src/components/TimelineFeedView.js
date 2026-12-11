import React from 'react';
import { useNavigate } from 'react-router-dom';

const CATEGORIES = [
  { key: 'all', label: 'All Events', icon: '•' },
  { key: 'attendance', label: 'Attendance', icon: '🕒' },
  { key: 'tasks', label: 'Tasks', icon: '📋' },
  { key: 'breaks', label: 'Breaks', icon: '☕' },
  { key: 'browser_activity', label: 'Browser Activity', icon: '🖥️' },
  { key: 'documents', label: 'Documents', icon: '📄' },
  { key: 'leave', label: 'Leave & Permissions', icon: '🏖️' }
];

const CATEGORY_COLORS = {
  attendance: '#5267d9',
  tasks: '#26966f',
  breaks: '#d99a35',
  browser_activity: '#697586',
  documents: '#7c3aed',
  leave: '#0ea5e9'
};

const EVENT_ICONS = {
  attendance_check_in: '🟢',
  attendance_check_out: '🔵',
  attendance_correction_requested: '📝',
  attendance_correction_reviewed: '✅',
  login_session: '🔑',
  logout_session: '🚪',
  break_started: '☕',
  break_ended: '⏱️',
  task_assigned: '📌',
  task_started_or_created: '📋',
  task_submitted: '📤',
  task_reviewed: '🔍',
  task_completed: '✅',
  task_status_changed: '🔄',
  session_started: '💻',
  session_ended: '🖥️',
  session_timeout: '⚠️',
  visibility_hidden: '👁️‍🗨️',
  visibility_visible: '👁️',
  window_blur: '◫',
  window_focus: '▣',
  document_uploaded: '📄',
  document_version_uploaded: '📑',
  document_access_requested: '🔐',
  leave_submitted: '🏖️',
  leave_cancelled: '✖️'
};

function formatTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateTime(iso, showDate) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  if (showDate) {
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDuration(mins, secs) {
  if (secs != null && secs > 0 && secs < 60) return `${secs}s`;
  if (mins != null && mins > 0) {
    if (mins >= 60) {
      const h = Math.floor(mins / 60);
      const m = Math.round(mins % 60);
      return m > 0 ? `${h}h ${m}m` : `${h}h`;
    }
    return `${Math.round(mins)}m`;
  }
  return null;
}

const TimelineFeedView = ({
  data,
  loading,
  error,
  onRetry,
  selectedCategory,
  onCategoryChange,
  searchQuery,
  onSearchChange
}) => {
  const navigate = useNavigate();

  if (loading && !data) {
    return (
      <div className="wt-timeline-panel">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="wt-skeleton" />
          <div className="wt-skeleton" />
          <div className="wt-skeleton" />
          <div className="wt-skeleton" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="wt-timeline-panel" style={{ borderColor: 'var(--red-border)', background: 'var(--red-bg)' }}>
        <div style={{ fontWeight: 700, color: 'var(--red)', marginBottom: 6 }}>Unable to Load Workday Timeline</div>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>{error}</div>
        {onRetry && (
          <button type="button" className="btn-secondary" onClick={onRetry}>
            Retry
          </button>
        )}
      </div>
    );
  }

  const summary = data?.summary || {};
  const counts = data?.categoryCounts || {};
  const events = data?.events || [];
  const isRange = data?.dateRange && data.dateRange.startDate !== data.dateRange.endDate;

  return (
    <>
      {/* Compact 5-Card Daily Summary */}
      <div className="wt-summary-grid">
        <div className="wt-summary-card">
          <div className="wt-summary-label">Check-in Time</div>
          <div className="wt-summary-value">{formatTime(summary.checkInTime)}</div>
          <div className="wt-summary-sub">
            {summary.lateArrivalMinutes > 0
              ? `Late by ${summary.lateArrivalMinutes}m`
              : summary.attendanceStatus || 'No record'}
          </div>
        </div>

        <div className="wt-summary-card">
          <div className="wt-summary-label">Check-out Time</div>
          <div className="wt-summary-value">{formatTime(summary.checkOutTime)}</div>
          <div className="wt-summary-sub">
            {summary.checkOutTime ? 'Recorded checkout' : summary.checkInTime ? 'Not checked out' : 'No record'}
          </div>
        </div>

        <div className="wt-summary-card">
          <div className="wt-summary-label">Tasks Completed</div>
          <div className="wt-summary-value">{summary.tasksCompleted ?? 0}</div>
          <div className="wt-summary-sub">
            {summary.tasksActiveInRange ?? 0} task event(s) in window
          </div>
        </div>

        <div className="wt-summary-card">
          <div className="wt-summary-label">Break Duration</div>
          <div className="wt-summary-value">
            {summary.breakDurationMinutes ? `${summary.breakDurationMinutes}m` : '0m'}
          </div>
          <div className="wt-summary-sub">
            {summary.breakCount ?? 0} recorded break(s)
          </div>
        </div>

        <div className="wt-summary-card">
          <div className="wt-summary-label">Recorded Work Session</div>
          <div className="wt-summary-value">
            {summary.recordedWorkDurationMinutes
              ? formatDuration(summary.recordedWorkDurationMinutes, null)
              : '—'}
          </div>
          <div className="wt-summary-sub">
            {summary.hasActivityData
              ? `${summary.browserSessionCount || 0} browser session(s) tracked`
              : 'No activity data recorded'}
          </div>
        </div>
      </div>

      {/* Category Filter Chips + Search */}
      <div className="wt-filter-bar">
        <div className="wt-chip-group" role="tablist" aria-label="Timeline event category filters">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.key;
            const cnt = counts[cat.key] ?? 0;
            return (
              <button
                key={cat.key}
                type="button"
                className={`wt-chip ${active ? 'active' : ''}`}
                onClick={() => onCategoryChange(cat.key)}
              >
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
                <span style={{ opacity: 0.75, fontSize: 11 }}>({cnt})</span>
              </button>
            );
          })}
        </div>

        <input
          type="text"
          className="form-input"
          placeholder="Filter events by title or keyword..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          style={{ maxWidth: 260, padding: '7px 12px', fontSize: 12.5 }}
          aria-label="Filter timeline events"
        />
      </div>

      {/* Privacy & Accuracy Notice for Browser Activity */}
      {(selectedCategory === 'browser_activity' || selectedCategory === 'all') && (
        <div style={{
          marginBottom: 14,
          padding: '9px 14px',
          borderRadius: 8,
          background: '#f2f4f8',
          border: '1px solid var(--border)',
          fontSize: 12,
          color: 'var(--text-secondary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8
        }}>
          <span>
            Browser tab visibility events indicate tab focus changes only and do not automatically indicate employee inactivity or unproductivity.
          </span>
          {!summary.hasActivityData && (
            <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>
              No browser activity data recorded
            </span>
          )}
        </div>
      )}

      {/* Chronological Vertical Timeline */}
      <div className="wt-timeline-panel">
        {events.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '44px 16px' }}>
            <div style={{ fontSize: 28, marginBottom: 10 }}>🗓️</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
              No recorded workday activity for this date.
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Try selecting another date or switching the category filter back to All Events.
            </div>
          </div>
        ) : (
          <div className="wt-timeline-list">
            {events.map((evt) => {
              const dotColor = CATEGORY_COLORS[evt.category] || '#5267d9';
              const icon = EVENT_ICONS[evt.eventType] || '•';
              const durText = formatDuration(evt.durationMinutes, evt.durationSeconds);
              const route = evt.entityRef?.route;

              return (
                <div key={evt.eventId} className="wt-item">
                  <span className="wt-dot" style={{ borderColor: dotColor }} />
                  <div
                    className={`wt-event-card ${route ? 'clickable' : ''}`}
                    onClick={() => route && navigate(route)}
                    role={route ? 'button' : undefined}
                    tabIndex={route ? 0 : undefined}
                    onKeyDown={(e) => {
                      if (route && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        navigate(route);
                      }
                    }}
                  >
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      flexWrap: 'wrap',
                      gap: 8
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 14 }}>{icon}</span>
                        <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary)' }}>
                          {evt.title}
                        </span>
                        {evt.status && (
                          <span className="ds-badge" style={{
                            background: '#ffffff',
                            border: '1px solid var(--border)',
                            color: 'var(--text-secondary)',
                            textTransform: 'capitalize'
                          }}>
                            {String(evt.status).replace(/_/g, ' ')}
                          </span>
                        )}
                        {durText && (
                          <span className="ds-badge" style={{
                            background: 'var(--blue-50)',
                            color: 'var(--blue-600)'
                          }}>
                            {durText}{evt.durationSource ? ` · ${evt.durationSource}` : ''}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
                          {formatDateTime(evt.timestamp, isRange)}
                        </span>
                        {route && (
                          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--blue-500)' }}>
                            Open →
                          </span>
                        )}
                      </div>
                    </div>

                    {evt.description && (
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 6, paddingLeft: 24 }}>
                        {evt.description}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
};

export default TimelineFeedView;
