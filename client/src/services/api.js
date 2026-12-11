import axios from 'axios';

const API = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:5001/api',
  timeout: 15000,
  withCredentials: true,
});

// Attach JWT access token to every request
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('emp_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle 401 globally with seamless Dual-Token Refresh Rotation (Phase 3 Security)
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

API.interceptors.response.use(
  (res) => res,
  async (err) => {
    const originalRequest = err.config;

    if (err.response?.status === 401 && !originalRequest._retry) {
      const isAuthRoute =
        originalRequest.url?.includes('/auth/login') ||
        originalRequest.url?.includes('/auth/refresh') ||
        originalRequest.url?.includes('/employees/login');

      if (isAuthRoute) {
        return Promise.reject(err);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return API(originalRequest);
          })
          .catch((e) => Promise.reject(e));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshUrl = (process.env.REACT_APP_API_URL || 'http://localhost:5001/api') + '/auth/refresh';
        const refreshRes = await axios.post(
          refreshUrl,
          {},
          { withCredentials: true, headers: { 'X-Requested-With': 'XMLHttpRequest' } }
        );

        const newToken = refreshRes.data?.token;
        if (newToken) {
          localStorage.setItem('emp_token', newToken);
          if (refreshRes.data.user) {
            localStorage.setItem('emp_user', JSON.stringify(refreshRes.data.user));
          }
          API.defaults.headers.common.Authorization = `Bearer ${newToken}`;
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          processQueue(null, newToken);
          return API(originalRequest);
        }
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        if (window.location.pathname !== '/login') {
          localStorage.removeItem('emp_token');
          localStorage.removeItem('emp_user');
          window.location.href = '/login';
        }
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(err);
  }
);

// ── Auth & Account Security ───────────────────────────────
export const loginAdmin            = (data) => API.post('/auth/login', data);
export const registerAdmin         = (data) => API.post('/auth/register', data);
export const changePassword        = (data) => API.post('/auth/change-password', data);
export const forgotPasswordRequest = (data) => API.post('/auth/forgot-password', data);
export const resetPasswordRequest  = (data) => API.post('/auth/reset-password', data);
export const setMonitoringConsent  = (data) => API.post('/auth/consent', data);

// ── Employees ────────────────────────────────────────────
export const getEmployees     = (params) => API.get('/employees', { params });
export const getEmployee      = (id, params) => API.get(`/employees/${id}`, { params });
export const addEmployee      = (data) => API.post('/employees', data);
export const updateEmployee   = (id, data) => API.put(`/employees/${id}`, data);
export const deleteEmployee   = (id)   => API.delete(`/employees/${id}`);
export const getProductivity  = (id)   => API.get(`/employees/${id}/productivity`);
export const getMyEmployeeDashboard = () => API.get('/employees/me/dashboard');
export const getProductivityMethodology = () => API.get('/employees/productivity/methodology');

// ── Tasks & Projects ──────────────────────────────────────
export const getTasks         = (empId) => API.get('/tasks', { params: { empId } });
export const getAllTasks      = (params) => API.get('/tasks', { params });
export const getTask          = (id)   => API.get(`/tasks/${id}`);
export const createTask       = (data)  => API.post('/tasks', data);
export const updateTask       = (id, data) => API.put(`/tasks/${id}`, data);
export const deleteTask       = (id)    => API.delete(`/tasks/${id}`);
export const completeTask     = (id)    => API.patch(`/tasks/${id}/complete`);

// ── Teams ────────────────────────────────────────────────
export const getTeams         = (params) => API.get('/teams', { params });
export const getTeamDetails   = (id)   => API.get(`/teams/${id}`);

// ── Leaves & Leave Balance Ledger (Phase 5) ─────────────
export const getLeavePolicies          = () => API.get('/leaves/policies');
export const upsertLeavePolicy         = (data) => API.post('/leaves/policies', data);
export const toggleLeavePolicyStatus   = (id, active) => API.patch(`/leaves/policies/${id}/status`, { active });
export const getHolidays               = (params) => API.get('/leaves/holidays', { params });
export const addHoliday                = (data) => API.post('/leaves/holidays', data);
export const getLeaveBalances          = (params) => API.get('/leaves/balances', { params });
export const getLeaveTransactions  = (params) => API.get('/leaves/transactions', { params });
export const processLeaveAccruals  = (data) => API.post('/leaves/accrue', data);
export const adjustLeaveBalance    = (data) => API.post('/leaves/adjust-balance', data);
export const applyLeave            = (data) => API.post('/leaves/apply', data);
export const getMyLeaves           = (params) => API.get('/leaves/my', { params });
export const getLeaves             = (params) => API.get('/leaves', { params });
export const approveLeave          = (id, data) => API.patch(`/leaves/${id}/approve`, data);
export const rejectLeave           = (id, data) => API.patch(`/leaves/${id}/reject`, data);
export const requestInfoLeave      = (id, data) => API.patch(`/leaves/${id}/request-info`, data);
export const cancelLeave           = (id, data) => API.post(`/leaves/${id}/cancel`, data);
export const getTeamLeaveCalendar  = (params) => API.get('/leaves/team-calendar', { params });
export const deleteLeave           = (id) => API.delete(`/leaves/${id}`);
export const submitPermissionRequest = (data) => API.post('/leaves/permissions', data);
export const getPermissionRequests   = (params) => API.get('/leaves/permissions', { params });
export const reviewPermissionRequest = (id, data) => API.patch(`/leaves/permissions/${id}/review`, data);

// ── Work Declarations & Telemetry ────────────────────────
export const getActivities    = (params) => API.get('/activities', { params });
export const logActivity      = (data)   => API.post('/activities', data);
export const getDashboardStats = (params) => API.get('/activities/stats', { params });

// ── Website Activity & Tab Switching Monitoring (NEW) ─────
export const getWebsiteActivities      = (params) => API.get('/website-activity', { params });
export const getEmployeeWebsiteActivity = (id) => API.get(`/website-activity/employee/${id}`);
export const getWebsiteActivitySummary = () => API.get('/website-activity/summary');
export const getTopDomains             = () => API.get('/website-activity/top-domains');
export const recordWebsiteEvent        = (data) => API.post('/website-activity/events', data);
export const submitActivityExplanation = (data) => API.post('/website-activity/explain', data);

// ── Website Policies (Admin Configurable) ────────────────
export const getWebsitePolicies        = (params) => API.get('/website-policies', { params });
export const createWebsitePolicy       = (data) => API.post('/website-policies', data);
export const updateWebsitePolicy       = (id, data) => API.patch(`/website-policies/${id}`, data);

// ── Notifications & Email Delivery ───────────────────────
export const getNotifications          = (params) => API.get('/notifications', { params });
export const getNotificationUnreadCount = () => API.get('/notifications/unread-count');
export const getEmailDeliveryStatus    = () => API.get('/notifications/email-status');
export const markNotificationRead      = (id) => API.put(`/notifications/${id}/read`);
export const markAllNotificationsRead  = () => API.put('/notifications/read-all');

// ── AI Analyst ───────────────────────────────────────────
export const askAIAnalyst     = (query, context, extra = {}) => API.post('/ai/analyze', { query, context, ...extra });
export const getAICapabilities = () => API.get('/ai/capabilities');

// ── Real Attendance Management ────────────────────────────
export const checkInAttendance         = (data) => API.post('/attendance/check-in', data);
export const checkOutAttendance        = () => API.post('/attendance/check-out');
export const startAttendanceBreak      = (data) => API.post('/attendance/break/start', data);
export const endAttendanceBreak        = () => API.post('/attendance/break/end');
export const getTodayAttendance        = () => API.get('/attendance/today');
export const getMyAttendanceHistory    = (params) => API.get('/attendance/my-history', { params });
export const getMonthlyAttendanceCalendar = (params) => API.get('/attendance/monthly', { params });
export const getAttendanceSummary      = (params) => API.get('/attendance/summary', { params });
export const requestAttendanceCorrection = (data) => API.post('/attendance/corrections', data);
export const getAttendanceCorrections  = (params) => API.get('/attendance/corrections', { params });
export const approveAttendanceCorrection = (id, data) => API.patch(`/attendance/corrections/${id}/approve`, data);
export const rejectAttendanceCorrection  = (id, data) => API.patch(`/attendance/corrections/${id}/reject`, data);
export const getWorkSchedules          = () => API.get('/attendance/schedules');
export const upsertWorkSchedule        = (data) => API.post('/attendance/schedules', data);

// ── Phase 6 Advanced Workforce Analytics & Reports ─────────
export const getDashboardAnalytics     = () => API.get('/analytics/dashboard');
export const getDepartmentAnalytics    = (params) => API.get('/analytics/departments', { params });
export const getAttendanceAnalytics    = (params) => API.get('/analytics/attendance', { params });
export const getLeaveAnalytics         = (params) => API.get('/analytics/leaves', { params });
export const getWorkforceInsights      = () => API.get('/analytics/insights');
export const exportAnalyticsCSV        = (params) => API.get('/analytics/export/csv', { params, responseType: 'blob' });
export const getPrintableReportPayload = (params) => API.get('/analytics/export/report', { params });

// ── SWMI Phase 1 Dedicated Manager Workspace ──────────────
export const getManagerOverview        = (params) => API.get('/manager/overview', { params });
export const getManagerTeam            = (params) => API.get('/manager/team', { params });
export const getManagerEmployeeProfile = (id) => API.get(`/manager/employees/${id}/profile`);
export const getManagerAttendance      = (params) => API.get('/manager/attendance', { params });
export const getManagerPendingLeaves   = () => API.get('/manager/leaves/pending');
export const getManagerTasks           = (params) => API.get('/manager/tasks', { params });
export const getManagerProjects        = (params) => API.get('/manager/projects', { params });
export const getManagerReports         = (params) => API.get('/manager/reports', { params });
export const getTeamAttendance         = (params) => API.get('/attendance/team', { params });

// ── SWMI Phase 2 Machine Learning Intelligence ────────────
export const predictTaskDuration       = (data) => API.post('/ml/predict-duration', data);
export const getWorkloadAnomaly        = (empId) => API.get(`/ml/workload-anomaly${empId ? '/' + empId : ''}`);
export const getDepartmentWorkloadML   = (params) => API.get('/ml/department-workload', { params });
export const getMLModelMetrics         = () => API.get('/ml/metrics');

// ── SWMI Phase 3 Dual-Token Session & Audit Trail ─────────
export const refreshAuthToken          = () => API.post('/auth/refresh');
export const logoutUser                = () => API.post('/auth/logout');
export const getAuditLogs              = (params) => API.get('/employees/audit-logs', { params });

// ── SWMI Phase 4 Smart Assignment & Admin Intelligence ────
export const recommendTaskAssignee     = (data) => API.post('/tasks/recommend-assignee', data);
export const assignTaskSmart           = (id, data) => API.post(`/tasks/${id}/assign`, data);
export const getTaskAssignmentHistory  = (id) => API.get(`/tasks/${id}/assignment-history`);
export const getAdminOverview          = () => API.get('/analytics/admin-overview');

// ── SWMI Phase 11 Agentic AI Workforce Operations ─────────
export const agentChat                 = (data) => API.post('/agent/chat', data);
export const agentAnalyzeWorkload      = (data) => API.post('/agent/analyze/workload', data);
export const agentAnalyzeTasks         = (data) => API.post('/agent/analyze/tasks', data);
export const agentAnalyzeDepartment    = (data) => API.post('/agent/analyze/department', data);
export const getAgentProposals         = (params) => API.get('/agent/proposals', { params });
export const getAgentProposalById      = (id) => API.get(`/agent/proposals/${id}`);
export const approveAgentProposal      = (id) => API.post(`/agent/proposals/${id}/approve`);
export const rejectAgentProposal       = (id, reason) => API.post(`/agent/proposals/${id}/reject`, { reason });
export const executeAgentProposal      = (id) => API.post(`/agent/proposals/${id}/execute`);
export const getAgentExecutions        = (params) => API.get('/agent/executions', { params });

// ── SWMI Phase 12 Activity Monitoring & 50 Demo Employees ─
export const postMonitoringEvent         = (data) => API.post('/monitoring/events', data);
export const getSelfActivity             = () => API.get('/monitoring/self');
export const getMonitoringDashboard      = (params) => API.get('/monitoring/dashboard', { params });
export const checkMonitoringTimeouts     = (data) => API.post('/monitoring/check-timeouts', data);
export const acknowledgeActivityAlert    = (id) => API.post(`/monitoring/alerts/${id}/acknowledge`);
export const resolveActivityAlert        = (id, notes) => API.post(`/monitoring/alerts/${id}/resolve`, { notes });
export const updateMonitoringConfig      = (data) => API.put('/monitoring/config', data);
export const sendDailySummaryEmail       = (data) => API.post('/monitoring/daily-summary', data);
export const exportActivityMonitoringCSV = (params) => API.get('/monitoring/export/csv', { params, responseType: 'blob' });
export const getDemoEmployees            = (params) => API.get('/monitoring/demo-employees', { params });
export const getDemoEmployeeActivity     = (id) => API.get(`/monitoring/demo-employees/${id}/activity`);
export const resetDemoEmployeeCreds      = (id) => API.post(`/monitoring/demo-employees/${id}/reset-credentials`);
export const exportDemoCredentialsOnce   = () => API.post('/monitoring/demo-employees/export-credentials');
export const exportDemoDirectoryCSV      = () => API.get('/monitoring/demo-employees/export/csv', { responseType: 'blob' });

// ── SWMI Onboarding, Projects, Task Review & Documents ────
export const inviteOnboardingEmployee    = (data) => API.post('/onboarding/invite', data);
export const activateOnboardingAccount   = (data) => API.post('/onboarding/activate', data);
export const changeMyPassword            = (data) => API.post('/onboarding/change-password', data);
export const listProjects                = (params) => API.get('/projects', { params });
export const createProject               = (data) => API.post('/projects', data);
export const getProjectTasks             = (id) => API.get(`/projects/${id}/tasks`);
export const submitTaskWork              = (id, data) => API.post(`/tasks/${id}/submit`, data);
export const reviewTaskSubmission        = (id, data) => API.post(`/tasks/${id}/review`, data);
export const listWorkDocuments           = () => API.get('/documents');
export const createWorkDocument          = (data) => API.post('/documents', data);
export const uploadDocumentVersion       = (id, data) => API.post(`/documents/${id}/versions`, data);
export const requestDocumentAccess       = (id, data) => API.post(`/documents/${id}/request-access`, data);
export const listDocumentAccessRequests  = () => API.get('/documents/requests');
export const approveDocumentRequest      = (reqId, data) => API.post(`/documents/requests/${reqId}/approve`, data);
export const rejectDocumentRequest       = (reqId, data) => API.post(`/documents/requests/${reqId}/reject`, data);
export const revokeDocumentRequest       = (reqId, data) => API.post(`/documents/requests/${reqId}/revoke`, data);
export const downloadWorkDocument        = (docId) => API.get(`/documents/${docId}/download`, { responseType: 'blob' });
export const listOnboardingEmployees     = (params) => API.get('/onboarding/employees', { params });
export const updateOnboardingEmail       = (id, email) => API.put(`/onboarding/employees/${id}/email`, { email });
export const toggleOnboardingStatus      = (id, status) => API.patch(`/onboarding/employees/${id}/status`, { status });

// ── Workday Intelligence Timeline ──────────────────────────
export const getMyWorkdayTimeline        = (params) => API.get('/workday-timeline/me', { params });
export const getDepartmentWorkdayTimeline = (params) => API.get('/workday-timeline/department', { params });
export const getEmployeeWorkdayTimeline  = (employeeId, params) => API.get(`/workday-timeline/employee/${employeeId}`, { params });

export default API;
