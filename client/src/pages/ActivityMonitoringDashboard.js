import React, { useEffect, useState, useCallback } from 'react';
import {
  getMonitoringDashboard,
  checkMonitoringTimeouts,
  acknowledgeActivityAlert,
  resolveActivityAlert,
  updateMonitoringConfig,
  sendDailySummaryEmail,
  exportActivityMonitoringCSV
} from '../services/api';
import { getSocket } from '../services/socket';

const ActivityMonitoringDashboard = () => {
  const user = JSON.parse(localStorage.getItem('emp_user') || '{}');
  const isAdmin = !!user.isAdmin || String(user.role || '').toLowerCase() === 'admin';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [thresholdInput, setThresholdInput] = useState(300);
  const [searchTerm, setSearchTerm] = useState('');
  const [empFilter, setEmpFilter] = useState('all');
  const [eventTypeFilter, setEventTypeFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [selectedEvent, setSelectedEvent] = useState(null);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await getMonitoringDashboard({});
      setData(res.data);
      if (res.data?.config?.inactivityThresholdSeconds) {
        setThresholdInput(res.data.config.inactivityThresholdSeconds);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Unable to load activity monitoring dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const refresh = () => loadDashboard();
    socket.on('activity_alert_created', refresh);
    socket.on('activity_alert_acknowledged', refresh);
    socket.on('activity_alert_resolved', refresh);
    return () => {
      socket.off('activity_alert_created', refresh);
      socket.off('activity_alert_acknowledged', refresh);
      socket.off('activity_alert_resolved', refresh);
    };
  }, [loadDashboard]);

  const handleCheckTimeouts = async () => {
    try {
      const res = await checkMonitoringTimeouts({});
      setStatusMsg(`Checked timeouts: ${res.data.timedOutCount} stale session(s) marked timeout.`);
      await loadDashboard();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Timeout check failed.');
    }
  };

  const handleAck = async (alertId) => {
    try {
      await acknowledgeActivityAlert(alertId);
      setStatusMsg(`Alert ${alertId} acknowledged.`);
      await loadDashboard();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Acknowledge failed.');
    }
  };

  const handleResolve = async (alertId) => {
    try {
      await resolveActivityAlert(alertId, 'Reviewed and resolved via dashboard');
      setStatusMsg(`Alert ${alertId} resolved.`);
      await loadDashboard();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Resolve failed.');
    }
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    try {
      await updateMonitoringConfig({ inactivityThresholdSeconds: Number(thresholdInput) });
      setStatusMsg('Monitoring threshold configuration updated.');
      await loadDashboard();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Config update failed.');
    }
  };

  const handleDailySummary = async () => {
    try {
      const res = await sendDailySummaryEmail({});
      setStatusMsg(`Daily summary email status: ${res.data.deliveryLog?.status}`);
      await loadDashboard();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Daily summary failed.');
    }
  };

  const handleExportCSV = async () => {
    try {
      const res = await exportActivityMonitoringCSV({});
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'swmi-activity-report.csv';
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      setErrorMsg('CSV export failed.');
    }
  };

  if (loading) return <div className="page-container"><p>Loading monitoring telemetry...</p></div>;

  const counts = data?.counts || {};

  return (
    <div className="page-container">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ margin: 0 }}>{isAdmin ? 'Admin Activity & Email Alert Monitoring' : `${data?.scope || ''} Activity Monitoring`}</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '14px' }}>
            Live browser visibility, heartbeat timeouts, department summaries, and SMTP email delivery tracking.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={handleCheckTimeouts}>Check Heartbeat Timeouts</button>
          <button type="button" className="btn btn-secondary" onClick={handleDailySummary}>Send Daily Summary</button>
          <button type="button" className="btn btn-primary" onClick={handleExportCSV}>Export CSV</button>
        </div>
      </div>

      {errorMsg && <div className="card" style={{ padding: '12px', marginBottom: '12px', backgroundColor: '#fee2e2', color: '#991b1b' }}>{errorMsg}</div>}
      {statusMsg && <div className="card" style={{ padding: '12px', marginBottom: '12px', backgroundColor: '#dcfce7', color: '#166534' }}>{statusMsg}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px', marginBottom: '16px' }}>
        {[
          ['Active Sessions', counts.activeSessions ?? 0],
          ['Away Sessions', counts.awaySessions ?? 0],
          ['Connection Timeouts', counts.timeoutSessions ?? 0],
          ['Tab-Switch Events', counts.tabSwitchEvents ?? 0],
          ['Pending Alerts', counts.pendingAlerts ?? 0],
          ['Emails Delivered', counts.emailDelivered ?? 0],
          ['Emails Failed', counts.emailFailed ?? 0],
          ['Emails Simulated', counts.emailSimulated ?? 0]
        ].map(([label, val]) => (
          <div key={label} className="card" style={{ padding: '14px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{label}</div>
            <div style={{ fontSize: '22px', fontWeight: 700 }}>{val}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: '14px', marginBottom: '16px' }}>
        <form onSubmit={handleSaveConfig} style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <strong>Inactivity Alert Threshold (seconds):</strong>
          <input
            type="number"
            min="10"
            value={thresholdInput}
            onChange={(e) => setThresholdInput(e.target.value)}
            className="form-control"
            style={{ width: '120px', padding: '6px' }}
          />
          <button type="submit" className="btn btn-primary">Save Threshold</button>
        </form>
      </div>

      <div className="card" style={{ padding: '16px', marginBottom: '16px', overflowX: 'auto' }}>
        <h3 style={{ marginTop: 0 }}>Manager Activity Alerts ({(data?.recentAlerts || []).length})</h3>
        <table className="table" style={{ width: '100%', fontSize: '13px' }}>
          <thead>
            <tr>
              <th>Alert ID</th>
              <th>Employee</th>
              <th>Department</th>
              <th>Type</th>
              <th>Away (s)</th>
              <th>Status</th>
              <th>Escalated</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {(data?.recentAlerts || []).map((a) => (
              <tr key={a.alertId}>
                <td><code>{a.alertId}</code></td>
                <td>{a.employeeName}</td>
                <td>{a.department}</td>
                <td>{a.alertType}</td>
                <td>{a.awayDurationSeconds}</td>
                <td><strong>{a.status}</strong></td>
                <td>{a.escalatedToAdmin ? 'Yes' : 'No'}</td>
                <td style={{ display: 'flex', gap: '6px' }}>
                  {a.status === 'PENDING' && (
                    <button type="button" className="btn btn-secondary" style={{ fontSize: '12px', padding: '3px 8px' }} onClick={() => handleAck(a.alertId)}>
                      Acknowledge
                    </button>
                  )}
                  {a.status !== 'RESOLVED' && (
                    <button type="button" className="btn btn-primary" style={{ fontSize: '12px', padding: '3px 8px' }} onClick={() => handleResolve(a.alertId)}>
                      Resolve
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ padding: '16px', marginBottom: '16px', overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Recorded Activity Events ({(data?.recentEvents || []).length})</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="text"
              className="form-input"
              placeholder="Search employee or event..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ width: 190, padding: '6px 10px', fontSize: 12 }}
            />
            <select
              className="form-input"
              value={empFilter}
              onChange={(e) => setEmpFilter(e.target.value)}
              style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }}
            >
              <option value="all">All Employees</option>
              {Array.from(new Map((data?.recentEvents || []).map(ev => [ev.employee?._id || ev.employee, ev.employee?.name || ev.employeeIdCode || 'Staff'])).entries()).map(([id, name]) => (
                <option key={id} value={String(id)}>{name}</option>
              ))}
            </select>
            <select
              className="form-input"
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value)}
              style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }}
            >
              <option value="all">All Event Types</option>
              <option value="heartbeat">Heartbeat</option>
              <option value="visibility_hidden">Tab Switch Away</option>
              <option value="visibility_visible">Tab Return</option>
              <option value="window_blur">Window Unfocused</option>
              <option value="window_focus">Window Focused</option>
              <option value="session_timeout">Inactivity / Timeout</option>
              <option value="page_exit">Page Exit</option>
            </select>
            <input
              type="date"
              className="form-input"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }}
            />
          </div>
        </div>
        <table className="table" style={{ width: '100%', fontSize: '13px' }}>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Employee</th>
              <th>Event Type</th>
              <th>Visibility</th>
              <th>Away (s)</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {(data?.recentEvents || [])
              .filter(ev => {
                if (empFilter !== 'all' && String(ev.employee?._id || ev.employee) !== empFilter) return false;
                if (eventTypeFilter !== 'all' && ev.eventType !== eventTypeFilter) return false;
                if (dateFilter && (!ev.serverTimestamp || !new Date(ev.serverTimestamp).toISOString().startsWith(dateFilter))) return false;
                if (searchTerm.trim()) {
                  const q = searchTerm.trim().toLowerCase();
                  return (
                    String(ev.employee?.name || '').toLowerCase().includes(q) ||
                    String(ev.eventType || '').toLowerCase().includes(q) ||
                    String(ev.sessionId || '').toLowerCase().includes(q)
                  );
                }
                return true;
              })
              .map(ev => (
                <tr key={ev.eventId || ev._id}>
                  <td>{ev.serverTimestamp ? new Date(ev.serverTimestamp).toLocaleString() : '—'}</td>
                  <td><strong>{ev.employee?.name || ev.employeeIdCode || 'Employee'}</strong></td>
                  <td><code>{ev.eventType}</code></td>
                  <td>{ev.visibilityState}</td>
                  <td>{ev.awayDurationSeconds || 0}s</td>
                  <td>
                    <button type="button" className="btn btn-secondary" style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => setSelectedEvent(ev)}>
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ padding: '16px', overflowX: 'auto' }}>
        <h3 style={{ marginTop: 0 }}>Email Delivery Audit Log ({(data?.recentEmailLogs || []).length})</h3>
        <table className="table" style={{ width: '100%', fontSize: '13px' }}>
          <thead>
            <tr>
              <th>Delivery ID</th>
              <th>Recipient</th>
              <th>Template</th>
              <th>Status</th>
              <th>Attempts</th>
              <th>Provider / Error</th>
            </tr>
          </thead>
          <tbody>
            {(data?.recentEmailLogs || []).map((l) => (
              <tr key={l.deliveryId}>
                <td><code>{l.deliveryId}</code></td>
                <td>{l.recipientEmail}</td>
                <td>{l.templateName}</td>
                <td><strong>{l.status}</strong></td>
                <td>{l.attemptCount}/{l.maxAttempts}</td>
                <td>{l.errorMessage || l.providerResponse || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {selectedEvent && (
        <div className="modal-overlay" onClick={() => setSelectedEvent(null)}>
          <div className="modal-content" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Event Telemetry Detail</div>
              <button className="modal-close" onClick={() => setSelectedEvent(null)}>✕</button>
            </div>
            <div className="modal-body" style={{ fontSize: 13 }}>
              <div><strong>Event ID:</strong> <code>{selectedEvent.eventId}</code></div>
              <div><strong>Employee:</strong> {selectedEvent.employee?.name || selectedEvent.employeeIdCode}</div>
              <div><strong>Department:</strong> {selectedEvent.department}</div>
              <div><strong>Event Type:</strong> <code>{selectedEvent.eventType}</code></div>
              <div><strong>Visibility / Focus:</strong> {selectedEvent.visibilityState} / {selectedEvent.windowFocused ? 'Focused' : 'Blurred'}</div>
              <div><strong>Server Timestamp:</strong> {new Date(selectedEvent.serverTimestamp).toLocaleString()}</div>
              <div><strong>Session ID:</strong> <code>{selectedEvent.sessionId}</code></div>
              {selectedEvent.metadata && (
                <pre style={{ marginTop: 10, padding: 10, background: '#f8fafc', borderRadius: 6, fontSize: 11, overflowX: 'auto' }}>
                  {JSON.stringify(selectedEvent.metadata, null, 2)}
                </pre>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedEvent(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ActivityMonitoringDashboard;
