import React, { useState, useEffect, useCallback } from 'react';
import {
  changeMyPassword,
  activateOnboardingAccount,
  listOnboardingEmployees,
  inviteOnboardingEmployee,
  toggleOnboardingStatus
} from '../services/api';

const OnboardingPortal = () => {
  const user = JSON.parse(localStorage.getItem('emp_user') || '{}');
  const isAdmin = !!user.isAdmin || String(user.role || '').toLowerCase() === 'admin';
  const isAdminOrMgr = isAdmin || ['manager', 'department manager', 'system administrator'].includes(String(user.role || '').toLowerCase());

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [token, setToken] = useState('');
  const [actPassword, setActPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [employees, setEmployees] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [actFilter, setActFilter] = useState('');
  const [generatedInvite, setGeneratedInvite] = useState(null);

  const loadEmployees = useCallback(async () => {
    if (!isAdminOrMgr) return;
    try {
      const res = await listOnboardingEmployees({ page, limit: 20, search, activationStatus: actFilter });
      setEmployees(res.data.employees || []);
      setTotal(res.data.total || 0);
    } catch (e) {
      setErr(e.response?.data?.message || 'Unable to load onboarding directory.');
    }
  }, [isAdminOrMgr, page, search, actFilter]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const handleChangePwd = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      const res = await changeMyPassword({ currentPassword, newPassword });
      setMsg(res.data.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Password change failed.');
    }
  };

  const handleActivate = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      const res = await activateOnboardingAccount({ token, newPassword: actPassword });
      setMsg(res.data.message);
      setToken('');
      setActPassword('');
      await loadEmployees();
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Activation failed.');
    }
  };

  const handleInvite = async (empId) => {
    setErr('');
    try {
      const res = await inviteOnboardingEmployee({ employeeId: empId });
      setGeneratedInvite(res.data);
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Invite failed.');
    }
  };

  const handleToggleStatus = async (emp) => {
    const next = emp.status === 'disabled' ? 'active' : 'disabled';
    try {
      await toggleOnboardingStatus(emp._id, next);
      await loadEmployees();
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Status update failed.');
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 style={{ margin: 0 }}>Account Activation &amp; Credential Management</h1>
      </div>

      {err && <div className="card" style={{ padding: '12px', marginBottom: '12px', backgroundColor: '#fee2e2', color: '#991b1b' }}>{err}</div>}
      {msg && <div className="card" style={{ padding: '12px', marginBottom: '12px', backgroundColor: '#dcfce7', color: '#166534' }}>{msg}</div>}

      {generatedInvite && (
        <div className="card" style={{ padding: '14px', marginBottom: '14px', backgroundColor: '#fef9c3' }}>
          <strong>One-Time Activation Token Generated ({generatedInvite.email}):</strong>{' '}
          <code>{generatedInvite.activationToken}</code>
          <button type="button" className="btn btn-secondary" style={{ marginLeft: '10px', padding: '2px 8px' }} onClick={() => setGeneratedInvite(null)}>Dismiss</button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginBottom: '20px' }}>
        <div className="card" style={{ padding: '16px' }}>
          <h3 style={{ marginTop: 0 }}>Change My Password</h3>
          <form onSubmit={handleChangePwd}>
            <div className="form-group">
              <label className="form-label">Current Password</label>
              <input type="password" className="form-input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">New Password (&ge; 8 chars)</label>
              <input type="password" className="form-input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} />
            </div>
            <button type="submit" className="btn btn-primary">Update Password</button>
          </form>
        </div>

        <div className="card" style={{ padding: '16px' }}>
          <h3 style={{ marginTop: 0 }}>Activate Onboarding Token</h3>
          <form onSubmit={handleActivate}>
            <div className="form-group">
              <label className="form-label">Activation Token</label>
              <input type="text" className="form-input" value={token} onChange={(e) => setToken(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Set Password (&ge; 8 chars)</label>
              <input type="password" className="form-input" value={actPassword} onChange={(e) => setActPassword(e.target.value)} required minLength={8} />
            </div>
            <button type="submit" className="btn btn-primary">Activate Account</button>
          </form>
        </div>
      </div>

      {isAdminOrMgr && (
        <div className="card" style={{ padding: '16px', overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>Employee Accounts &amp; Activation Status ({total.toLocaleString()})</h3>
          <div style={{ display: 'flex', gap: '10px', marginBottom: '12px', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="form-control"
              placeholder="Search Employee ID, Name, or Email..."
              value={search}
              onChange={(e) => { setPage(1); setSearch(e.target.value); }}
              style={{ flex: 1, minWidth: '220px', padding: '8px' }}
            />
            <select
              className="form-control"
              value={actFilter}
              onChange={(e) => { setPage(1); setActFilter(e.target.value); }}
              style={{ padding: '8px' }}
            >
              <option value="">All Statuses</option>
              <option value="activated">Activated</option>
              <option value="pending_activation">Pending Activation</option>
              <option value="missing_email">Missing Valid Email</option>
            </select>
          </div>
          <table className="table" style={{ width: '100%', fontSize: '13px' }}>
            <thead>
              <tr>
                <th>Employee ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Department</th>
                <th>Account</th>
                <th>Activation</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((e) => (
                <tr key={e._id}>
                  <td><code>{e.employeeIdCode || e.externalId || String(e._id).slice(-6)}</code></td>
                  <td><strong>{e.name}</strong></td>
                  <td>{e.email}</td>
                  <td>{e.department}</td>
                  <td>{e.status}</td>
                  <td>{e.isEmailVerified ? 'Activated' : 'Pending'}</td>
                  <td style={{ display: 'flex', gap: '6px' }}>
                    <button type="button" className="btn btn-primary" style={{ fontSize: '12px', padding: '3px 8px' }} onClick={() => handleInvite(e._id)}>
                      Invite
                    </button>
                    {isAdmin && (
                      <button type="button" className="btn btn-secondary" style={{ fontSize: '12px', padding: '3px 8px' }} onClick={() => handleToggleStatus(e)}>
                        {e.status === 'disabled' ? 'Reactivate' : 'Disable'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
            <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
            <span style={{ alignSelf: 'center', fontSize: '13px' }}>Page {page}</span>
            <button type="button" className="btn btn-secondary" disabled={employees.length < 20} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default OnboardingPortal;
