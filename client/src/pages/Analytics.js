import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import {
  getDashboardAnalytics,
  getDepartmentAnalytics,
  getAttendanceAnalytics,
  getLeaveAnalytics,
  getWorkforceInsights,
  exportAnalyticsCSV,
  getPrintableReportPayload
} from '../services/api';
import MLIntelligenceSection from '../components/MLIntelligenceSection';
import { getCurrentUser, isManagerUser } from '../utils/authRole';
import {
  IconBarChart,
  IconUsers,
  IconClock,
  IconCalendar,
  IconBriefcase,
  IconTrendingUp,
  IconDownload,
  IconPrinter,
  IconShieldCheck,
  IconAlertCircle,
  IconFilter
} from '../components/AttendanceIcons';

const COLORS = {
  blue: '#2563eb',
  sky: '#38bdf8',
  green: '#10b981',
  purple: '#8b5cf6',
  slate: '#64748b',
  amber: '#f59e0b',
  red: '#ef4444'
};

const CustomTooltip = ({ active, payload, label, unit = '' }) => {
  if (active && payload && payload.length) {
    return (
      <div style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: 8,
        padding: '10px 14px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.08)'
      }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#64748b', marginBottom: 4 }}>
          {label}
        </div>
        {payload.map((p, idx) => (
          <div key={idx} style={{ fontSize: 13, fontWeight: 700, color: p.color || '#0f172a' }}>
            {p.name}: {typeof p.value === 'number' ? p.value.toLocaleString() : p.value} {unit}
          </div>
        ))}
      </div>
    );
  }
  return null;
};

