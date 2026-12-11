import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getDepartmentWorkdayTimeline, getEmployeeWorkdayTimeline } from '../services/api';
import TimelineFeedView from '../components/TimelineFeedView';

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDateYMD(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function formatShortTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const DepartmentTimeline = () => {
  const { employeeId: routeEmployeeId } = useParams();
  const navigate = useNavigate();

  const user = (() => {
    try { return JSON.parse(localStorage.getItem('emp_user') || '{}'); } catch { return {}; }
  })();
  const isAdmin = !!user.isAdmin || String(user.role || '').toLowerCase() === 'admin';

  const [date, setDate] = useState(todayYMD);
  const [department, setDepartment] = useState(isAdmin ? 'Engineering' : (user.department || 'Engineering'));
  const [search, setSearch] = useState('');
  const [attendanceStatus, setAttendanceStatus] = useState('all');
  const [page, setPage] = useState(1);

  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState('');

  const [selectedEmpId, setSelectedEmpId] = useState(routeEmployeeId || null);
  const [empTimeline, setEmpTimeline] = useState(null);
  const [empLoading, setEmpLoading] = useState(false);
  const [empError, setEmpError] = useState('');
  const [category, setCategory] = useState('all');
  const [eventSearch, setEventSearch] = useState('');

  useEffect(() => {
    setSelectedEmpId(routeEmployeeId || null);
  }, [routeEmployeeId]);

  const fetchOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError('');
    try {
      const res = await getDepartmentWorkdayTimeline({
        date,
        tzOffsetMinutes: new Date().getTimezoneOffset(),
        department: isAdmin ? department : undefined,
        search,
        attendanceStatus,
        page,
        limit: 20
      });
      setOverview(res.data);
    } catch (err) {
      setOverviewError(err.response?.data?.message || 'Unable to load department overview.');
    } finally {
      setOverviewLoading(false);
    }
  }, [date, isAdmin, department, search, attendanceStatus, page]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const fetchEmployeeTimeline = useCallback(async () => {
    if (!selectedEmpId) return;
    setEmpLoading(true);
    setEmpError('');
    try {
      const res = await getEmployeeWorkdayTimeline(selectedEmpId, {
        date,
        tzOffsetMinutes: new Date().getTimezoneOffset(),
        category,
        search: eventSearch
      });
      setEmpTimeline(res.data);
    } catch (err) {
      setEmpError(err.response?.data?.message || 'Unable to load employee workday timeline.');
    } finally {
      setEmpLoading(false);
    }
  }, [selectedEmpId, date, category, eventSearch]);

  useEffect(() => {
    fetchEmployeeTimeline();
  }, [fetchEmployeeTimeline]);

  const openEmployee = (empId) => {
    setSelectedEmpId(empId);
    setCategory('all');
    setEventSearch('');
    navigate(`/department-timeline/${empId}`);
  };

  const backToOverview = () => {
    setSelectedEmpId(null);
    setEmpTimeline(null);
    navigate('/department-timeline');
  };

  const summary = overview?.summary || {};
  const employees = overview?.employees || [];
  const pagination = overview?.pagination || {};

  return (
    <div className="wt-shell">
      {/* Header */}
      <div className="wt-toolbar">
        <div>
          <h1 className="ds-page-title">
            {selectedEmpId
              ? `${empTimeline?.employee?.name || 'Employee'} — Workday Timeline`
              : `${overview?.department || department} Workday Timeline`}
          </h1>
          <p className="ds-page-subtitle">
            {selectedEmpId
              ? `${empTimeline?.employee?.department || ''} · ${empTimeline?.employee?.role || ''}`
              : 'Chronological attendance, task, break, document, and session overview'}
          </p>
        </div>

        <div className="wt-controls">
          {selectedEmpId && (
            <button
              type="button"
              className="btn-secondary"
              onClick={backToOverview}
              style={{ padding: '7px 12px', fontSize: 12.5 }}
            >
              ← Department Overview
            </button>
          )}

          {isAdmin && !selectedEmpId && (
            <select
              className="form-input"
              value={department}
              onChange={(e) => { setDepartment(e.target.value); setPage(1); }}
              style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}
              aria-label="Filter department"
            >
              {(overview?.availableDepartments || ['Engineering', 'Sales', 'Design', 'Management']).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
              <option value="all">All Departments</option>
            </select>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={() => setDate((d) => shiftDateYMD(d, -1))}
            style={{ padding: '7px 11px', fontSize: 12.5 }}
          >
            ← Prev
          </button>
          <input
            type="date"
            className="form-input"
            value={date}
            max={todayYMD()}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}
            aria-label="Select date"
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setDate(todayYMD())}
            style={{ padding: '7px 12px', fontSize: 12.5 }}
          >
            Today
          </button>
        </div>
      </div>

      {/* Mode 2: Individual Employee Timeline */}
      {selectedEmpId ? (
        <TimelineFeedView
          data={empTimeline}
          loading={empLoading}
          error={empError}
          onRetry={fetchEmployeeTimeline}
          selectedCategory={category}
          onCategoryChange={setCategory}
          searchQuery={eventSearch}
          onSearchChange={setEventSearch}
        />
      ) : (
        /* Mode 1: Department Overview */
        <>
          <div className="ds-grid-4" style={{ marginBottom: 18 }}>
            <div className="wt-summary-card">
              <div className="wt-summary-label">Employees in Scope</div>
              <div className="wt-summary-value">{(summary.totalInScope ?? 0).toLocaleString()}</div>
              <div className="wt-summary-sub">{overview?.department || department}</div>
            </div>
            <div className="wt-summary-card">
              <div className="wt-summary-label">Checked In (Page)</div>
              <div className="wt-summary-value">{summary.checkedInCount ?? 0}</div>
              <div className="wt-summary-sub">Recorded on {date}</div>
            </div>
            <div className="wt-summary-card">
              <div className="wt-summary-label">Checked Out (Page)</div>
              <div className="wt-summary-value">{summary.checkedOutCount ?? 0}</div>
              <div className="wt-summary-sub">Completed workday</div>
            </div>
            <div className="wt-summary-card">
              <div className="wt-summary-label">Activity Data Available</div>
              <div className="wt-summary-value">{summary.activityAvailableCount ?? 0}</div>
              <div className="wt-summary-sub">Browser sessions tracked</div>
            </div>
          </div>

          <div className="wt-filter-bar">
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                className="form-input"
                placeholder="Search employee name, ID, or email..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                style={{ width: 260, padding: '7px 12px', fontSize: 12.5 }}
                aria-label="Search department employees"
              />
              <select
                className="form-input"
                value={attendanceStatus}
                onChange={(e) => setAttendanceStatus(e.target.value)}
                style={{ width: 'auto', padding: '7px 12px', fontSize: 12.5 }}
                aria-label="Filter by attendance status"
              >
                <option value="all">All Attendance Statuses</option>
                <option value="present">Present</option>
                <option value="late">Late</option>
                <option value="checked-out">Checked Out</option>
                <option value="on-break">On Break</option>
                <option value="no_record">No Record</option>
              </select>
            </div>

            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Page {pagination.page || 1} of {pagination.totalPages || 1}
            </span>
          </div>

          <div className="ds-card" style={{ padding: 0, overflow: 'hidden' }}>
            {overviewLoading && !overview ? (
              <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="wt-skeleton" />
                <div className="wt-skeleton" />
                <div className="wt-skeleton" />
              </div>
            ) : overviewError ? (
              <div style={{ padding: 24, color: 'var(--red)' }}>{overviewError}</div>
            ) : employees.length === 0 ? (
              <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
                No employees matched your filter criteria.
              </div>
            ) : (
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Department</th>
                      <th>Attendance</th>
                      <th>Check-in</th>
                      <th>Check-out</th>
                      <th>Tasks</th>
                      <th>Breaks</th>
                      <th>Activity Data</th>
                      <th>Timeline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((emp) => (
                      <tr key={emp.employeeId}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{emp.name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {emp.employeeIdCode || emp.role}
                          </div>
                        </td>
                        <td>{emp.department}</td>
                        <td>
                          <span className="ds-badge" style={{
                            background: emp.attendanceStatus === 'no_record' ? '#f2f4f8' : 'var(--green-bg)',
                            color: emp.attendanceStatus === 'no_record' ? 'var(--text-muted)' : 'var(--green)',
                            textTransform: 'capitalize'
                          }}>
                            {emp.attendanceStatus.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td>{formatShortTime(emp.checkInTime)}</td>
                        <td>{formatShortTime(emp.checkOutTime)}</td>
                        <td>{emp.tasksCompleted} done / {emp.tasksTouched} active</td>
                        <td>{emp.totalBreakMinutes}m</td>
                        <td>
                          <span style={{
                            fontSize: 12,
                            color: emp.hasActivityData ? 'var(--green)' : 'var(--text-muted)',
                            fontWeight: emp.hasActivityData ? 600 : 400
                          }}>
                            {emp.hasActivityData ? `${emp.sessionCount} session(s)` : 'No activity data'}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '5px 10px', fontSize: 12 }}
                            onClick={() => openEmployee(emp.employeeId)}
                          >
                            View Timeline →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {pagination.totalPages > 1 && (
              <div style={{
                padding: '12px 16px',
                borderTop: '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 8
              }}>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  style={{ padding: '5px 12px', fontSize: 12 }}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  style={{ padding: '5px 12px', fontSize: 12 }}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default DepartmentTimeline;
