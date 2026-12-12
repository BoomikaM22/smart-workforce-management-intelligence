import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { loginAdmin, forgotPasswordRequest, resetPasswordRequest } from '../services/api';
import { disconnectSocket } from '../services/socket';
import { getCurrentUser, isAdminUser, isManagerUser, getHomePath } from '../utils/authRole';

const Login = ({ defaultPortal = 'all' }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const isManagerPortal = defaultPortal === 'manager' || location.pathname === '/manager/login';

  const [portalMode, setPortalMode] = useState(isManagerPortal ? 'manager' : 'standard'); // 'standard' | 'manager'
  const [view, setView] = useState('login'); // 'login' | 'forgot' | 'reset'
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // Forgot & Reset Password state
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  useEffect(() => {
    setPortalMode(isManagerPortal ? 'manager' : 'standard');
  }, [isManagerPortal]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tokenParam = params.get('resetToken');
    if (tokenParam) {
      setResetTokenInput(tokenParam);
      setView('reset');
    }
  }, [location.search]);

  const existingToken = localStorage.getItem('emp_token');
  const existingUser = existingToken ? getCurrentUser() : null;

  const handleSignOutCurrent = () => {
    disconnectSocket();
    localStorage.removeItem('emp_token');
    localStorage.removeItem('emp_user');
    setInfoMsg('Signed out. You can now sign in with another account.');
    setError('');
  };

  const handleChange = (e) => {
    setError('');
    setForm(f => ({ ...f, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    const identifier = form.email.trim();
    if (!identifier) {
      setError(portalMode === 'manager' ? 'Manager ID or email address is required.' : 'Email address or Employee ID is required.');
      return;
    }
    if (!form.password) {
      setError('Password is required.');
      return;
    }

    setLoading(true);
    try {
      const { data } = await loginAdmin({ identifier, email: identifier, password: form.password });
      const u = data.user || {};

      if (portalMode === 'manager' && !isManagerUser(u) && !isAdminUser(u)) {
        setError('Access denied: This portal is reserved for Department Managers and Administrators. Please sign in via the Employee portal.');
        setLoading(false);
        return;
      }

      disconnectSocket();
      localStorage.setItem('emp_token', data.token);
      localStorage.setItem('emp_user', JSON.stringify(u));

      if (isAdminUser(u)) {
        navigate('/admin/dashboard', { replace: true });
      } else if (isManagerUser(u)) {
        navigate('/manager/dashboard', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (err) {
      if (!err.response) {
        setError('Unable to reach the backend API server. Verify the backend service is running and REACT_APP_API_URL is configured.');
      } else {
        setError(err.response?.data?.message || 'Invalid credentials. Please check your ID/email and password.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (!resetIdentifier.trim()) {
      setError('Please enter your registered Email or Employee / Manager ID.');
      return;
    }
    setLoading(true);
    try {
      const res = await forgotPasswordRequest({ identifier: resetIdentifier.trim() });
      const d = res.data || {};
      setInfoMsg(d.message || 'If an eligible account matches, password reset instructions have been sent via email.');
      setView('reset');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to process password reset request.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    if (!resetTokenInput.trim()) {
      setError('Reset token is required.');
      return;
    }
    if (!newPassword || newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await resetPasswordRequest({
        token: resetTokenInput.trim(),
        newPassword
      });
      setInfoMsg(res.data?.message || 'Password updated successfully. Please sign in with your new password.');
      setView('login');
      setForm(f => ({ ...f, password: '' }));
      setResetTokenInput('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid or expired reset token.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="login-bg-glow" />

      {/* Grid pattern overlay */}
      <div style={{
        position: 'absolute', inset: 0, opacity: 0.03,
        backgroundImage: 'linear-gradient(var(--border-bright) 1px, transparent 1px), linear-gradient(90deg, var(--border-bright) 1px, transparent 1px)',
        backgroundSize: '40px 40px',
        pointerEvents: 'none',
      }} />

      <div className="login-card" style={{ maxWidth: 440 }}>
        {/* Logo */}
        <div className="login-logo">
          <div className="login-logo-icon">{portalMode === 'manager' ? '🛡️' : '📡'}</div>
          <div className="login-title">
            {portalMode === 'manager' ? 'SWMI Manager Portal' : 'SWMI Workforce Platform'}
          </div>
          <div className="login-sub">
            {portalMode === 'manager'
              ? 'Department Operations · Approvals · Workforce Intelligence'
              : 'Smart Workforce Management & Intelligence'}
          </div>
        </div>

        {/* Active Session Banner (when switching accounts) */}
        {existingToken && existingUser?.email && view === 'login' && (
          <div style={{
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: 8,
            padding: '10px 12px',
            marginBottom: 16,
            fontSize: 12,
            color: '#1e3a8a',
            display: 'flex',
            flexDirection: 'column',
            gap: 8
          }}>
            <div>
              Currently signed in as <strong>{existingUser.name || existingUser.email}</strong> ({existingUser.role || 'User'}). Sign in below to switch accounts.
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => navigate(getHomePath(existingUser))}
                style={{ padding: '4px 10px', fontSize: 11.5 }}
              >
                Return to Dashboard →
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleSignOutCurrent}
                style={{ padding: '4px 10px', fontSize: 11.5, color: '#dc2626', borderColor: '#fecaca' }}
              >
                Sign Out
              </button>
            </div>
          </div>
        )}

        {/* Portal Switcher */}
        {view === 'login' && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 6,
            padding: 4,
            background: 'var(--bg-elevated)',
            borderRadius: 8,
            border: '1px solid var(--border)',
            marginBottom: 18
          }}>
            <button
              type="button"
              onClick={() => { setPortalMode('standard'); setError(''); }}
              style={{
                padding: '7px 10px',
                borderRadius: 6,
                border: 'none',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                background: portalMode === 'standard' ? '#ffffff' : 'transparent',
                color: portalMode === 'standard' ? 'var(--blue-600)' : 'var(--text-muted)',
                boxShadow: portalMode === 'standard' ? 'var(--shadow-xs)' : 'none'
              }}
            >
              Staff / Admin Login
            </button>
            <button
              type="button"
              onClick={() => { setPortalMode('manager'); setError(''); }}
              style={{
                padding: '7px 10px',
                borderRadius: 6,
                border: 'none',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                background: portalMode === 'manager' ? '#ffffff' : 'transparent',
                color: portalMode === 'manager' ? 'var(--blue-600)' : 'var(--text-muted)',
                boxShadow: portalMode === 'manager' ? 'var(--shadow-xs)' : 'none'
              }}
            >
              Department Manager
            </button>
          </div>
        )}

        {infoMsg && (
          <div style={{
            background: 'var(--green-bg)', border: '1px solid var(--green-border)',
            borderRadius: 6, padding: '9px 12px', fontSize: 12,
            color: 'var(--green)', marginBottom: 14, lineHeight: 1.5
          }}>
            ✓ {infoMsg}
          </div>
        )}

        {error && (
          <div style={{
            background: 'var(--red-bg)', border: '1px solid var(--red-border)',
            borderRadius: 6, padding: '9px 12px', fontSize: 12,
            color: 'var(--red)', marginBottom: 14, lineHeight: 1.5
          }}>
            ⚠ {error}
          </div>
        )}

        {/* ── VIEW 1: LOGIN ── */}
        {view === 'login' && (
          <form onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="login-identifier">
                {portalMode === 'manager' ? 'Manager ID or Registered Email' : 'Email Address or Employee ID'}
              </label>
              <input
                id="login-identifier"
                className="form-input"
                type="text"
                name="email"
                autoComplete="username"
                placeholder={portalMode === 'manager' ? 'e.g. eng.mgr@company.com or SWMI-ORIG-007' : 'e.g. sarah@company.com or SWMI-ORIG-002'}
                value={form.email}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label className="form-label" htmlFor="login-password-input" style={{ margin: 0 }}>Password</label>
                <button
                  type="button"
                  onClick={() => { setView('forgot'); setError(''); setInfoMsg(''); }}
                  style={{
                    background: 'none', border: 'none', color: 'var(--blue-600)',
                    fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: 0
                  }}
                >
                  Forgot password?
                </button>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  id="login-password-input"
                  className="form-input"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={form.password}
                  onChange={handleChange}
                  style={{ paddingRight: 64 }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(s => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                    background: 'transparent', border: 'none', color: 'var(--text-muted)',
                    fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: '4px 6px'
                  }}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button
              className="btn-primary"
              type="submit"
              disabled={loading}
              style={{ marginBottom: 12, width: '100%' }}
            >
              {loading
                ? 'Authenticating...'
                : portalMode === 'manager'
                  ? 'Sign In to Manager Workspace →'
                  : 'Sign In →'}
            </button>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              <span>
                {portalMode === 'manager' ? (
                  <Link to="/login" style={{ color: 'var(--blue-600)', textDecoration: 'none', fontWeight: 600 }}>
                    Standard Login
                  </Link>
                ) : (
                  <Link to="/manager/login" style={{ color: 'var(--blue-600)', textDecoration: 'none', fontWeight: 600 }}>
                    Dedicated Manager Login →
                  </Link>
                )}
              </span>
              <button
                type="button"
                onClick={() => { setView('reset'); setError(''); }}
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', fontSize: 11.5, cursor: 'pointer', padding: 0 }}
              >
                Have a reset token?
              </button>
            </div>
          </form>
        )}

        {/* ── VIEW 2: FORGOT PASSWORD ── */}
        {view === 'forgot' && (
          <form onSubmit={handleForgotSubmit} noValidate>
            <div style={{ marginBottom: 14, fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Enter your registered Manager/Employee ID or email address to initiate a secure password reset.
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="forgot-id">Manager / Employee ID or Email</label>
              <input
                id="forgot-id"
                className="form-input"
                type="text"
                placeholder="e.g. eng.mgr@company.com or SWMI-ORIG-007"
                value={resetIdentifier}
                onChange={(e) => { setError(''); setResetIdentifier(e.target.value); }}
                required
              />
            </div>
            <button className="btn-primary" type="submit" disabled={loading} style={{ width: '100%', marginBottom: 10 }}>
              {loading ? 'Processing...' : 'Request Password Reset'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ width: '100%' }}
              onClick={() => { setView('login'); setError(''); }}
            >
              ← Back to Sign In
            </button>
          </form>
        )}

        {/* ── VIEW 3: RESET PASSWORD ── */}
        {view === 'reset' && (
          <form onSubmit={handleResetSubmit} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="reset-token">One-Time Reset Token</label>
              <input
                id="reset-token"
                className="form-input"
                type="text"
                placeholder="Paste reset token"
                value={resetTokenInput}
                onChange={(e) => { setError(''); setResetTokenInput(e.target.value); }}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="reset-new-pw">New Password (min 8 chars)</label>
              <div style={{ position: 'relative' }}>
                <input
                  id="reset-new-pw"
                  className="form-input"
                  type={showNewPassword ? 'text' : 'password'}
                  placeholder="Enter new password"
                  value={newPassword}
                  onChange={(e) => { setError(''); setNewPassword(e.target.value); }}
                  style={{ paddingRight: 64 }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(s => !s)}
                  style={{
                    position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                    background: 'transparent', border: 'none', color: 'var(--text-muted)',
                    fontSize: 11.5, fontWeight: 600, cursor: 'pointer'
                  }}
                >
                  {showNewPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="reset-confirm-pw">Confirm New Password</label>
              <input
                id="reset-confirm-pw"
                className="form-input"
                type={showNewPassword ? 'text' : 'password'}
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => { setError(''); setConfirmPassword(e.target.value); }}
                required
              />
            </div>
            <button className="btn-primary" type="submit" disabled={loading} style={{ width: '100%', marginBottom: 10 }}>
              {loading ? 'Updating Password...' : 'Reset Password & Sign In'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ width: '100%' }}
              onClick={() => { setView('login'); setError(''); }}
            >
              ← Back to Sign In
            </button>
          </form>
        )}

        <div style={{ textAlign: 'center', marginTop: 20, fontSize: 10, color: 'var(--text-dim)', letterSpacing: 1 }}>
          SWMI WORKFORCE PLATFORM v2.0 · RBAC &amp; JWT SECURED
        </div>
      </div>
    </div>
  );
};

export default Login;
