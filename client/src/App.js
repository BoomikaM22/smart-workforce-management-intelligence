import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import './styles/main.css';
import './styles/design-system.css';
import { startBrowserActivityTracker } from './services/activityTracker';
import { getCurrentUser, isAdminUser, isManagerUser, getHomePath } from './utils/authRole';

import Sidebar                     from './components/Sidebar';
import Navbar                      from './components/Navbar';
import Login                       from './pages/Login';
import Dashboard                   from './pages/Dashboard';
import ManagerDashboard            from './pages/ManagerDashboard';
import ManagerAttendance           from './pages/ManagerAttendance';
import ManagerNotifications        from './pages/ManagerNotifications';
import ManagerIntelligence         from './pages/ManagerIntelligence';
import ManagerReports              from './pages/ManagerReports';
import AIAssistant                 from './pages/AIAssistant';
import WorkforceAgent              from './pages/WorkforceAgent';
import DemoEmployees               from './pages/DemoEmployees';
import ActivityMonitoringDashboard from './pages/ActivityMonitoringDashboard';
import EmployeeSelfActivity        from './pages/EmployeeSelfActivity';
import Projects                    from './pages/Projects';
import Documents                   from './pages/Documents';
import OnboardingPortal            from './pages/OnboardingPortal';
import WorkdayTimeline             from './pages/WorkdayTimeline';
import DepartmentTimeline          from './pages/DepartmentTimeline';
import AddEmployee                 from './pages/AddEmployee';
import EmployeeList                from './pages/EmployeeList';
import ActivityMonitor             from './pages/ActivityMonitor';
import TaskList                    from './pages/TaskList';
import Teams                       from './pages/Teams';
import Attendance                  from './pages/Attendance';
import Leave                       from './pages/Leave';
import Analytics                   from './pages/Analytics';
import Profile                     from './pages/Profile';
import WebsiteActivity             from './pages/WebsiteActivity';

const isAuth = () => !!localStorage.getItem('emp_token');

// Protected layout wrapper
const AppLayout = () => {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!isAuth()) return undefined;
    return startBrowserActivityTracker();
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  if (!isAuth()) return <Navigate to="/login" replace />;

  const user = getCurrentUser();
  const isAdmin = isAdminUser(user);
  const isManager = isManagerUser(user);
  const homePath = getHomePath(user);

  const RequireRole = ({ allowed, children }) => (allowed ? children : <Navigate to={homePath} replace />);

  return (
    <div className="app-shell">
      <Sidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />
      <div className="main-area">
        <Navbar path={location.pathname} onToggleMobileMenu={() => setMobileMenuOpen(o => !o)} />
        <main className="page-content">
          <div key={location.pathname} className="page-transition-enter">
            <Routes>
            <Route
              path="/dashboard"
              element={isManager ? <Navigate to="/manager/dashboard" replace /> : <Dashboard />}
            />
            <Route path="/employee/dashboard" element={<Dashboard />} />
            <Route path="/admin/dashboard"    element={<RequireRole allowed={isAdmin}><Dashboard /></RequireRole>} />

            {/* Dedicated Manager Workspace Routes */}
            <Route path="/manager"                   element={<Navigate to="/manager/dashboard" replace />} />
            <Route path="/manager/dashboard"         element={<RequireRole allowed={isManager || isAdmin}><ManagerDashboard /></RequireRole>} />
            <Route path="/manager/attendance"        element={<RequireRole allowed={isManager || isAdmin}><ManagerAttendance /></RequireRole>} />
            <Route path="/manager/notifications"     element={<RequireRole allowed={isManager || isAdmin}><ManagerNotifications /></RequireRole>} />
            <Route path="/manager/intelligence"      element={<RequireRole allowed={isManager || isAdmin}><ManagerIntelligence /></RequireRole>} />
            <Route path="/manager/reports"           element={<RequireRole allowed={isManager || isAdmin}><ManagerReports /></RequireRole>} />
            <Route path="/manager/activity-monitoring" element={<RequireRole allowed={isManager || isAdmin}><ActivityMonitoringDashboard /></RequireRole>} />

            <Route path="/notifications"             element={<ManagerNotifications />} />
            <Route path="/workday-timeline"          element={<WorkdayTimeline />} />
            <Route path="/department-timeline"       element={<RequireRole allowed={isManager || isAdmin}><DepartmentTimeline /></RequireRole>} />
            <Route path="/department-timeline/:employeeId" element={<RequireRole allowed={isManager || isAdmin}><DepartmentTimeline /></RequireRole>} />
            <Route path="/employees"                 element={<RequireRole allowed={isManager || isAdmin}><EmployeeList /></RequireRole>} />
            <Route path="/tasks"                     element={<TaskList />} />
            <Route path="/activity-monitor"          element={<RequireRole allowed={isManager || isAdmin}><ActivityMonitor /></RequireRole>} />
            <Route path="/attendance"                element={isManager ? <ManagerAttendance /> : <Attendance />} />
            <Route path="/leave"                     element={<Leave />} />
            <Route path="/analytics"                 element={<RequireRole allowed={isManager || isAdmin}><Analytics /></RequireRole>} />
            <Route path="/ai-assistant"              element={<AIAssistant />} />
            <Route path="/workforce-agent"           element={<RequireRole allowed={isManager || isAdmin}><WorkforceAgent /></RequireRole>} />
            <Route path="/my-activity"               element={<EmployeeSelfActivity />} />
            <Route path="/projects"                  element={<Projects />} />
            <Route path="/documents"                 element={<Documents />} />
            <Route path="/documents/upload"          element={<Documents />} />
            <Route path="/documents/shared"          element={<Documents />} />
            <Route path="/documents/access-requests" element={<Documents />} />
            <Route path="/documents/my-files"        element={<Documents />} />
            <Route path="/onboarding"                element={<OnboardingPortal />} />
            <Route path="/activate"                  element={<OnboardingPortal />} />
            <Route path="/profile"                   element={<Profile />} />

            {/* Strictly Admin-Only Routes */}
            <Route path="/teams"                     element={<RequireRole allowed={isAdmin}><Teams /></RequireRole>} />
            <Route path="/website-activity"          element={<RequireRole allowed={isAdmin}><WebsiteActivity /></RequireRole>} />
            <Route path="/add-employee"              element={<RequireRole allowed={isAdmin}><AddEmployee /></RequireRole>} />
            <Route path="/admin/demo-employees"      element={<RequireRole allowed={isAdmin}><DemoEmployees /></RequireRole>} />
            <Route path="/admin/activity-monitoring" element={<RequireRole allowed={isAdmin}><ActivityMonitoringDashboard /></RequireRole>} />
            <Route path="/admin/credentials"         element={<RequireRole allowed={isAdmin}><OnboardingPortal /></RequireRole>} />

            <Route path="*"                          element={<Navigate to={homePath} replace />} />
          </Routes>
          </div>
        </main>
      </div>
    </div>
  );
};

const App = () => (
  <BrowserRouter>
    <Routes>
      <Route path="/login"         element={<Login defaultPortal="all" />} />
      <Route path="/manager/login" element={<Login defaultPortal="manager" />} />
      <Route path="/*"             element={<AppLayout />} />
    </Routes>
  </BrowserRouter>
);

export default App;
