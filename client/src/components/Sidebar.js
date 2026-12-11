import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { logoutUser, getNotificationUnreadCount } from '../services/api';
import { disconnectSocket, getSocket } from '../services/socket';
import { getCurrentUser, isAdminUser, isManagerUser } from '../utils/authRole';
import { getSavedTheme, applyTheme } from '../utils/theme';
import {
  IconLayoutDashboard,
  IconClock,
  IconCalendar,
  IconClipboardList,
  IconFolder,
  IconUsers,
  IconBuilding,
  IconUmbrella,
  IconActivity,
  IconFileText,
  IconTrendingUp,
  IconSparkles,
  IconCpu,
  IconLock,
  IconGlobe,
  IconBell,
  IconSettings,
  IconLogOut,
  IconBarChart,
  IconSun,
  IconMoon
} from './AttendanceIcons';

const ITEM_ACCENTS = {
  dashboard:  { color: '#6366f1', bg: 'rgba(99, 102, 241, 0.13)', border: 'rgba(99, 102, 241, 0.25)', shadow: 'rgba(99, 102, 241, 0.35)' },
  timeline:   { color: '#0ea5e9', bg: 'rgba(14, 165, 233, 0.13)', border: 'rgba(14, 165, 233, 0.25)', shadow: 'rgba(14, 165, 233, 0.35)' },
  attendance: { color: '#10b981', bg: 'rgba(16, 185, 129, 0.13)', border: 'rgba(16, 185, 129, 0.25)', shadow: 'rgba(16, 185, 129, 0.35)' },
  tasks:      { color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.13)', border: 'rgba(245, 158, 11, 0.25)', shadow: 'rgba(245, 158, 11, 0.35)' },
  projects:   { color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.13)', border: 'rgba(139, 92, 246, 0.25)', shadow: 'rgba(139, 92, 246, 0.35)' },
  employees:  { color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.13)', border: 'rgba(59, 130, 246, 0.25)', shadow: 'rgba(59, 130, 246, 0.35)' },
  teams:      { color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.13)',  border: 'rgba(244, 63, 94, 0.25)',  shadow: 'rgba(244, 63, 94, 0.35)' },
  leave:      { color: '#14b8a6', bg: 'rgba(20, 184, 166, 0.13)', border: 'rgba(20, 184, 166, 0.25)', shadow: 'rgba(20, 184, 166, 0.35)' },
  activity:   { color: '#f97316', bg: 'rgba(249, 115, 22, 0.13)', border: 'rgba(249, 115, 22, 0.25)', shadow: 'rgba(249, 115, 22, 0.35)' },
  documents:  { color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.13)',  border: 'rgba(6, 182, 212, 0.25)',  shadow: 'rgba(6, 182, 212, 0.35)' },
  analytics:  { color: '#a855f7', bg: 'rgba(168, 85, 247, 0.13)', border: 'rgba(168, 85, 247, 0.25)', shadow: 'rgba(168, 85, 247, 0.35)' },
  ai:         { color: '#d946ef', bg: 'rgba(217, 70, 239, 0.13)', border: 'rgba(217, 70, 239, 0.25)', shadow: 'rgba(217, 70, 239, 0.35)' },
  security:   { color: '#4f46e5', bg: 'rgba(79, 70, 229, 0.13)',  border: 'rgba(79, 70, 229, 0.25)',  shadow: 'rgba(79, 70, 229, 0.35)' },
  policies:   { color: '#ec4899', bg: 'rgba(236, 72, 153, 0.13)', border: 'rgba(236, 72, 153, 0.25)', shadow: 'rgba(236, 72, 153, 0.35)' },
  notifs:     { color: '#ef4444', bg: 'rgba(239, 68, 68, 0.13)',  border: 'rgba(239, 68, 68, 0.25)',  shadow: 'rgba(239, 68, 68, 0.35)' },
  settings:   { color: '#64748b', bg: 'rgba(100, 116, 139, 0.13)', border: 'rgba(100, 116, 139, 0.25)', shadow: 'rgba(100, 116, 139, 0.3)' },
  logout:     { color: '#e11d48', bg: 'rgba(225, 29, 72, 0.13)',  border: 'rgba(225, 29, 72, 0.25)',  shadow: 'rgba(225, 29, 72, 0.35)' },
};

