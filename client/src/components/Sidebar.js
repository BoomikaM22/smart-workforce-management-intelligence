import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { logoutUser } from '../services/api';
import { disconnectSocket } from '../services/socket';

const adminNavItems = [
  { path: '/dashboard',        icon: '📊', label: 'Overview' },
  { path: '/employees',        icon: '👥', label: 'Employees', badge: '20.5k' },
  { path: '/teams',            icon: '🏢', label: 'Teams & Departments' },
  { path: '/tasks',            icon: '📋', label: 'Tasks & Projects', badge: '717k' },
  { path: '/activity-monitor', icon: '⚡', label: 'Work Activity', badge: 'Live' },
  { path: '/website-activity', icon: '🌐', label: 'Website Activity', badge: 'Live' },
  { path: '/attendance',       icon: '🕒', label: 'Attendance' },
  { path: '/leave',            icon: '🏖️', label: 'Leave Management' },
  { path: '/analytics',        icon: '📈', label: 'Analytics & Reports' },
  { path: '/ai-assistant',     icon: '🤖', label: 'AI Assistant', badge: 'New' },
  { path: '/workforce-agent',  icon: '🧠', label: 'Workforce Agent', badge: 'AI' },
  { path: '/admin/demo-employees', icon: '🪪', label: 'Demo Employees', badge: '50' },
  { path: '/admin/activity-monitoring', icon: '📡', label: 'Activity Alerts', badge: 'Live' },
  { path: '/profile',          icon: '⚙️', label: 'Settings' },
];

const Sidebar = () => {
  const navigate  = useNavigate();
  const location  = useLocation();
  const user      = JSON.parse(localStorage.getItem('emp_user') || '{}');

  const isAdmin = !!user.isAdmin || String(user.role).toLowerCase() === 'admin';
  const isManager = !isAdmin && (
    user.role === 'Manager' ||
    user.role === 'Department Manager' ||
    String(user.role).toLowerCase() === 'manager'
  );

  let roleLabel = 'Team Member';
  if (isAdmin) {
    roleLabel = 'System Admin';
  } else if (isManager) {
    roleLabel = user.department ? `${user.department} Manager` : 'Department Manager';
  } else if (user.role) {
    roleLabel = user.role;
  }

  let navItems = adminNavItems;
  if (isManager) {
    navItems = [
      { path: '/manager/dashboard', icon: '🎯', label: 'Manager Workspace', badge: user.department || 'Lead' },
      { path: '/employees',         icon: '👥', label: 'Department Team' },
      { path: '/attendance',        icon: '🕒', label: 'Team Attendance' },
      { path: '/leave',             icon: '🏖️', label: 'Leave Approvals' },
      { path: '/tasks',             icon: '📋', label: 'Department Tasks' },
      { path: '/activity-monitor',  icon: '⚡', label: 'Team Activity' },
      { path: '/ai-assistant',      icon: '🤖', label: 'AI Assistant' },
      { path: '/workforce-agent',   icon: '🧠', label: 'Workforce Agent', badge: 'AI' },
      { path: '/manager/activity-monitoring', icon: '📡', label: 'Dept Activity Alerts', badge: 'Live' },
      { path: '/profile',           icon: '⚙️', label: 'Settings' },
    ];
  } else if (!isAdmin) {
    navItems = [
      { path: '/dashboard',         icon: '📊', label: 'My Overview' },
      { path: '/attendance',        icon: '🕒', label: 'My Attendance' },
      { path: '/leave',             icon: '🏖️', label: 'My Leaves' },
      { path: '/tasks',             icon: '📋', label: 'My Tasks' },
      { path: '/my-activity',       icon: '📡', label: 'My Activity' },
      { path: '/ai-assistant',      icon: '🤖', label: 'AI Assistant' },
      { path: '/workforce-agent',   icon: '🧠', label: 'Workforce Agent', badge: 'AI' },
      { path: '/manager/activity-monitoring', icon: '📡', label: 'Dept Activity Alerts', badge: 'Live' },
      { path: '/profile',           icon: '⚙️', label: 'Settings' },
    ];
  }

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch (e) {
      // ignore
    }
    disconnectSocket();
    localStorage.removeItem('emp_token');
    localStorage.removeItem('emp_user');
    navigate('/login');
  };

  const isActive = (path) => {
    if (path === '/manager/dashboard' && (location.pathname === '/manager/dashboard' || location.pathname === '/manager')) {
      return true;
    }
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

      {/* Main Navigation */}
      <nav className="sidebar-nav">
        <div className="nav-section-label">
          {isManager ? `${user.department || 'Department'} Hub` : isAdmin ? 'Enterprise Workspace' : 'Personal Workspace'}
        </div>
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

      {/* User Footer with Accurate Role Label and Logout */}
      <div className="sidebar-footer">
        <div className="sidebar-user">
          <div className="user-avatar">
            {user.name ? user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : 'EM'}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="user-name" title={user.name || 'User Profile'}>
              {user.name || 'User Profile'}
            </div>
            <div className="user-role" title={roleLabel}>
              {roleLabel}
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
