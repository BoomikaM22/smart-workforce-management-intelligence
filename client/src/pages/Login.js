import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { loginAdmin } from '../services/api';

const Login = () => {
  const navigate          = useNavigate();
  const [form, setForm]   = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) =>
    setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await loginAdmin(form);
      localStorage.setItem('emp_token', data.token);
      localStorage.setItem('emp_user',  JSON.stringify(data.user));
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Check credentials.');
    } finally {
      setLoading(false);
    }
  };

  // Quick Pre-fill for Administrator Email
  const quickFillAdmin = () => {
    setForm(prev => ({ ...prev, email: 'admin@company.com' }));
    setError('');
    const passField = document.getElementById('login-password-input');
    if (passField) passField.focus();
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

      <div className="login-card">
        {/* Logo */}
        <div className="login-logo">
          <div className="login-logo-icon">📡</div>
          <div className="login-title">EmpMonitor</div>
          <div className="login-sub">AI Workforce Intelligence Platform</div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Email Address or Employee ID</label>
            <input
              className="form-input"
              type="text"
              name="email"
              placeholder="admin@company.com or SWMI-ORIG-001"
              value={form.email}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              id="login-password-input"
              className="form-input"
              type="password"
              name="password"
              placeholder="••••••••"
              value={form.password}
              onChange={handleChange}
              required
            />
          </div>

          {error && (
            <div style={{
              background: 'var(--red-dim)', border: '1px solid rgba(248,113,113,0.2)',
              borderRadius: 6, padding: '9px 12px', fontSize: 12,
              color: 'var(--red)', marginBottom: 14,
            }}>
              ⚠ {error}
            </div>
          )}

          <button
            className="btn-primary"
            type="submit"
            disabled={loading}
            style={{ marginBottom: 10 }}
          >
            {loading ? 'Signing In...' : 'Sign In →'}
          </button>
        </form>

        {/* Administrator Email Auto-Fill Button */}
        <button
          className="btn-secondary"
          style={{ width: '100%' }}
          onClick={quickFillAdmin}
          type="button"
          disabled={loading}
        >
          🔑 Pre-fill Administrator Email
        </button>

        <div style={{ textAlign: 'center', marginTop: 20, fontSize: 10, color: 'var(--text-dim)', letterSpacing: 1 }}>
          EMPLOYEE MONITORING SYSTEM v2.0 · SECURED
        </div>
      </div>
    </div>
  );
};

export default Login;