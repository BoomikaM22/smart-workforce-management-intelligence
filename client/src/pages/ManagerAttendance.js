import React, { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  getManagerAttendance,
  getMonthlyAttendanceCalendar,
  getAttendanceCorrections,
  approveAttendanceCorrection,
  rejectAttendanceCorrection,
  exportAnalyticsCSV
} from '../services/api';

const STATUS_BADGE = {
  present: { bg: '#eef9f4', color: '#26966f', label: 'Present' },
  late: { bg: '#fdf8ec', color: '#d99a35', label: 'Late' },
  'on-break': { bg: '#fff7ed', color: '#ea580c', label: 'On Break' },
  'checked-out': { bg: '#eef1fc', color: '#5267d9', label: 'Checked Out' },
  'half-day': { bg: '#f5f3ff', color: '#7c3aed', label: 'Half Day' },
  absent: { bg: '#fdf1f1', color: '#d65c5c', label: 'Absent' }
};

const ManagerAttendance = () => {
  const location = useLocation();
  const initialStatus = new URLSearchParams(location.search).get('status') || 'all';

  const [activeTab, setActiveTab] = useState('records'); // 'records' | 'calendar' | 'corrections'
  const [range, setRange] = useState('today'); // 'today' | 'week' | 'month' | 'custom'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [employeeId, setEmployeeId] = useState('all');
  const [statusFilter, setStatusFilter] = useState(initialStatus);

  const [data, setData] = useState({ summary: {}, employees: [], records: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Employee monthly calendar state
  const [calMonth, setCalMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [calEmployeeId, setCalEmployeeId] = useState('');
  const [calData, setCalData] = useState(null);
  const [calLoading, setCalLoading] = useState(false);

  // Corrections state
  const [corrections, setCorrections] = useState([]);
  const [corrFilter, setCorrFilter] = useState('pending');
  const [corrLoading, setCorrLoading] = useState(false);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { range, employeeId, status: statusFilter };
      if (range === 'custom' && startDate && endDate) {
        params.startDate = startDate;
        params.endDate = endDate;
      }
      const res = await getManagerAttendance(params);
      setData(res.data || { summary: {}, employees: [], records: [] });
      if (!calEmployeeId && res.data?.employees?.length > 0) {
        setCalEmployeeId(res.data.employees[0]._id);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load department attendance.');
    } finally {
      setLoading(false);
    }
  }, [range, startDate, endDate, employeeId, statusFilter, calEmployeeId]);

  useEffect(() => {
    if (range === 'custom' && (!startDate || !endDate)) return;
    loadAttendance();
  }, [loadAttendance, range, startDate, endDate]);

  const loadCalendar = useCallback(async () => {
    if (!calEmployeeId) return;
    setCalLoading(true);
    try {
      const res = await getMonthlyAttendanceCalendar({ month: calMonth, employeeId: calEmployeeId });
      setCalData(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load employee monthly attendance.');
    } finally {
      setCalLoading(false);
    }
  }, [calMonth, calEmployeeId]);

  const loadCorrections = useCallback(async () => {
    setCorrLoading(true);
    try {
      const res = await getAttendanceCorrections({ status: corrFilter });
      setCorrections(res.data?.corrections || []);
    } catch (err) {
      toast.error('Failed to load attendance correction requests.');
    } finally {
      setCorrLoading(false);
    }
  }, [corrFilter]);

  useEffect(() => {
    if (activeTab === 'calendar') loadCalendar();
    else if (activeTab === 'corrections') loadCorrections();
  }, [activeTab, loadCalendar, loadCorrections]);

  const handleExportCSV = async () => {
    try {
      const res = await exportAnalyticsCSV({
        type: 'attendance',
        startDate: data.summary?.startDate,
        endDate: data.summary?.endDate
      });
      const blob = new Blob([res.data], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `department_attendance_${data.summary?.department || 'dept'}_${Date.now()}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Attendance CSV exported.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'CSV export failed.');
    }
  };

  const handleReviewCorrection = async (id, action) => {
    const comments = action === 'reject' ? window.prompt('Enter rejection reason:') : 'Approved by Manager';
    if (action === 'reject' && !comments) return;
    try {
      if (action === 'approve') await approveAttendanceCorrection(id, { comments });
      else await rejectAttendanceCorrection(id, { comments });
      toast.success(`Correction ${action}d.`);
      loadCorrections();
      loadAttendance();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to review correction.');
    }
  };

  const s = data.summary || {};

  return (
    <div style={{ maxWidth: 1300, margin: '0 auto' }}>
      <div className="ds-page-header">
        <div>
          <h1 className="ds-page-title">{s.department || 'Department'} Attendance Management</h1>
          <p className="ds-page-subtitle">
            Check-in/check-out logs, working hours, break duration, late arrivals, early departures, and absences ({s.startDate || 'Today'} to {s.endDate || 'Today'})
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={handleExportCSV} style={{ fontSize: 12.5, padding: '8px 14px' }}>
            ⬇ Export CSV
          </button>
          <button type="button" className="btn-primary" onClick={loadAttendance} style={{ fontSize: 12.5, padding: '8px 14px' }}>
            🔄 Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="ds-grid-4" style={{ marginBottom: 18 }}>
        <div className="ds-card">
          <div className="ds-stat-label">Present / Total</div>
          <div className="ds-stat-value" style={{ color: '#26966f' }}>{s.presentCount ?? 0} / {s.totalTeamMembers ?? 0}</div>
          <div className="ds-stat-sub">{s.currentlyActiveCount ?? 0} active · {s.onBreakCount ?? 0} break</div>
        </div>
        <div className="ds-card">
          <div className="ds-stat-label">Late Arrivals</div>
          <div className="ds-stat-value" style={{ color: '#d99a35' }}>{s.lateCount ?? 0}</div>
          <div className="ds-stat-sub">{s.earlyDepartureCount ?? 0} early departures</div>
        </div>
        <div className="ds-card">
          <div className="ds-stat-label">Absent / On Leave</div>
          <div className="ds-stat-value" style={{ color: '#d65c5c' }}>{s.absentCount ?? 0}</div>
          <div className="ds-stat-sub">{s.onLeaveCount ?? 0} on approved leave</div>
        </div>
        <div className="ds-card">
          <div className="ds-stat-label">Total Working Hours</div>
          <div className="ds-stat-value" style={{ color: '#5267d9' }}>{s.totalWorkingHours ?? 0}h</div>
          <div className="ds-stat-sub">{s.totalBreakMinutes ?? 0}m total breaks</div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--border)', marginBottom: 18 }}>
        {[
          { key: 'records', label: '📋 Attendance Records' },
          { key: 'calendar', label: '📅 Monthly Employee Calendar' },
          { key: 'corrections', label: '🛠️ Correction Approvals' }
        ].map(t => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            style={{
              padding: '9px 16px',
              border: 'none',
              background: 'transparent',
              fontSize: 13.5,
              fontWeight: activeTab === t.key ? 700 : 500,
              color: activeTab === t.key ? 'var(--blue-600)' : 'var(--text-muted)',
              borderBottom: activeTab === t.key ? '2px solid var(--blue-600)' : '2px solid transparent',
              cursor: 'pointer'
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'records' && (
        <>
          {/* Filter Bar */}
          <div className="ds-card" style={{ marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {[
              { key: 'today', label: 'Daily (Today)' },
              { key: 'week', label: 'Weekly (7d)' },
              { key: 'month', label: 'Monthly (30d)' },
              { key: 'custom', label: 'Custom' }
            ].map(r => (
              <button
                key={r.key}
                type="button"
                onClick={() => setRange(r.key)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: range === r.key ? '1px solid var(--blue-500)' : '1px solid var(--border)',
                  background: range === r.key ? 'var(--blue-500)' : '#ffffff',
                  color: range === r.key ? '#ffffff' : 'var(--text-secondary)'
                }}
              >
                {r.label}
              </button>
            ))}

            {range === 'custom' && (
              <>
                <input type="date" className="form-input" value={startDate} onChange={e => setStartDate(e.target.value)} style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} />
                <input type="date" className="form-input" value={endDate} onChange={e => setEndDate(e.target.value)} style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} />
              </>
            )}

            <select className="form-input" value={employeeId} onChange={e => setEmployeeId(e.target.value)} style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}>
              <option value="all">All Department Employees</option>
              {(data.employees || []).map(emp => (
                <option key={emp._id} value={emp._id}>{emp.name}</option>
              ))}
            </select>

            <select className="form-input" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}>
              <option value="all">All Statuses</option>
              <option value="present">Present</option>
              <option value="active">Currently Working</option>
              <option value="late">Late Arrivals</option>
              <option value="early_departure">Early Departures</option>
              <option value="on-break">On Break</option>
              <option value="checked-out">Checked Out</option>
              <option value="absent">Absent</option>
            </select>
          </div>

          {error && <div className="ds-card" style={{ color: 'var(--red)', marginBottom: 14 }}>{error}</div>}

          <div className="ds-card" style={{ padding: 0, overflow: 'hidden' }}>
            {loading ? (
              <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>Loading attendance logs...</div>
            ) : (data.records || []).length === 0 ? (
              <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>No attendance records matched the selected filters.</div>
            ) : (
              <div className="ds-table-wrap">
                <table className="ds-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Date</th>
                      <th>Check-In</th>
                      <th>Check-Out</th>
                      <th>Working Hours</th>
                      <th>Break</th>
                      <th>Late</th>
                      <th>Early Dep.</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.records.map(r => {
                      const badge = STATUS_BADGE[r.status] || { bg: '#f1f5f9', color: '#475569', label: r.status };
                      return (
                        <tr key={r._id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{r.employee?.name || r.employeeName}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.employee?.employeeIdCode || r.employee?.designation || ''}</div>
                          </td>
                          <td>{r.attendanceDate}</td>
                          <td>{r.checkInTime ? new Date(r.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                          <td>{r.checkOutTime ? new Date(r.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                          <td><strong>{r.workingHours ?? 0}h</strong></td>
                          <td>{r.breakDurationMinutes ?? 0}m</td>
                          <td style={{ color: r.lateArrivalMinutes > 0 ? '#d99a35' : 'var(--text-muted)' }}>
                            {r.lateArrivalMinutes > 0 ? `${r.lateArrivalMinutes}m` : 'On time'}
                          </td>
                          <td style={{ color: r.earlyDepartureMinutes > 0 ? '#ea580c' : 'var(--text-muted)' }}>
                            {r.earlyDepartureMinutes > 0 ? `${r.earlyDepartureMinutes}m` : '—'}
                          </td>
                          <td>
                            <span className="ds-badge" style={{ background: badge.bg, color: badge.color }}>{badge.label}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {activeTab === 'calendar' && (
        <div className="ds-card">
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
            <select className="form-input" value={calEmployeeId} onChange={e => setCalEmployeeId(e.target.value)} style={{ width: 'auto', padding: '7px 12px' }}>
              {(data.employees || []).map(emp => (
                <option key={emp._id} value={emp._id}>{emp.name} ({emp.employeeIdCode || emp.role})</option>
              ))}
            </select>
            <input type="month" className="form-input" value={calMonth} onChange={e => setCalMonth(e.target.value)} style={{ width: 'auto', padding: '7px 12px' }} />
          </div>
          {calLoading ? (
            <p style={{ color: 'var(--text-muted)' }}>Loading monthly attendance calendar...</p>
          ) : calData ? (
            <>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 14, fontSize: 13 }}>
                <span>Present Days: <strong>{calData.summary?.presentDays ?? 0}</strong></span>
                <span>Late Days: <strong>{calData.summary?.lateDays ?? 0}</strong></span>
                <span>Leave Days: <strong>{calData.summary?.leaveDays ?? 0}</strong></span>
                <span>Absent Days: <strong>{calData.summary?.absentDays ?? 0}</strong></span>
                <span>Total Hours: <strong>{calData.summary?.totalWorkingHours ?? 0}h</strong></span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))', gap: 8 }}>
                {(calData.days || []).map(d => (
                  <div key={d.date} style={{
                    padding: '10px', borderRadius: 8, border: '1px solid var(--border)',
                    background: d.status === 'present' || d.status === 'checked-out' ? '#eef9f4' : d.status === 'late' ? '#fdf8ec' : d.status === 'leave' ? '#f5f3ff' : 'var(--bg-base)'
                  }}>
                    <div style={{ fontSize: 12, fontWeight: 700 }}>{d.date}</div>
                    <div style={{ fontSize: 11.5, textTransform: 'capitalize', marginTop: 4 }}>{d.status || 'No record'}</div>
                    {d.workingMinutes > 0 && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{(d.workingMinutes / 60).toFixed(1)}h worked</div>}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p style={{ color: 'var(--text-muted)' }}>Select an employee to view monthly attendance history.</p>
          )}
        </div>
      )}

      {activeTab === 'corrections' && (
        <div className="ds-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 10, alignItems: 'center' }}>
            <span style={{ fontWeight: 700, fontSize: 14 }}>Attendance Correction Requests</span>
            <select className="form-input" value={corrFilter} onChange={e => setCorrFilter(e.target.value)} style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }}>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="all">All</option>
            </select>
          </div>
          {corrLoading ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>Loading correction requests...</div>
          ) : corrections.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>No {corrFilter} correction requests found.</div>
          ) : (
            <div className="ds-table-wrap">
              <table className="ds-table">
                <thead>
                  <tr><th>Employee</th><th>Date</th><th>Requested Window</th><th>Reason</th><th>Status</th><th style={{ textAlign: 'right' }}>Action</th></tr>
                </thead>
                <tbody>
                  {corrections.map(c => (
                    <tr key={c._id}>
                      <td><strong>{c.employee?.name || c.employeeName}</strong></td>
                      <td>{c.attendanceDate}</td>
                      <td>
                        {c.correctionRequest?.requestedCheckIn ? new Date(c.correctionRequest.requestedCheckIn).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                        {' – '}
                        {c.correctionRequest?.requestedCheckOut ? new Date(c.correctionRequest.requestedCheckOut).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                      </td>
                      <td>{c.correctionRequest?.reason || '—'}</td>
                      <td><span className="ds-badge">{c.correctionStatus}</span></td>
                      <td style={{ textAlign: 'right' }}>
                        {c.correctionStatus === 'pending' && (
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button type="button" className="btn-primary" style={{ padding: '4px 10px', fontSize: 12, background: '#26966f' }} onClick={() => handleReviewCorrection(c._id, 'approve')}>Approve</button>
                            <button type="button" className="btn-secondary" style={{ padding: '4px 10px', fontSize: 12, color: '#d65c5c' }} onClick={() => handleReviewCorrection(c._id, 'reject')}>Reject</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ManagerAttendance;
