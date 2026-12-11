import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { getManagerReports, exportAnalyticsCSV } from '../services/api';

const REPORT_TYPES = [
  { key: 'departmentAttendance', label: 'Department Attendance', csvType: 'attendance' },
  { key: 'employeeAttendance', label: 'Employee Attendance', csvType: 'attendance' },
  { key: 'taskCompletion', label: 'Task Completion', csvType: 'tasks' },
  { key: 'employeeProductivity', label: 'Employee Productivity', csvType: 'productivity' },
  { key: 'leave', label: 'Leave & Permissions', csvType: 'leaves' },
  { key: 'projectProgress', label: 'Project Progress', csvType: 'projects' },
  { key: 'workload', label: 'Workload Report', csvType: 'workload' }
];

const ManagerReports = () => {
  const [selectedReport, setSelectedReport] = useState('departmentAttendance');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getManagerReports({
        range: startDate && endDate ? 'custom' : 'month',
        startDate: startDate || undefined,
        endDate: endDate || undefined
      });
      setData(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load department reports.');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExportCSV = async () => {
    const activeMeta = REPORT_TYPES.find(r => r.key === selectedReport) || REPORT_TYPES[0];
    setExporting(true);
    try {
      const res = await exportAnalyticsCSV({
        type: activeMeta.csvType,
        startDate: startDate || data?.dateRange?.startDate,
        endDate: endDate || data?.dateRange?.endDate
      });
      const blob = new Blob([res.data], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `swmi_${data?.department || 'dept'}_${activeMeta.key}_${Date.now()}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('CSV report downloaded.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'CSV export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handlePrintPDF = () => {
    window.print();
  };

  const reports = data?.reports || {};

  return (
    <div style={{ maxWidth: 1300, margin: '0 auto' }}>
      <div className="ds-page-header">
        <div>
          <h1 className="ds-page-title">{data?.department || 'Department'} Operational Reports</h1>
          <p className="ds-page-subtitle">
            Department-isolated attendance, task, productivity, leave, project, and workload reports ({data?.dateRange?.startDate} to {data?.dateRange?.endDate})
          </p>
        </div>
        <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={handlePrintPDF}>
            🖨️ Print / Save PDF
          </button>
          <button type="button" className="btn-primary" onClick={handleExportCSV} disabled={exporting}>
            {exporting ? 'Exporting...' : '⬇ Export CSV'}
          </button>
        </div>
      </div>

      {/* Report Selector & Date Filter */}
      <div className="ds-card no-print" style={{ marginBottom: 18, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {REPORT_TYPES.map(rt => (
            <button
              key={rt.key}
              type="button"
              onClick={() => setSelectedReport(rt.key)}
              style={{
                padding: '7px 12px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                border: selectedReport === rt.key ? '1px solid var(--blue-500)' : '1px solid var(--border)',
                background: selectedReport === rt.key ? 'var(--blue-500)' : '#ffffff',
                color: selectedReport === rt.key ? '#ffffff' : 'var(--text-secondary)'
              }}
            >
              {rt.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="date" className="form-input" value={startDate} onChange={e => setStartDate(e.target.value)} style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} />
          <span style={{ color: 'var(--text-muted)' }}>to</span>
          <input type="date" className="form-input" value={endDate} onChange={e => setEndDate(e.target.value)} style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} />
          <button type="button" className="btn-secondary" onClick={loadReports} style={{ padding: '6px 12px', fontSize: 12 }}>Apply</button>
        </div>
      </div>

      {loading ? (
        <div className="ds-card" style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>Generating department report...</div>
      ) : (
        <div className="ds-card">
          {selectedReport === 'departmentAttendance' && (
            <>
              <h3 style={{ marginTop: 0 }}>Department Attendance Summary</h3>
              <div className="ds-grid-4" style={{ marginBottom: 16 }}>
                <div className="wt-summary-card"><div className="wt-summary-label">Total Sessions</div><div className="wt-summary-value">{reports.departmentAttendance?.totalSessions ?? 0}</div></div>
                <div className="wt-summary-card"><div className="wt-summary-label">On-Time</div><div className="wt-summary-value">{reports.departmentAttendance?.onTimeSessions ?? 0}</div></div>
                <div className="wt-summary-card"><div className="wt-summary-label">Late</div><div className="wt-summary-value">{reports.departmentAttendance?.lateSessions ?? 0}</div></div>
                <div className="wt-summary-card"><div className="wt-summary-label">Working Hours</div><div className="wt-summary-value">{reports.departmentAttendance?.totalWorkingHours ?? 0}h</div></div>
              </div>
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead><tr><th>Employee</th><th>Date</th><th>Status</th><th>Working Mins</th><th>Break Mins</th><th>Late Mins</th></tr></thead>
                  <tbody>
                    {(reports.departmentAttendance?.records || []).map(r => (
                      <tr key={r._id}><td>{r.employeeName}</td><td>{r.attendanceDate}</td><td>{r.status}</td><td>{r.totalWorkingMinutes || 0}</td><td>{r.totalBreakMinutes || 0}</td><td>{r.lateArrivalMinutes || 0}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {selectedReport === 'employeeAttendance' && (
            <>
              <h3 style={{ marginTop: 0 }}>Employee Attendance Report</h3>
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead><tr><th>ID</th><th>Employee</th><th>Role</th><th>Days Present</th><th>Late Days</th><th>Working Hours</th><th>Break Mins</th></tr></thead>
                  <tbody>
                    {(reports.employeeAttendance || []).map(r => (
                      <tr key={r.employeeId}><td><code>{r.employeeIdCode}</code></td><td><strong>{r.name}</strong></td><td>{r.role}</td><td>{r.daysPresent}</td><td>{r.lateDays}</td><td>{r.totalWorkingHours}h</td><td>{r.totalBreakMinutes}m</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {selectedReport === 'taskCompletion' && (
            <>
              <h3 style={{ marginTop: 0 }}>Task Completion Report</h3>
              <div className="ds-grid-4" style={{ marginBottom: 16 }}>
                <div className="wt-summary-card"><div className="wt-summary-label">Total</div><div className="wt-summary-value">{reports.taskCompletion?.total ?? 0}</div></div>
                <div className="wt-summary-card"><div className="wt-summary-label">Completed</div><div className="wt-summary-value">{reports.taskCompletion?.completed ?? 0}</div></div>
                <div className="wt-summary-card"><div className="wt-summary-label">Pending Approval</div><div className="wt-summary-value">{reports.taskCompletion?.submitted ?? 0}</div></div>
                <div className="wt-summary-card"><div className="wt-summary-label">Overdue</div><div className="wt-summary-value">{reports.taskCompletion?.overdue ?? 0}</div></div>
              </div>
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead><tr><th>Task</th><th>Assignee</th><th>Priority</th><th>Status</th><th>Planned Hrs</th></tr></thead>
                  <tbody>
                    {(reports.taskCompletion?.tasks || []).map(t => (
                      <tr key={t._id}><td><strong>{t.title}</strong></td><td>{t.assignedTo?.name || 'Unassigned'}</td><td>{t.priority}</td><td>{t.status}</td><td>{t.plannedHours || 0}h</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {selectedReport === 'employeeProductivity' && (
            <>
              <h3 style={{ marginTop: 0 }}>Employee Productivity Report</h3>
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead><tr><th>ID</th><th>Employee</th><th>Role</th><th>Score</th><th>Assigned</th><th>Completed</th><th>Completion Rate</th><th>Logged Hours</th></tr></thead>
                  <tbody>
                    {(reports.employeeProductivity || []).map(r => (
                      <tr key={r.employeeId}><td><code>{r.employeeIdCode}</code></td><td><strong>{r.name}</strong></td><td>{r.role}</td><td><strong>{r.productivityScore}%</strong></td><td>{r.tasksAssigned}</td><td>{r.tasksCompleted}</td><td>{r.completionRate}%</td><td>{r.loggedHours}h</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {selectedReport === 'leave' && (
            <>
              <h3 style={{ marginTop: 0 }}>Leave &amp; Permission Report</h3>
              <div className="ds-grid-4" style={{ marginBottom: 16 }}>
                <div className="wt-summary-card"><div className="wt-summary-label">Leave Requests</div><div className="wt-summary-value">{reports.leave?.totalLeaveRequests ?? 0}</div></div>
                <div className="wt-summary-card"><div className="wt-summary-label">Approved</div><div className="wt-summary-value">{reports.leave?.approvedLeaves ?? 0}</div></div>
                <div className="wt-summary-card"><div className="wt-summary-label">Approved Days</div><div className="wt-summary-value">{reports.leave?.totalApprovedDays ?? 0}d</div></div>
                <div className="wt-summary-card"><div className="wt-summary-label">Permissions</div><div className="wt-summary-value">{reports.leave?.totalPermissionRequests ?? 0}</div></div>
              </div>
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead><tr><th>Employee</th><th>Type</th><th>Start</th><th>End</th><th>Days</th><th>Status</th></tr></thead>
                  <tbody>
                    {(reports.leave?.leaves || []).map(l => (
                      <tr key={l._id}><td><strong>{l.employeeName}</strong></td><td>{l.leaveType}</td><td>{new Date(l.startDate).toLocaleDateString()}</td><td>{new Date(l.endDate).toLocaleDateString()}</td><td>{l.days}</td><td>{l.status}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {selectedReport === 'projectProgress' && (
            <>
              <h3 style={{ marginTop: 0 }}>Project Progress Report</h3>
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead><tr><th>Project</th><th>Status</th><th>Tasks</th><th>Completed</th><th>Progress</th></tr></thead>
                  <tbody>
                    {(reports.projectProgress || []).map(p => (
                      <tr key={p.projectId}><td><strong>{p.name}</strong></td><td>{p.status}</td><td>{p.totalTasks}</td><td>{p.completedTasks}</td><td><strong>{p.progressPercent}%</strong></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {selectedReport === 'workload' && (
            <>
              <h3 style={{ marginTop: 0 }}>Department Workload Report</h3>
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead><tr><th>Employee</th><th>Role</th><th>Open Tasks</th><th>Completed Tasks</th><th>Planned Open Hours</th><th>Load Flag</th></tr></thead>
                  <tbody>
                    {(reports.workload || []).map(w => (
                      <tr key={w.employeeId}><td><strong>{w.name}</strong></td><td>{w.role}</td><td>{w.openTasksCount}</td><td>{w.completedTasksCount}</td><td>{w.plannedOpenHours}h</td><td><span className="ds-badge">{w.utilizationFlag}</span></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default ManagerReports;
