import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { changeMyPassword, setMonitoringConsent } from '../services/api';
import { getCurrentUser, isAdminUser, isManagerUser } from '../utils/authRole';

const Profile = () => {
  const [user, setUser] = useState(getCurrentUser);
  const isAdmin = isAdminUser(user);
  const isManager = isManagerUser(user);

  const name = user.name || 'SWMI User';
  const email = user.email || '—';
  const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const roleBadge = isAdmin
    ? 'SYSTEM ADMINISTRATOR'
    : isManager
      ? `${(user.department || 'DEPARTMENT').toUpperCase()} MANAGER`
      : String(user.role || 'EMPLOYEE').toUpperCase();

  // Password Change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  // Consent toggle
  const [consent, setConsent] = useState(!!user.monitoringConsent);
  const [savingConsent, setSavingConsent] = useState(false);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match.');
      return;
    }
    setSavingPwd(true);
    try {
      const res = await changeMyPassword({ currentPassword, newPassword });
      toast.success(res.data?.message || 'Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to update password.');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleToggleConsent = async () => {
    setSavingConsent(true);
    try {
      const res = await setMonitoringConsent({ consent: !consent });
      const next = !!res.data?.monitoringConsent;
      setConsent(next);
      const updatedUser = { ...user, monitoringConsent: next };
      localStorage.setItem('emp_user', JSON.stringify(updatedUser));
      setUser(updatedUser);
      toast.success(`Monitoring consent ${next ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update preference.');
    } finally {
      setSavingConsent(false);
    }
  };

  return (
    <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="ds-card" style={{ textAlign: 'center' }}>
        <div style={{
          width: 72, height: 72, borderRadius: 18, background: 'var(--blue-500)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 26, fontWeight: 800, color: '#fff', margin: '0 auto 14px',
          fontFamily: 'var(--font-display)',
          boxShadow: '0 8px 24px rgba(82,103,217,0.28)'
        }}>
          {initials}
        </div>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--text-primary)' }}>
          {name}
        </div>
        <div style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>{email}</div>
        <div style={{ marginTop: 10 }}>
          <span className="ds-badge" style={{ background: 'var(--blue-50)', color: 'var(--blue-600)', border: '1px solid var(--blue-200)', padding: '4px 12px' }}>
            {roleBadge}
          </span>
        </div>
      </div>

      <div className="ds-grid-2">
        <div className="ds-card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>⚙️ Account Information</h3>
          {[
            { label: 'Full Name', val: name, icon: '👤' },
            { label: 'Employee / Manager ID', val: user.employeeIdCode || user.externalId || '—', icon: '🪪' },
            { label: 'Email Address', val: email, icon: '📧' },
            { label: 'Department', val: user.department || 'General', icon: '🏢' },
            { label: 'Role', val: user.role || (isAdmin ? 'Administrator' : 'Employee'), icon: '🔐' },
            { label: 'Platform Version', val: 'SWMI v2.0 Enterprise', icon: '📡' }
          ].map(item => (
            <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontSize: 15, width: 22, textAlign: 'center' }}>{item.icon}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, textTransform: 'uppercase', fontWeight: 700 }}>
                  {item.label}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500 }}>{item.val}</div>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="ds-card">
            <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>🔑 Change Password</h3>
            <form onSubmit={handlePasswordChange} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="form-label">Current Password</label>
                <input type="password" className="form-input" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required />
              </div>
              <div>
                <label className="form-label">New Password (min 8 characters)</label>
                <input type="password" className="form-input" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={8} />
              </div>
              <div>
                <label className="form-label">Confirm New Password</label>
                <input type="password" className="form-input" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required minLength={8} />
              </div>
              <button type="submit" className="btn-primary" disabled={savingPwd}>
                {savingPwd ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </div>

          <div className="ds-card">
            <h3 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 700 }}>🛡️ Telemetry Consent Preference</h3>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-muted)' }}>
              Browser visibility and session heartbeat tracking status for your account.
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                Status: {consent ? 'Enabled' : 'Disabled'}
              </span>
              <button type="button" className="btn-secondary" onClick={handleToggleConsent} disabled={savingConsent}>
                {savingConsent ? 'Saving...' : (consent ? 'Disable' : 'Enable')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;