const Analytics = () => {
  const currentUser = getCurrentUser();
  const isManager = isManagerUser(currentUser);
  // Navigation tabs: 'dashboard' | 'departments' | 'attendance' | 'leaves' | 'insights' | 'reports'
  const [activeTab, setActiveTab] = useState('dashboard');

  // Dashboard state
  const [dashData, setDashData] = useState(null);
  const [dashLoading, setDashLoading] = useState(true);

  // Department analytics state
  const [deptData, setDeptData] = useState([]);
  const [deptLoading, setDeptLoading] = useState(false);

  // Attendance analytics state
  const [attData, setAttData] = useState(null);
  const [attLoading, setAttLoading] = useState(false);

  // Leave analytics state
  const [leaveData, setLeaveData] = useState(null);
  const [leaveLoading, setLeaveLoading] = useState(false);

  // Insights state
  const [insights, setInsights] = useState([]);
  const [insightsLoading, setInsightsLoading] = useState(false);

  // Reports & Export state
  const [reportFilter, setReportFilter] = useState({
    type: 'attendance',
    department: 'all',
    startDate: '',
    endDate: ''
  });
  const [exporting, setExporting] = useState(false);
  const [printableReport, setPrintableReport] = useState(null);

  // Fetch Dashboard data
  const fetchDashboard = useCallback(async () => {
    setDashLoading(true);
    try {
      const res = await getDashboardAnalytics();
      if (res.data?.success) {
        setDashData(res.data);
      }
    } catch (err) {
      console.error('Error fetching dashboard analytics:', err);
      toast.error('Failed to load dashboard metrics.');
    } finally {
      setDashLoading(false);
    }
  }, []);

  // Fetch Department analytics
  const fetchDepartments = useCallback(async () => {
    setDeptLoading(true);
    try {
      const res = await getDepartmentAnalytics();
      if (res.data?.success) {
        setDeptData(res.data.departments || []);
      }
    } catch (err) {
      console.error('Error fetching department analytics:', err);
    } finally {
      setDeptLoading(false);
    }
  }, []);

  // Fetch Attendance analytics
  const fetchAttendance = useCallback(async () => {
    setAttLoading(true);
    try {
      const res = await getAttendanceAnalytics();
      if (res.data?.success) {
        setAttData(res.data);
      }
    } catch (err) {
      console.error('Error fetching attendance analytics:', err);
    } finally {
      setAttLoading(false);
    }
  }, []);

  // Fetch Leave analytics
  const fetchLeaves = useCallback(async () => {
    setLeaveLoading(true);
    try {
      const res = await getLeaveAnalytics();
      if (res.data?.success) {
        setLeaveData(res.data);
      }
    } catch (err) {
      console.error('Error fetching leave analytics:', err);
    } finally {
      setLeaveLoading(false);
    }
  }, []);

  // Fetch Insights
  const fetchInsights = useCallback(async () => {
    setInsightsLoading(true);
    try {
      const res = await getWorkforceInsights();
      if (res.data?.success) {
        setInsights(res.data.insights || []);
      }
    } catch (err) {
      console.error('Error fetching workforce insights:', err);
    } finally {
      setInsightsLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Tab switch effect
  useEffect(() => {
    if (activeTab === 'departments') fetchDepartments();
    else if (activeTab === 'attendance') fetchAttendance();
    else if (activeTab === 'leaves') fetchLeaves();
    else if (activeTab === 'insights') fetchInsights();
  }, [activeTab, fetchDepartments, fetchAttendance, fetchLeaves, fetchInsights]);

  // Handle CSV export download
  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const res = await exportAnalyticsCSV({
        type: reportFilter.type,
        department: reportFilter.department !== 'all' ? reportFilter.department : undefined,
        startDate: reportFilter.startDate || undefined,
        endDate: reportFilter.endDate || undefined
      });

      // Trigger browser file download
      const blob = new Blob([res.data], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `empmonitor_${reportFilter.type}_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success('CSV report generated and downloaded.');
    } catch (err) {
      toast.error('Failed to export CSV report.');
    } finally {
      setExporting(false);
    }
  };

  // Handle Printable Report Payload
  const handlePrintableReport = async () => {
    try {
      const res = await getPrintableReportPayload({
        department: reportFilter.department !== 'all' ? reportFilter.department : undefined,
        startDate: reportFilter.startDate || undefined,
        endDate: reportFilter.endDate || undefined
      });
      if (res.data?.success) {
        setPrintableReport(res.data.report);
      }
    } catch (err) {
      toast.error('Failed to generate printable report.');
    }
  };

  return (
    <div>
      {/* ── Page Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, flexWrap: 'wrap', gap: 14 }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>
            Workforce Intelligence & Advanced Analytics
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
            Verifiable MongoDB operational telemetry, biometric attendance patterns, leave utilization, and operational risk detection
          </p>
        </div>

        {/* Tab Controls Bar */}
        <div style={{ display: 'flex', gap: 6, background: '#f1f5f9', padding: 4, borderRadius: 10, flexWrap: 'wrap' }}>
          {[
            { id: 'dashboard', label: 'Executive Dashboard', icon: IconTrendingUp },
            { id: 'departments', label: 'Department Analytics', icon: IconBriefcase },
            { id: 'attendance', label: 'Attendance Telemetry', icon: IconClock },
            { id: 'leaves', label: 'Leave Analytics', icon: IconCalendar },
            { id: 'insights', label: 'Operational Insights', icon: IconShieldCheck },
            { id: 'ml', label: '🤖 ML Intelligence', icon: IconTrendingUp },
            { id: 'reports', label: 'Reports & Exports', icon: IconDownload }
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 12px',
                  fontSize: 12,
                  fontWeight: 600,
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  background: isActive ? '#ffffff' : 'transparent',
                  color: isActive ? '#2563eb' : '#475569',
                  boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.08)' : 'none'
                }}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Condition 4 Data Integrity Architectural Callout ── */}
      <div className="callout-box" style={{ marginBottom: 20 }}>
        <div className="callout-icon">📊</div>
        <div className="callout-content">
          <div className="callout-title">Database Integrity & Telemetry Separation Architecture</div>
          All analytics and trends below are computed strictly from verified MongoDB documents. <strong>Gryzzly v2 research records</strong> (4,446,669 asynchronous Slack task declarations) are mathematically and architecturally separated from <strong>real live platform biometric check-in attendance sessions</strong>. Attendance analytics are evaluated strictly for personnel with verified schedules.
        </div>
      </div>

      {/* ── TAB 1: EXECUTIVE DASHBOARD ── */}
      {activeTab === 'dashboard' && (
        <>
          {dashLoading || !dashData ? (
            <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>
              Aggregating live workforce telemetry from MongoDB...
            </div>
          ) : (
            <>
              {/* Primary KPI Row */}
              <div className="grid-4" style={{ marginBottom: 20 }}>
                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Total Workforce Headcount
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#0f172a', marginTop: 6 }}>
                    {dashData.headcount.total.toLocaleString()}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {dashData.headcount.verifiedOperationalStaff} operational staff • {dashData.headcount.total - dashData.headcount.verifiedOperationalStaff} Gryzzly profiles
                  </div>
                </div>

                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Present on Duty Today
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#059669', marginTop: 6 }}>
                    {dashData.attendance.presentToday} / {dashData.headcount.verifiedOperationalStaff} Active
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {dashData.attendance.todayWorkingHours} hours logged today
                  </div>
                </div>

                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Tasks & Projects
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#2563eb', marginTop: 6 }}>
                    {dashData.tasksAndProjects.totalTasks.toLocaleString()} Tasks
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Across {dashData.tasksAndProjects.totalProjects.toLocaleString()} registered projects
                  </div>
                </div>

                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Corporate Leaves Pipeline
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#7c3aed', marginTop: 6 }}>
                    {dashData.leaves.approved} Approved
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {dashData.leaves.pending} pending supervisor review
                  </div>
                </div>
              </div>

              {/* Work Hours Separation Card */}
              <div className="card" style={{ marginBottom: 20, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', marginBottom: 12 }}>
                  Work Telemetry Volume Breakdown (Strict Separation)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
                  <div style={{ background: '#ffffff', padding: 14, borderRadius: 8, border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#059669', textTransform: 'uppercase' }}>
                      Live Platform Sessions
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                      {dashData.workHoursSeparation.livePlatformSessionHours} hrs
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                      {dashData.attendance.totalSessionsLogged} verified biometric / web check-in sessions
                    </div>
                  </div>

                  <div style={{ background: '#ffffff', padding: 14, borderRadius: 8, border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#2563eb', textTransform: 'uppercase' }}>
                      Gryzzly v2 Historical Declarations
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
                      {dashData.workHoursSeparation.historicalGryzzlyDeclarationsHours.toLocaleString()} hrs
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                      {dashData.workHoursSeparation.totalDeclarationsCount.toLocaleString()} self-reported task time declarations
                    </div>
                  </div>
                </div>
              </div>

              {/* Charts Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 20 }}>
                {/* 7-Day Attendance Trend Chart */}
                <div className="card">
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                    Verified 7-Day Attendance Trend
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b', marginBottom: 16 }}>
                    Daily check-ins and late arrivals recorded in platform
                  </div>

                  <div style={{ height: 260 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={dashData.attendance.sevenDayTrend}>
                        <defs>
                          <linearGradient id="colorPresent" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={COLORS.green} stopOpacity={0.3} />
                            <stop offset="95%" stopColor={COLORS.green} stopOpacity={0.0} />
                          </linearGradient>
                          <linearGradient id="colorLate" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={COLORS.amber} stopOpacity={0.3} />
                            <stop offset="95%" stopColor={COLORS.amber} stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip content={<CustomTooltip unit="staff" />} />
                        <Legend />
                        <Area type="monotone" dataKey="present" stroke={COLORS.green} fillOpacity={1} fill="url(#colorPresent)" name="Present Staff" />
                        <Area type="monotone" dataKey="late" stroke={COLORS.amber} fillOpacity={1} fill="url(#colorLate)" name="Late Check-ins" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Department Distribution */}
                <div className="card">
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                    Department Distribution
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b', marginBottom: 16 }}>
                    Operational workforce allocation
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {dashData.departmentDistribution.map((d, idx) => (
                      <div key={d.department}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                          <span style={{ fontWeight: 600 }}>{d.department}</span>
                          <span style={{ color: '#64748b' }}>{d.employees} staff</span>
                        </div>
                        <div style={{ height: 6, background: '#f1f5f9', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{
                            width: `${Math.min(100, (d.employees / Math.max(1, dashData.headcount.verifiedOperationalStaff)) * 100)}%`,
                            height: '100%',
                            background: idx === 0 ? COLORS.blue : idx === 1 ? COLORS.green : idx === 2 ? COLORS.purple : COLORS.amber
                          }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* ── TAB 2: DEPARTMENT ANALYTICS ── */}
      {activeTab === 'departments' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Departmental Performance & Workload Telemetry
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Aggregated workforce metrics, attendance participation, and leave utilization by department
              </div>
            </div>
          </div>

          {deptLoading ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
              Computing departmental metrics...
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Department</th>
                    <th>Headcount</th>
                    <th>Active Now</th>
                    <th>Attendance Sessions</th>
                    <th>Working Hours</th>
                    <th>Late Check-Ins</th>
                    <th>Approved Leave Days</th>
                    <th>Average Productivity</th>
                  </tr>
                </thead>
                <tbody>
                  {deptData.map(d => (
                    <tr key={d.department}>
                      <td style={{ fontWeight: 700, color: '#0f172a' }}>{d.department}</td>
                      <td>{d.employeeCount}</td>
                      <td>
                        <span style={{ color: d.activeEmployees > 0 ? '#059669' : '#64748b', fontWeight: 600 }}>
                          {d.activeEmployees}
                        </span>
                      </td>
                      <td>{d.attendanceSessions}</td>
                      <td style={{ fontWeight: 600 }}>{d.attendanceWorkingHours} hrs</td>
                      <td style={{ color: d.lateArrivalCount > 0 ? '#dc2626' : '#64748b' }}>
                        {d.lateArrivalCount}
                      </td>
                      <td>{d.approvedLeaveDays} days</td>
                      <td>
                        <span style={{
                          fontWeight: 700,
                          color: d.averageProductivity >= 80 ? '#059669' : d.averageProductivity >= 60 ? '#2563eb' : '#d97706'
                        }}>
                          {d.averageProductivity}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── TAB 3: ATTENDANCE TELEMETRY ── */}
      {activeTab === 'attendance' && (
        <div>
          {attLoading || !attData ? (
            <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>
              Aggregating biometric and platform session trends...
            </div>
          ) : (
            <>
              {/* Summary Metrics */}
              <div className="grid-4" style={{ marginBottom: 20 }}>
                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    On-Time Check-In Rate
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#059669', marginTop: 6 }}>
                    {attData.summary.onTimeRate}%
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {attData.summary.onTimeCount} of {attData.summary.totalSessions} sessions
                  </div>
                </div>

                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Late Arrivals
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: attData.summary.lateCount > 0 ? '#dc2626' : '#64748b', marginTop: 6 }}>
                    {attData.summary.lateCount}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Average delay: {attData.summary.averageLateMinutes} mins
                  </div>
                </div>

                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Total Platform Hours
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#2563eb', marginTop: 6 }}>
                    {attData.summary.totalWorkingHours} hrs
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Overtime: {attData.summary.totalOvertimeHours} hrs
                  </div>
                </div>

                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Correction Approval Rate
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#7c3aed', marginTop: 6 }}>
                    {attData.corrections.approvalRatePercent}%
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {attData.corrections.approved} approved • {attData.corrections.pending} pending
                  </div>
                </div>
              </div>

              {/* Daily Trend Chart */}
              <div className="card">
                <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                  Daily Attendance & Work Hours Trend
                </div>
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 16 }}>
                  Chronological progression of verified sessions
                </div>

                <div style={{ height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={attData.dailyTrends}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip content={<CustomTooltip unit="staff" />} />
                      <Legend />
                      <Bar dataKey="present" fill={COLORS.green} name="Present" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="late" fill={COLORS.amber} name="Late Arrival" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── TAB 4: LEAVE ANALYTICS ── */}
      {activeTab === 'leaves' && (
        <div>
          {leaveLoading || !leaveData ? (
            <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>
              Computing leave balance and utilization analytics...
            </div>
          ) : (
            <>
              {/* Summary Row */}
              <div className="grid-3" style={{ marginBottom: 20 }}>
                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Total Approved Leaves
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#059669', marginTop: 6 }}>
                    {leaveData.summary.totalApprovedDays} days
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Across {leaveData.summary.approvedCount} approved applications
                  </div>
                </div>

                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Pending Approval Requests
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#d97706', marginTop: 6 }}>
                    {leaveData.summary.pendingCount}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Awaiting supervisor review
                  </div>
                </div>

                <div className="card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Average Review Turnaround
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#2563eb', marginTop: 6 }}>
                    {leaveData.summary.averageTurnaroundHours} hrs
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    From submission to decision stamp
                  </div>
                </div>
              </div>

              {/* Monthly Trend Chart */}
              <div className="card" style={{ marginBottom: 20 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                  Monthly Approved Leave Trends ({leaveData.year})
                </div>
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 16 }}>
                  Total days consumed per calendar month
                </div>

                <div style={{ height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={leaveData.monthlyTrends}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip content={<CustomTooltip unit="days" />} />
                      <Bar dataKey="approvedDays" fill={COLORS.purple} name="Approved Leave Days" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── TAB 5: OPERATIONAL WORKFORCE INSIGHTS ── */}
      {activeTab === 'insights' && (
        <div>
          <div style={{ marginBottom: 16 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              Algorithmic Workforce Pattern Detection
            </h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Transparent mathematical indicators derived directly from task, project, attendance, and leave records
            </div>
          </div>

          {insightsLoading ? (
            <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>
              Auditing database for operational patterns...
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {insights.map(item => {
                const badgeBg = item.severity === 'high' ? '#fee2e2' : item.severity === 'medium' ? '#fef3c7' : '#ecfdf5';
                const badgeColor = item.severity === 'high' ? '#991b1b' : item.severity === 'medium' ? '#b45309' : '#065f46';

                return (
                  <div key={item.id} className="card" style={{ border: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ padding: '3px 8px', borderRadius: 4, background: badgeBg, color: badgeColor, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
                          {item.severity} severity
                        </span>
                        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {item.title}
                        </div>
                      </div>
                      <span style={{ fontSize: 11, color: '#64748b' }}>{item.id}</span>
                    </div>

                    <p style={{ fontSize: 13, color: '#334155', lineHeight: 1.5, margin: '6px 0 12px 0' }}>
                      {item.summary}
                    </p>

                    <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div>
                          <strong style={{ color: '#475569' }}>Calculation Methodology / Formula:</strong>
                          <div style={{ fontFamily: 'monospace', color: '#0f172a', marginTop: 2 }}>{item.calculationFormula}</div>
                        </div>
                        <div>
                          <strong style={{ color: '#475569' }}>Evaluated Scope / Range:</strong>
                          <div style={{ color: '#0f172a', marginTop: 2 }}>{item.dateRange}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 6: REPORTS & EXPORTS ── */}
      {activeTab === 'reports' && (
        <div>
          <div className="card" style={{ marginBottom: 20 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginTop: 0, marginBottom: 12 }}>
              Generate Audit-Ready Workforce Reports
            </h3>

            {/* Filter Bar */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, alignItems: 'flex-end' }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#475569', marginBottom: 4 }}>Report Type:</label>
                <select
                  value={reportFilter.type}
                  onChange={(e) => setReportFilter(prev => ({ ...prev, type: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', fontSize: 13, borderRadius: 6, border: '1px solid #cbd5e1' }}
                >
                  <option value="attendance">Verified Attendance Sessions</option>
                  <option value="leaves">Corporate Leave Records</option>
                  <option value="departments">Operational Workforce Summary</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#475569', marginBottom: 4 }}>Department:</label>
                <select
                  value={isManager ? (currentUser.department || 'Engineering') : reportFilter.department}
                  disabled={isManager}
                  onChange={(e) => setReportFilter(prev => ({ ...prev, department: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', fontSize: 13, borderRadius: 6, border: '1px solid #cbd5e1' }}
                >
                  {isManager ? (
                    <option value={currentUser.department}>{currentUser.department}</option>
                  ) : (
                    <>
                      <option value="all">All Departments</option>
                      <option value="Engineering">Engineering</option>
                      <option value="Sales">Sales</option>
                      <option value="Design">Design</option>
                      <option value="Product">Product</option>
                      <option value="Operations">Operations</option>
                      <option value="Management">Management</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#475569', marginBottom: 4 }}>From Date:</label>
                <input
                  type="date"
                  value={reportFilter.startDate}
                  onChange={(e) => setReportFilter(prev => ({ ...prev, startDate: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', fontSize: 13, borderRadius: 6, border: '1px solid #cbd5e1' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#475569', marginBottom: 4 }}>To Date:</label>
                <input
                  type="date"
                  value={reportFilter.endDate}
                  onChange={(e) => setReportFilter(prev => ({ ...prev, endDate: e.target.value }))}
                  style={{ width: '100%', padding: '8px 10px', fontSize: 13, borderRadius: 6, border: '1px solid #cbd5e1' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={handleExportCSV}
                  disabled={exporting}
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    padding: '9px 14px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#2563eb',
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: exporting ? 'not-allowed' : 'pointer'
                  }}
                >
                  <IconDownload size={14} />
                  {exporting ? 'Exporting...' : 'Export CSV'}
                </button>

                <button
                  onClick={() => { handlePrintableReport(); setTimeout(() => window.print(), 300); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    padding: '9px 14px',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  <IconPrinter size={14} />
                  Print / PDF
                </button>
              </div>
            </div>
          </div>

          {/* Printable Report Preview Modal/Panel */}
          {printableReport && (
            <div className="card" style={{ background: '#ffffff', border: '2px solid #2563eb', padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid #e2e8f0', paddingBottom: 14, marginBottom: 16 }}>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', margin: 0 }}>
                    {printableReport.title}
                  </h3>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                    Scope: {printableReport.reportScope.department} • Date Range: {printableReport.reportScope.dateRange}
                  </div>
                </div>

                <div style={{ textAlign: 'right', fontSize: 12, color: '#64748b' }}>
                  <div>Generated By: <strong>{printableReport.generatedBy}</strong></div>
                  <div>Timestamp: {new Date(printableReport.generatedAt).toLocaleString()}</div>
                </div>
              </div>

              <div className="grid-4" style={{ marginBottom: 18 }}>
                <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: '#64748b' }}>Verified Workforce:</div>
                  <div style={{ fontSize: 20, fontWeight: 800 }}>{printableReport.executiveSummary.verifiedWorkforce}</div>
                </div>
                <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: '#64748b' }}>Active On Duty:</div>
                  <div style={{ fontSize: 20, fontWeight: 800 }}>{printableReport.executiveSummary.activeOnDuty}</div>
                </div>
                <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: '#64748b' }}>Platform Sessions:</div>
                  <div style={{ fontSize: 20, fontWeight: 800 }}>{printableReport.executiveSummary.totalPlatformAttendanceSessions}</div>
                </div>
                <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: '#64748b' }}>Approved Leaves:</div>
                  <div style={{ fontSize: 20, fontWeight: 800 }}>{printableReport.executiveSummary.totalApprovedLeaves}</div>
                </div>
              </div>

              <div style={{ fontSize: 12, color: '#475569', background: '#eff6ff', padding: 12, borderRadius: 8, border: '1px solid #bfdbfe' }}>
                <strong>Compliance Certification:</strong> {printableReport.complianceCertification}
                <div style={{ marginTop: 4, fontFamily: 'monospace', color: '#1e40af' }}>
                  Data Integrity Hash: {printableReport.dataIntegrityHash}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── ML Workforce Intelligence Tab ── */}
      {activeTab === 'ml' && (
        <div style={{ marginTop: 16 }}>
          <MLIntelligenceSection department={isManager ? (currentUser.department || 'Engineering') : 'all'} />
        </div>
      )}
    </div>
  );
};

export default Analytics;
