import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

const navItems = [
  { path: '/dashboard',        icon: '📊', label: 'Overview' },
  { path: '/employees',        icon: '👥', label: 'Employees', badge: '20.5k' },
  { path: '/teams',            icon: '🏢', label: 'Teams & Departments' },
  { path: '/tasks',            icon: '📋', label: 'Tasks & Projects', badge: '717k' },
  { path: '/activity-monitor', icon: '⚡', label: 'Work Activity', badge: 'Live' },
  { path: '/website-activity', icon: '🌐', label: 'Website Activity', badge: 'Live' },
  { path: '/attendance',       icon: '🕒', label: 'Attendance' },
  { path: '/leave',            icon: '🏖️', label: 'Leave Management' },
  { path: '/analytics',        icon: '📈', label: 'Analytics & Reports' },
  { path: '/profile',          icon: '⚙️', label: 'Settings' },
];

const Sidebar = () => {
  const navigate  = useNavigate();
  const location  = useLocation();
  const user      = JSON.parse(localStorage.getItem('emp_user') || '{}');

  const handleLogout = () => {
    localStorage.removeItem('emp_token');
    localStorage.removeItem('emp_user');
    navigate('/login');
  };

  const isActive = (path) => {
    if (path === '/dashboard' && (location.pathname === '/' || location.pathname === '/dashboard')) {
      return true;
    }
    return location.pathname === path;
  };

  return (
    <aside className="sidebar">
      {/* Brand Header */}
      <div className="sidebar-logo">
        <div className="sidebar-logo-mark">
          <div className="logo-icon">📡</div>
          <span className="logo-text">EmpMonitor</span>
        </div>
        <div className="logo-sub">Enterprise v2.0</div>
      </div>

      {/* Main Navigation (9 Required Items) */}
      <nav className="sidebar-nav">
        <div className="nav-section-label">Enterprise Workspace</div>
        {navItems.map((item) => {
          const active = isActive(item.path);
          return (
            <button
              key={item.path}
              className={`nav-item ${active ? 'active' : ''}`}
              onClick={() => navigate(item.path)}
              type="button"
            >
              <span className="nav-icon">{item.icon}</span>
              <span style={{ flex: 1 }}>{item.label}</span>
              {item.badge && (
                <span style={{
                  fontSize: 10,
                  fontWeight: 600,
                  padding: '1px 6px',
                  borderRadius: 4,
                  background: active ? 'rgba(56,189,248,0.2)' : 'rgba(255,255,255,0.08)',
                  color: active ? '#38bdf8' : '#94a3b8'
                }}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Admin User Footer with Logout */}
      <div className="sidebar-footer">
        <div className="sidebar-user">
          <div className="user-avatar">
            {user.name ? user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : 'AD'}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="user-name" title={user.name || 'Admin User'}>
              {user.name || 'Admin User'}
            </div>
            <div className="user-role">
              {user.isAdmin ? 'System Admin' : 'Manager'}
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="logout-btn"
            title="Sign Out"
            type="button"
          >
            ⏏
          </button>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
