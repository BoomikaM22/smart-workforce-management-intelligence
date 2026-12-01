import React, { useEffect, useState, useCallback } from 'react';
import {
  getDemoEmployees,
  getDemoEmployeeActivity,
  resetDemoEmployeeCreds,
  exportDemoCredentialsOnce,
  exportDemoDirectoryCSV
} from '../services/api';

const DEPARTMENTS = ['All', 'Engineering', 'HR', 'Finance', 'Marketing', 'Sales', 'Operations'];

const DemoEmployees = () => {
  const [employees, setEmployees] = useState([]);
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('All');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [oneTimeCreds, setOneTimeCreds] = useState(null);
  const [singleResetCred, setSingleResetCred] = useState(null);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await getDemoEmployees({ search, department });
      setEmployees(res.data.employees || []);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to load demo employees.');
    } finally {
      setLoading(false);
    }
  }, [search, department]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const handleViewActivity = async (empId) => {
    try {
      const res = await getDemoEmployeeActivity(empId);
      setSelectedActivity(res.data);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Unable to load employee activity.');
    }
  };

  const handleResetCreds = async (empId) => {
    try {
      const res = await resetDemoEmployeeCreds(empId);
      setSingleResetCred(res.data);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Credential reset failed.');
    }
  };

  const handleOneTimeExport = async () => {
    try {
      const res = await exportDemoCredentialsOnce();
      setOneTimeCreds(res.data.credentials || []);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'One-time credential export failed.');
    }
  };

  const handleCsvDownload = async () => {
    try {
      const res = await exportDemoDirectoryCSV();
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'swmi-demo-employees-directory.csv';
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      setErrorMsg('CSV export failed.');
    }
  };

  return (
    <div className="page-container">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ margin: 0 }}>Demo Employee Directory ({employees.length})</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '14px' }}>
            SWMI-EMP-001 through SWMI-EMP-050 — Passwords are bcrypt-hashed and never exposed in directory listings.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={handleCsvDownload}>
            Export Directory CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={handleOneTimeExport}>
            One-Time Credential Distribution Export
          </button>
        </div>
      </div>

      {errorMsg && <div className="card" style={{ padding: '12px', marginBottom: '12px', backgroundColor: '#fee2e2', color: '#991b1b' }}>{errorMsg}</div>}

      {singleResetCred && (
        <div className="card" style={{ padding: '14px', marginBottom: '12px', backgroundColor: '#fef9c3' }}>
          <strong>One-Time Temporary Credential Generated ({singleResetCred.employeeIdCode}):</strong>{' '}
          <code>{singleResetCred.oneTimeTemporaryPassword}</code> (Email: {singleResetCred.email})
          <button type="button" className="btn btn-secondary" style={{ marginLeft: '12px', padding: '2px 8px' }} onClick={() => setSingleResetCred(null)}>
            Dismiss
          </button>
        </div>
      )}

      {oneTimeCreds && (
        <div className="card" style={{ padding: '14px', marginBottom: '14px', backgroundColor: '#eef2ff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>One-Time Credential Distribution ({oneTimeCreds.length} Accounts) — Save securely now; not stored in plaintext</strong>
            <button type="button" className="btn btn-secondary" onClick={() => setOneTimeCreds(null)}>Close</button>
          </div>
          <div style={{ maxHeight: '220px', overflowY: 'auto', marginTop: '8px', fontSize: '12px' }}>
            {oneTimeCreds.map((c) => (
              <div key={c.employeeIdCode}>
                <code>{c.employeeIdCode}</code> | {c.name} | {c.email} | Temp Password: <code>{c.oneTimeTemporaryPassword}</code>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card" style={{ padding: '14px', marginBottom: '14px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <input
          type="text"
          className="form-control"
          placeholder="Search by SWMI-EMP-ID or Name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: '220px', padding: '8px' }}
        />
        <select
          className="form-control"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          style={{ padding: '8px', minWidth: '180px' }}
        >
          {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      <div className="card" style={{ padding: '16px', overflowX: 'auto' }}>
        {loading ? (
          <p>Loading directory...</p>
        ) : (
          <table className="table" style={{ width: '100%', fontSize: '13px' }}>
            <thead>
              <tr>
                <th>Employee ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Department</th>
                <th>Designation</th>
                <th>Reporting Manager</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((e) => (
                <tr key={e._id}>
                  <td><code>{e.employeeIdCode}</code></td>
                  <td><strong>{e.name}</strong></td>
                  <td>{e.email}</td>
                  <td>{e.department}</td>
                  <td>{e.designation || 'Employee'}</td>
                  <td>{e.reportingManagerName || 'Department Lead'}</td>
                  <td>
                    <span className="badge" style={{ backgroundColor: e.status === 'active' ? '#dcfce7' : '#e2e8f0', color: '#1e293b', padding: '2px 8px', borderRadius: '10px' }}>
                      {e.status}
                    </span>
                  </td>
                  <td style={{ display: 'flex', gap: '6px' }}>
                    <button type="button" className="btn btn-secondary" style={{ fontSize: '12px', padding: '4px 8px' }} onClick={() => handleViewActivity(e._id)}>
                      Activity
                    </button>
                    <button type="button" className="btn btn-primary" style={{ fontSize: '12px', padding: '4px 8px' }} onClick={() => handleResetCreds(e._id)}>
                      Reset Password
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selectedActivity && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
          <div className="card" style={{ maxWidth: '680px', width: '100%', maxHeight: '80vh', overflowY: 'auto', padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>{selectedActivity.employee?.name} ({selectedActivity.employee?.employeeIdCode})</h3>
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedActivity(null)}>Close</button>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              {selectedActivity.employee?.department} — {selectedActivity.employee?.designation}
            </p>
            <h4>Recent Sessions ({selectedActivity.sessions?.length || 0})</h4>
            {(selectedActivity.sessions || []).map((s) => (
              <div key={s.sessionId} style={{ fontSize: '12px', padding: '6px 0', borderBottom: '1px solid #e2e8f0' }}>
                <code>{s.sessionId}</code> | Status: <strong>{s.status}</strong> | Away: {s.totalAwaySeconds}s | Tab Switches: {s.tabSwitchCount}
              </div>
            ))}
            <h4 style={{ marginTop: '12px' }}>Recent Events ({selectedActivity.events?.length || 0})</h4>
            {(selectedActivity.events || []).map((ev) => (
              <div key={ev.eventId} style={{ fontSize: '12px', padding: '4px 0' }}>
                <code>{ev.eventType}</code> ({ev.visibilityState}) at {new Date(ev.serverTimestamp).toLocaleString()}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default DemoEmployees;
