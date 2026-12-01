import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import './styles/main.css';
import './styles/design-system.css';
import { startBrowserActivityTracker } from './services/activityTracker';

import Sidebar          from './components/Sidebar';
import Navbar           from './components/Navbar';
import Login            from './pages/Login';
import Dashboard        from './pages/Dashboard';
import ManagerDashboard from './pages/ManagerDashboard';
import AIAssistant      from './pages/AIAssistant';
import WorkforceAgent   from './pages/WorkforceAgent';
import DemoEmployees    from './pages/DemoEmployees';
import ActivityMonitoringDashboard from './pages/ActivityMonitoringDashboard';
import EmployeeSelfActivity from './pages/EmployeeSelfActivity';
import AddEmployee      from './pages/AddEmployee';
import EmployeeList     from './pages/EmployeeList';
import ActivityMonitor  from './pages/ActivityMonitor';
import TaskList         from './pages/TaskList';
import Teams            from './pages/Teams';
import Attendance       from './pages/Attendance';
import Leave            from './pages/Leave';
import Analytics        from './pages/Analytics';
import Profile          from './pages/Profile';
import WebsiteActivity  from './pages/WebsiteActivity';

const isAuth = () => !!localStorage.getItem('emp_token');

const getUser = () => {
  try {
    return JSON.parse(localStorage.getItem('emp_user') || '{}');
  } catch {
    return {};
  }
};

// Protected layout wrapper
const AppLayout = () => {
  const location = useLocation();
  useEffect(() => {
    if (!isAuth()) return undefined;
    return startBrowserActivityTracker();
  }, []);

  if (!isAuth()) return <Navigate to="/login" replace />;

  const user = getUser();
  const isManager = !user.isAdmin && (
    user.role === 'Manager' ||
    user.role === 'Department Manager' ||
    String(user.role).toLowerCase() === 'manager'
  );

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="main-area">
        <Navbar path={location.pathname} />
        <main className="page-content">
          <Routes>
            <Route
              path="/dashboard"
              element={isManager ? <Navigate to="/manager/dashboard" replace /> : <Dashboard />}
            />
            <Route path="/manager/dashboard" element={<ManagerDashboard />} />
            <Route path="/employees"        element={<EmployeeList />} />
            <Route path="/teams"            element={<Teams />} />
            <Route path="/tasks"            element={<TaskList />} />
            <Route path="/activity-monitor" element={<ActivityMonitor />} />
            <Route path="/website-activity" element={<WebsiteActivity />} />
            <Route path="/attendance"       element={<Attendance />} />
            <Route path="/leave"            element={<Leave />} />
            <Route path="/analytics"        element={<Analytics />} />
            <Route path="/ai-assistant"     element={<AIAssistant />} />
            <Route path="/workforce-agent"  element={<WorkforceAgent />} />
            <Route path="/admin/demo-employees" element={<DemoEmployees />} />
            <Route path="/admin/activity-monitoring" element={<ActivityMonitoringDashboard />} />
            <Route path="/manager/activity-monitoring" element={<ActivityMonitoringDashboard />} />
            <Route path="/my-activity"      element={<EmployeeSelfActivity />} />
            <Route path="/profile"          element={<Profile />} />
            <Route path="/add-employee"     element={<AddEmployee />} />
            <Route path="*"                 element={<Navigate to={isManager ? "/manager/dashboard" : "/dashboard"} replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
};

const App = () => (
  <BrowserRouter>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/*"     element={<AppLayout />} />
    </Routes>
  </BrowserRouter>
);

export default App;
