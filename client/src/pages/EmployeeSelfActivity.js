import React, { useEffect, useState } from 'react';
import { getSelfActivity } from '../services/api';

const EmployeeSelfActivity = () => {
  const [data, setData] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    getSelfActivity()
      .then((res) => setData(res.data))
      .catch((err) => setErrorMsg(err.response?.data?.message || 'Unable to load your activity history.'));
  }, []);

  if (errorMsg) return <div className="page-container"><div className="card" style={{ padding: '16px', color: '#991b1b' }}>{errorMsg}</div></div>;
  if (!data) return <div className="page-container"><p>Loading your activity timeline...</p></div>;

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 style={{ margin: 0 }}>My Activity &amp; Session Transparency</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '14px' }}>
          {data.employee?.name} ({data.employee?.employeeIdCode || 'Staff'}) — {data.employee?.department}
        </p>
      </div>

      <div className="card" style={{ padding: '14px', marginBottom: '16px', backgroundColor: '#f8fafc' }}>
        <strong>Monitoring Transparency Policy:</strong> SWMI tracks browser tab visibility, window focus, and periodic heartbeats
        (every {data.transparencyPolicy?.heartbeatIntervalSeconds}s). Losing window focus alone does not mark you inactive.
        Data retention: {data.transparencyPolicy?.retentionDays} days.
      </div>

      <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
        <h3 style={{ marginTop: 0 }}>My Recent Sessions ({(data.sessions || []).length})</h3>
        {(data.sessions || []).map((s) => (
          <div key={s.sessionId} style={{ fontSize: '13px', padding: '6px 0', borderBottom: '1px solid #e2e8f0' }}>
            <code>{s.sessionId}</code> | Status: <strong>{s.status}</strong> | Tab Switches: {s.tabSwitchCount} | Away: {s.totalAwaySeconds}s
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: '16px' }}>
        <h3 style={{ marginTop: 0 }}>My Recent Events ({(data.events || []).length})</h3>
        {(data.events || []).map((ev) => (
          <div key={ev.eventId} style={{ fontSize: '12px', padding: '4px 0' }}>
            <code>{ev.eventType}</code> ({ev.visibilityState}) — {new Date(ev.serverTimestamp).toLocaleString()}
            {ev.awayDurationSeconds > 0 ? ` [Away: ${ev.awayDurationSeconds}s]` : ''}
          </div>
        ))}
      </div>
    </div>
  );
};

export default EmployeeSelfActivity;