const Sidebar = ({ mobileOpen = false, onCloseMobile = () => {} }) => {
  const navigate  = useNavigate();
  const location  = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [theme, setTheme] = useState(() => getSavedTheme());
  const user = getCurrentUser();

  const isAdmin = isAdminUser(user);
  const isManager = isManagerUser(user);
  const roleKey = isAdmin ? 'admin' : isManager ? 'manager' : 'employee';

  useEffect(() => {
    const onThemeChange = (e) => {
      if (e?.detail === 'dark' || e?.detail === 'light') {
        setTheme(e.detail);
      }
    };
    window.addEventListener('swmi-theme-change', onThemeChange);
    return () => window.removeEventListener('swmi-theme-change', onThemeChange);
  }, []);

  const loadUnread = useCallback(async () => {
    try {
      const res = await getNotificationUnreadCount();
      if (typeof res.data?.unreadCount === 'number') {
        setUnreadCount(res.data.unreadCount);
      }
    } catch {
      // ignore if offline
    }
  }, []);

  useEffect(() => {
    loadUnread();
    const socket = getSocket();
    const handleNew = () => setUnreadCount(c => c + 1);
    const handleSync = () => loadUnread();
    if (socket) {
      socket.on('notification', handleNew);
    }
    window.addEventListener('swmi-notifications-updated', handleSync);
    return () => {
      if (socket) socket.off('notification', handleNew);
      window.removeEventListener('swmi-notifications-updated', handleSync);
    };
  }, [loadUnread]);

  let roleLabel = 'Employee';
  if (isAdmin) {
    roleLabel = 'System Admin';
  } else if (isManager) {
    roleLabel = user.department ? `${user.department} Manager` : 'Department Manager';
  } else if (user.role) {
    roleLabel = user.role;
  }

  let sections = [];
  if (isAdmin) {
    sections = [
      {
        title: 'WORKSPACE',
        items: [
          { path: '/dashboard', icon: <IconLayoutDashboard size={15} />, label: 'Dashboard', tone: 'dashboard' },
          { path: '/department-timeline', icon: <IconClock size={15} />, label: 'Workday Timeline', tone: 'timeline' },
          { path: '/attendance', icon: <IconCalendar size={15} />, label: 'Attendance', tone: 'attendance' },
          { path: '/tasks', icon: <IconClipboardList size={15} />, label: 'Tasks', tone: 'tasks' },
          { path: '/projects', icon: <IconFolder size={15} />, label: 'Projects', tone: 'projects' },
        ]
      },
      {
        title: 'WORKFORCE',
        items: [
          { path: '/employees', icon: <IconUsers size={15} />, label: 'Employees', tone: 'employees' },
          { path: '/teams', icon: <IconBuilding size={15} />, label: 'Teams & Depts', tone: 'teams' },
          { path: '/leave', icon: <IconUmbrella size={15} />, label: 'Leave & Permissions', tone: 'leave' },
          { path: '/admin/activity-monitoring', icon: <IconActivity size={15} />, label: 'Activity Monitoring', tone: 'activity' },
          { path: '/documents', icon: <IconFileText size={15} />, label: 'Work Documents', tone: 'documents' },
        ]
      },
      {
        title: 'INTELLIGENCE',
        items: [
          { path: '/analytics', icon: <IconTrendingUp size={15} />, label: 'Workforce Analytics', tone: 'analytics' },
          { path: '/ai-assistant', icon: <IconSparkles size={15} />, label: 'AI Assistant', tone: 'ai' },
          { path: '/workforce-agent', icon: <IconCpu size={15} />, label: 'Workforce Agent', tone: 'ai' },
        ]
      },
      {
        title: 'ADMINISTRATION',
        items: [
          { path: '/onboarding', icon: <IconLock size={15} />, label: 'User Onboarding', tone: 'security' },
          { path: '/website-activity', icon: <IconGlobe size={15} />, label: 'Website Policies', tone: 'policies' },
          { path: '/notifications', icon: <IconBell size={15} />, label: 'Notifications', badge: unreadCount > 0 ? String(unreadCount) : null, tone: 'notifs' },
          { path: '/profile', icon: <IconSettings size={15} />, label: 'Settings', tone: 'settings' },
          { path: '__logout__', icon: <IconLogOut size={15} />, label: 'Logout', isLogout: true, tone: 'logout' },
        ]
      }
    ];
  } else if (isManager) {
    sections = [
      {
        title: 'OVERVIEW',
        items: [
          { path: '/manager/dashboard', icon: <IconLayoutDashboard size={15} />, label: 'Dashboard', tone: 'dashboard' },
          { path: '/department-timeline', icon: <IconClock size={15} />, label: 'Work Timeline', tone: 'timeline' },
          { path: '/manager/notifications', icon: <IconBell size={15} />, label: 'Notifications', badge: unreadCount > 0 ? String(unreadCount) : null, tone: 'notifs' },
        ]
      },
      {
        title: 'TEAM & OPERATIONS',
        items: [
          { path: '/employees', icon: <IconUsers size={15} />, label: 'Employees', tone: 'employees' },
          { path: '/manager/attendance', icon: <IconCalendar size={15} />, label: 'Attendance', tone: 'attendance' },
          { path: '/tasks', icon: <IconClipboardList size={15} />, label: 'Tasks & Approvals', tone: 'tasks' },
          { path: '/leave', icon: <IconUmbrella size={15} />, label: 'Leave & Permissions', tone: 'leave' },
          { path: '/projects', icon: <IconFolder size={15} />, label: 'Projects', tone: 'projects' },
        ]
      },
      {
        title: 'MONITORING & INSIGHTS',
        items: [
          { path: '/manager/activity-monitoring', icon: <IconActivity size={15} />, label: 'Activity Monitoring', tone: 'activity' },
          { path: '/documents', icon: <IconFileText size={15} />, label: 'Documents', tone: 'documents' },
          { path: '/manager/intelligence', icon: <IconCpu size={15} />, label: 'Workforce Intelligence', tone: 'analytics' },
          { path: '/manager/reports', icon: <IconBarChart size={15} />, label: 'Reports', tone: 'ai' },
        ]
      },
      {
        title: 'ACCOUNT',
        items: [
          { path: '/profile', icon: <IconSettings size={15} />, label: 'Settings', tone: 'settings' },
          { path: '__logout__', icon: <IconLogOut size={15} />, label: 'Logout', isLogout: true, tone: 'logout' },
        ]
      }
    ];
  } else {
    sections = [
      {
        title: 'WORKSPACE',
        items: [
          { path: '/dashboard', icon: <IconLayoutDashboard size={15} />, label: 'Dashboard', tone: 'dashboard' },
          { path: '/workday-timeline', icon: <IconClock size={15} />, label: 'Workday Timeline', tone: 'timeline' },
          { path: '/attendance', icon: <IconCalendar size={15} />, label: 'My Attendance', tone: 'attendance' },
          { path: '/tasks', icon: <IconClipboardList size={15} />, label: 'My Tasks', tone: 'tasks' },
          { path: '/projects', icon: <IconFolder size={15} />, label: 'My Projects', tone: 'projects' },
        ]
      },
      {
        title: 'WORKFORCE',
        items: [
          { path: '/leave', icon: <IconUmbrella size={15} />, label: 'Leave & Permissions', tone: 'leave' },
          { path: '/my-activity', icon: <IconActivity size={15} />, label: 'My Activity', tone: 'activity' },
          { path: '/documents', icon: <IconFileText size={15} />, label: 'Work Documents', tone: 'documents' },
          { path: '/notifications', icon: <IconBell size={15} />, label: 'Notifications', badge: unreadCount > 0 ? String(unreadCount) : null, tone: 'notifs' },
        ]
      },
      {
        title: 'INTELLIGENCE & ACCOUNT',
        items: [
          { path: '/ai-assistant', icon: <IconSparkles size={15} />, label: 'AI Assistant', tone: 'ai' },
          { path: '/onboarding', icon: <IconLock size={15} />, label: 'Account Security', tone: 'security' },
          { path: '/profile', icon: <IconSettings size={15} />, label: 'Profile & Settings', tone: 'settings' },
          { path: '__logout__', icon: <IconLogOut size={15} />, label: 'Logout', isLogout: true, tone: 'logout' },
        ]
      }
    ];
  }

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch {
      // ignore
    }
    disconnectSocket();
    localStorage.removeItem('emp_token');
    localStorage.removeItem('emp_user');
    onCloseMobile();
    navigate('/login');
  };

  const handleNavigate = (item) => {
    if (item.isLogout) {
      handleLogout();
      return;
    }
    onCloseMobile();
    navigate(item.path);
  };

  const isActive = (path) => {
    if (path === '/department-timeline' && location.pathname.startsWith('/department-timeline')) return true;
    if (path === '/manager/dashboard' && (location.pathname === '/manager/dashboard' || location.pathname === '/manager')) return true;
    if (path === '/dashboard' && (location.pathname === '/' || location.pathname === '/dashboard')) return true;
    if (path === '/manager/attendance' && (location.pathname === '/manager/attendance' || location.pathname === '/attendance')) return true;
    return location.pathname === path;
  };

  const initials = (user.name || 'U')
    .split(' ')
    .map(w => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
        data-role={roleKey}
      >
        <div className="sidebar-logo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexDirection: collapsed ? 'column' : 'row', gap: collapsed ? 10 : 8 }}>
          <div style={{ minWidth: 0 }}>
            <div className="sidebar-logo-mark" style={{ justifyContent: collapsed ? 'center' : 'flex-start' }}>
              <div className="logo-icon">SW</div>
              <span className="logo-text">SWMI</span>
            </div>
            <div className="logo-sub">{isManager ? 'Manager Hub' : isAdmin ? 'Admin Suite' : 'Workforce Platform'}</div>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {(() => {
            let navIdx = 0;
            return sections.map((section) => (
              <React.Fragment key={section.title}>
                <div className="nav-section-label">{section.title}</div>
                {section.items.map((item) => {
                  const active = !item.isLogout && isActive(item.path);
                  const currentIdx = navIdx++;
                  const accent = ITEM_ACCENTS[item.tone] || ITEM_ACCENTS.dashboard;
                  return (
                    <button
                      key={item.path}
                      className={`nav-item ${active ? 'active' : ''}`}
                      style={{
                        '--nav-idx': currentIdx,
                        '--item-color': accent.color,
                        '--item-bg': accent.bg,
                        '--item-border': accent.border,
                        '--item-shadow': accent.shadow
                      }}
                      onClick={() => handleNavigate(item)}
                      type="button"
                      title={collapsed ? item.label : undefined}
                      aria-label={item.label}
                    >
                      <span className="nav-icon">{item.icon}</span>
                      <span className="nav-label" style={{ flex: 1 }}>{item.label}</span>
                      {item.badge && (
                        <span
                          className="nav-badge"
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 9999,
                            background: active ? 'rgba(99,102,241,0.55)' : '#ef4444',
                            color: '#ffffff'
                          }}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </React.Fragment>
            ));
          })()}
        </nav>

        <div className="sidebar-footer">
          {collapsed ? (
            <button
              type="button"
              className="sidebar-theme-compact"
              onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <IconSun size={16} color="#f59e0b" /> : <IconMoon size={16} color="#6366f1" />}
            </button>
          ) : (
            <div className="sidebar-theme-switch" role="group" aria-label="Color theme">
              <button
                type="button"
                className={`sidebar-theme-opt ${theme === 'light' ? 'active' : ''}`}
                onClick={() => applyTheme('light')}
              >
                <IconSun size={14} color={theme === 'light' ? '#ffffff' : '#f59e0b'} />
                <span>Light</span>
              </button>
              <button
                type="button"
                className={`sidebar-theme-opt ${theme === 'dark' ? 'active' : ''}`}
                onClick={() => applyTheme('dark')}
              >
                <IconMoon size={14} color={theme === 'dark' ? '#ffffff' : '#818cf8'} />
                <span>Dark</span>
              </button>
            </div>
          )}

          <div className="sidebar-user">
            <div className="user-avatar">{initials}</div>
            <div className="sidebar-user-meta" style={{ flex: 1, minWidth: 0 }}>
              <div className="user-name">{user.name || 'User'}</div>
              <div className="user-role">{roleLabel}</div>
            </div>
            <button
              className="logout-btn"
              onClick={handleLogout}
              title="Sign Out"
              type="button"
            >
              <IconLogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
