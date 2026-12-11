import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getEmployees, getEmployee, getManagerEmployeeProfile } from '../services/api';
import { isManagerUser, isManagerOrAdminUser, getCurrentUser } from '../utils/authRole';

const AVATARS = ['#2563eb', '#1d4ed8', '#0f766e', '#0369a1', '#4338ca', '#6d28d9'];
const scoreColor = (n) => (n >= 80 ? 'var(--green)' : n >= 50 ? 'var(--yellow)' : 'var(--red)');

const EmployeeList = () => {
  const navigate = useNavigate();
  const currentUser = getCurrentUser();
  const isManager = isManagerUser(currentUser);
  const isMgrOrAdmin = isManagerOrAdminUser(currentUser);

  const [employees, setEmployees]     = useState([]);
  const [totalCount, setTotalCount]   = useState(0);
  const [page, setPage]               = useState(1);
  const [totalPages, setTotalPages]   = useState(1);
  const [loading, setLoading]         = useState(true);
  const [search, setSearch]           = useState('');
  const [filter, setFilter]           = useState(isManager ? 'verified' : 'all');
  const [designationFilter, setDesignationFilter] = useState('all');
  const [teamFilter, setTeamFilter]   = useState('');
  const [selectedEmpId, setSelectedEmpId] = useState(null);
  const [empDetail, setEmpDetail]     = useState(null);
  const [mgrProfile, setMgrProfile]   = useState(null);
  const [profileTab, setProfileTab]   = useState('overview');
  const [detailLoading, setDetailLoading] = useState(false);

  const fetchEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page,
        limit: 25,
        search,
        status: filter === 'all' || filter === 'verified' ? undefined : filter,
        isSynthetic: filter === 'verified' ? 'false' : undefined,
        designation: designationFilter !== 'all' ? designationFilter : undefined,
        teamId: teamFilter.trim() || undefined,
        paginate: 'true'
      };

      const res = await getEmployees(params);
      if (res.data?.employees) {
        setEmployees(res.data.employees);
        setTotalCount(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
      } else if (Array.isArray(res.data)) {
        setEmployees(res.data);
        const total = parseInt(res.headers['x-total-count']) || res.data.length;
        setTotalCount(total);
        setTotalPages(Math.ceil(total / 25) || 1);
      }
    } catch (err) {
      console.error('Failed to load employees:', err);
    } finally {
      setLoading(false);
    }
  }, [page, search, filter, designationFilter, teamFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchEmployees();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchEmployees]);

  const handleFilterChange = (f) => {
    setFilter(f);
    setPage(1);
  };

  const handleSearchChange = (e) => {
    setSearch(e.target.value);
    setPage(1);
  };

  const handleOpenProfile = async (emp) => {
    const lookupId = emp._id || emp.externalId;
    setSelectedEmpId(lookupId);
    setProfileTab('overview');
    setDetailLoading(true);
    setMgrProfile(null);
    try {
      const [basicRes, fullRes] = await Promise.all([
        getEmployee(lookupId),
        isMgrOrAdmin && emp._id ? getManagerEmployeeProfile(emp._id).catch(() => ({ data: null })) : Promise.resolve({ data: null })
      ]);
      setEmpDetail(basicRes.data);
      if (fullRes?.data?.success) {
        setMgrProfile(fullRes.data.profile);
      }
    } catch (err) {
      console.error('Error fetching employee details:', err);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCloseProfile = () => {
    setSelectedEmpId(null);
    setEmpDetail(null);
    setMgrProfile(null);
  };

  const designations = Array.from(new Set(employees.map(e => e.designation || e.role).filter(Boolean))).sort();

  return (
    <div>
      {/* ── Page Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>
              {isManager ? `${currentUser.department || ''} Team Directory` : 'Workforce Directory & Contributor Profiles'}
            </h1>
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '4px 10px',
              borderRadius: 20,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: 0.5,
              background: '#eff6ff',
              color: '#1d4ed8',
              border: '1px solid #bfdbfe'
            }}>
              🏢 {isManager ? `${currentUser.department || 'DEPARTMENT'} SCOPE` : 'PRODUCTION DIRECTORY'}
            </span>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
            {isManager
              ? `Department-isolated directory of ${totalCount.toLocaleString()} employee record(s) in ${currentUser.department || 'your department'}`
              : `Live MongoDB directory showing ${totalCount.toLocaleString()} matching workforce profile(s)`}
          </p>
        </div>
      </div>

      {/* ── Summary KPI Tiles ── */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Matching Profiles
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#2563eb', marginTop: 4 }}>
            {totalCount.toLocaleString()}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            {isManager ? `Authorized in ${currentUser.department}` : 'Indexed across MongoDB database'}
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Active on Page
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#059669', marginTop: 4 }}>
            {employees.filter(e => e.status === 'active').length} Active
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            Live status from current page
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Verified Core Staff (Page)
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, color: '#7c3aed', marginTop: 4 }}>
            {employees.filter(e => !e.isSyntheticProfile).length} Staff
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            Operational employee accounts
          </div>
        </div>
      </div>

      {/* ── Search & Filter Controls ── */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="form-input"
            placeholder="🔍 Search by name, employee ID, or email..."
            value={search}
            onChange={handleSearchChange}
            style={{ flex: 1, minWidth: 240 }}
          />

          <select
            className="form-input"
            value={designationFilter}
            onChange={(e) => { setDesignationFilter(e.target.value); setPage(1); }}
            style={{ width: 'auto', minWidth: 160 }}
            aria-label="Filter by designation"
          >
            <option value="all">All Designations</option>
            {designations.map(d => <option key={d} value={d}>{d}</option>)}
          </select>

          <input
            className="form-input"
            placeholder="Team ID..."
            value={teamFilter}
            onChange={(e) => { setTeamFilter(e.target.value); setPage(1); }}
            style={{ width: 130 }}
            aria-label="Filter by team ID"
          />

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              { label: 'All Accounts', val: 'all' },
              { label: 'Verified Staff', val: 'verified' },
              { label: 'Active', val: 'active' },
              { label: 'Inactive', val: 'inactive' }
            ].map((f) => (
              <button
                key={f.val}
                onClick={() => handleFilterChange(f.val)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: filter === f.val ? 'var(--blue-500)' : 'var(--bg-elevated)',
                  color: filter === f.val ? '#ffffff' : 'var(--text-secondary)',
                  border: filter === f.val ? 'none' : '1px solid var(--border)',
                  transition: 'all 0.15s'
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Employees Table ── */}
      <div className="card">
        <div className="card-title">
          <div>
            👥 Employee Directory
            <div className="card-subtitle">
              Showing page {page} of {totalPages.toLocaleString()} ({totalCount.toLocaleString()} total accounts)
            </div>
          </div>
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Contributor / Employee</th>
                <th>Role & Department</th>
                <th>Type & Provenance</th>
                <th>Logged Work Hours</th>
                <th>Declarations</th>
                <th>Status</th>
                <th>Productivity</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                    Loading employee directory from MongoDB...
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                    No workforce profiles found matching the filter criteria.
                  </td>
                </tr>
              ) : (
                employees.map((emp, idx) => {
                  const isVerifiedStaff = !emp.isSyntheticProfile;
                  const loggedHours = Math.round(emp.totalLoggedWorkHours || 0);

                  return (
                    <tr key={emp._id || emp.externalId}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{
                            width: 34,
                            height: 34,
                            borderRadius: '50%',
                            background: isVerifiedStaff ? '#2563eb' : AVATARS[idx % AVATARS.length],
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            fontSize: 12,
                            flexShrink: 0
                          }}>
                            {emp.name ? emp.name.slice(0, 2).toUpperCase() : 'U'}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                              {emp.name}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {isVerifiedStaff ? emp.email : `UUID: ${emp.externalId ? emp.externalId.slice(0, 8) + '...' : 'Pseudonymized'}`}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td>
                        <div style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>{emp.role}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{emp.department}</div>
                      </td>

                      <td>
                        <span className={isVerifiedStaff ? 'badge-verified' : 'badge-anonymous'}>
                          {isVerifiedStaff ? '★ VERIFIED STAFF' : 'ANONYMOUS (GRYZZLY v2)'}
                        </span>
                      </td>

                      <td style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: '#2563eb' }}>
                        {loggedHours > 0 ? `${loggedHours.toLocaleString()} hrs` : '0 hrs'}
                      </td>

                      <td>
                        <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                          {emp.declarationsLogged ? emp.declarationsLogged.toLocaleString() : '0'}
                        </span>
                      </td>

                      <td>
                        <span className={`status-badge status-${emp.status || 'inactive'}`}>
                          {emp.status === 'active' ? '🟢 Active' : emp.status === 'break' ? '🟡 Break' : '🔴 Inactive'}
                        </span>
                      </td>

                      <td>
                        <span style={{ fontWeight: 700, color: scoreColor(emp.productivityScore || 0) }}>
                          {emp.productivityScore || 0}%
                        </span>
                      </td>

                      <td>
                        <button
                          className="btn-secondary"
                          onClick={() => handleOpenProfile(emp)}
                          style={{ padding: '4px 10px', fontSize: 11 }}
                        >
                          View Profile
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── Pagination ── */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 16,
          paddingTop: 12,
          borderTop: '1px solid var(--border)',
          flexWrap: 'wrap',
          gap: 12
        }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Showing page {page} of {totalPages.toLocaleString()}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn-secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ← Previous
            </button>
            <button
              className="btn-secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next →
            </button>
          </div>
        </div>
      </div>

      {/* ── DETAILED EMPLOYEE PROFILE MODAL / DRAWER (Condition 2 & 7) ── */}
      {selectedEmpId && (
        <div className="modal-overlay" onClick={handleCloseProfile}>
          <div className="modal-content" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Employee Contributor Profile</div>
              <button className="modal-close" onClick={handleCloseProfile}>✕</button>
            </div>

            <div className="modal-body">
              {detailLoading || !empDetail ? (
                <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                  Loading profile and verified declaration telemetry...
                </div>
              ) : (
                <div>
                  {/* Contributor Card Header */}
                  <div style={{ display: 'flex', gap: 20, alignItems: 'center', marginBottom: 20 }}>
                    <div style={{
                      width: 60,
                      height: 60,
                      borderRadius: 12,
                      background: !empDetail.isSyntheticProfile ? '#2563eb' : '#475569',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 22,
                      fontWeight: 800,
                      flexShrink: 0
                    }}>
                      {empDetail.name?.slice(0, 2).toUpperCase() || 'U'}
                    </div>

                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: 'var(--text-primary)' }}>
                          {empDetail.name}
                        </h2>
                        <span className={!empDetail.isSyntheticProfile ? 'badge-verified' : 'badge-anonymous'}>
                          {!empDetail.isSyntheticProfile ? 'VERIFIED STAFF' : 'ANONYMOUS (GRYZZLY v2)'}
                        </span>
                        <span className={`status-badge status-${empDetail.status}`}>
                          {empDetail.status === 'active' ? '🟢 Active' : '🔴 Inactive'}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                        {empDetail.role} · {empDetail.department}
                      </div>
                    </div>
                  </div>

                  {/* Summary Metric Tiles (Prominently displaying ACTUAL LOGGED WORK HOURS from database) */}
                  <div className="grid-3" style={{ marginBottom: 20 }}>
                    <div className="card" style={{ padding: 14, borderLeft: '4px solid #2563eb' }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        ACTUAL LOGGED WORK HOURS (DATABASE)
                      </div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: '#2563eb', marginTop: 4 }}>
                        {Math.round(empDetail.totalLoggedWorkHours || 0).toLocaleString()} hrs
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        Pristine MongoDB declaration duration
                      </div>
                    </div>

                    <div className="card" style={{ padding: 14, borderLeft: '4px solid #059669' }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: '#047857', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        Declarations Logged
                      </div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: '#059669', marginTop: 4 }}>
                        {empDetail.declarationsLogged ? empDetail.declarationsLogged.toLocaleString() : '0'}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        Verified historical telemetry
                      </div>
                    </div>

                    <div className="card" style={{ padding: 14, borderLeft: `4px solid ${scoreColor(empDetail.productivityScore || 0)}` }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        Productivity Score
                      </div>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: scoreColor(empDetail.productivityScore || 0), marginTop: 4 }}>
                        {empDetail.productivityScore || 0}%
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, fontWeight: 600 }}>
                        {empDetail.productivityDetails?.grade || 'Evaluated from verified telemetry'}
                      </div>
                    </div>
                  </div>

                  {/* ── Transparent Productivity Breakdown Box ── */}
                  <div style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: 16,
                    marginBottom: 20
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div style={{ fontWeight: 800, fontSize: 13, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>📐</span> VERIFIABLE PRODUCTIVITY BREAKDOWN & AUDIT STATUS
                      </div>
                      <span className={empDetail.isSyntheticProfile ? 'badge-anonymous' : 'badge-verified'}>
                        {empDetail.isSyntheticProfile ? 'Historical Dataset Contributor' : 'Core Operating Staff'}
                      </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, fontSize: 12, marginBottom: 12 }}>
                      <div>
                        <div style={{ color: 'var(--text-muted)', fontSize: 11, fontWeight: 600 }}>Performance Grade:</div>
                        <div style={{ fontSize: 16, fontWeight: 800, color: scoreColor(empDetail.productivityScore || 0) }}>
                          {empDetail.productivityDetails?.grade || 'Grade B'} ({empDetail.productivityDetails?.category || 'Standard Contributor'})
                        </div>
                      </div>

                      <div>
                        <div style={{ color: 'var(--text-muted)', fontSize: 11, fontWeight: 600 }}>Task Completion Status:</div>
                        <div style={{ fontWeight: 700, fontSize: 12, color: empDetail.isSyntheticProfile ? '#dc2626' : '#059669' }}>
                          {empDetail.productivityDetails?.dataAvailability?.taskCompletion || (empDetail.isSyntheticProfile ? 'EXCLUDED (Duration logs only)' : 'DATABASE VERIFIED')}
                        </div>
                      </div>

                      <div>
                        <div style={{ color: 'var(--text-muted)', fontSize: 11, fontWeight: 600 }}>Declaration Hours Telemetry:</div>
                        <div style={{ fontWeight: 700, color: '#2563eb' }}>
                          {Math.round(empDetail.totalLoggedWorkHours || 0).toLocaleString()} hrs (VERIFIED)
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: 11, color: '#64748b', background: '#ffffff', padding: 10, borderRadius: 6, border: '1px solid #e2e8f0', lineHeight: 1.5 }}>
                      <strong>Active Formula:</strong> <code>{empDetail.productivityDetails?.formula || 'Evaluated from verifiable database metrics'}</code>
                      <br />
                      <span style={{ fontSize: 11, color: '#475569' }}>
                        {empDetail.productivityDetails?.explanation || 'All components derived from actual MongoDB collection documents without synthetic estimations.'}
                      </span>
                    </div>
                  </div>

                  {/* ── Manager 8-Section Profile Tabs ── */}
                  {mgrProfile && (
                    <div style={{ marginBottom: 18 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '1px solid var(--border)', marginBottom: 12 }}>
                        {[
                          { k: 'overview', l: '1-3. Personal, ID & Role' },
                          { k: 'attendance', l: '4. Attendance' },
                          { k: 'tasks', l: '5. Tasks & Projects' },
                          { k: 'leaves', l: '6. Leaves & Permissions' },
                          { k: 'activity', l: '7-8. Activity & Docs' }
                        ].map(tab => (
                          <button
                            key={tab.k}
                            type="button"
                            onClick={() => setProfileTab(tab.k)}
                            style={{
                              padding: '7px 11px',
                              border: 'none',
                              background: 'transparent',
                              fontSize: 12,
                              fontWeight: profileTab === tab.k ? 700 : 500,
                              color: profileTab === tab.k ? 'var(--blue-600)' : 'var(--text-muted)',
                              borderBottom: profileTab === tab.k ? '2px solid var(--blue-600)' : '2px solid transparent',
                              cursor: 'pointer'
                            }}
                          >
                            {tab.l}
                          </button>
                        ))}
                      </div>

                      {profileTab === 'overview' && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, fontSize: 12, background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid var(--border)' }}>
                          <div><strong>Employee ID:</strong> <code>{mgrProfile.contactAndId?.employeeIdCode}</code></div>
                          <div><strong>Work Email:</strong> {mgrProfile.contactAndId?.email}</div>
                          <div><strong>Department:</strong> {mgrProfile.departmentAndDesignation?.department}</div>
                          <div><strong>Designation:</strong> {mgrProfile.departmentAndDesignation?.designation}</div>
                          <div><strong>Competency:</strong> {mgrProfile.personalAndProfessional?.competencyLevel}</div>
                          <div><strong>Joined:</strong> {mgrProfile.personalAndProfessional?.joiningDate ? new Date(mgrProfile.personalAndProfessional.joiningDate).toLocaleDateString() : '—'}</div>
                          <div><strong>Reporting Manager:</strong> {mgrProfile.personalAndProfessional?.reportingManagerName || 'Department Manager'}</div>
                          <div><strong>Skills:</strong> {(mgrProfile.personalAndProfessional?.skills || []).join(', ') || 'General'}</div>
                        </div>
                      )}

                      {profileTab === 'attendance' && (
                        <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid var(--border)', fontSize: 12 }}>
                          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 10 }}>
                            <span>Sessions: <strong>{mgrProfile.attendanceSummary?.totalSessionsRecorded ?? 0}</strong></span>
                            <span>Working Hours: <strong>{mgrProfile.attendanceSummary?.totalWorkingHours ?? 0}h</strong></span>
                            <span>Break Hours: <strong>{mgrProfile.attendanceSummary?.totalBreakHours ?? 0}h</strong></span>
                            <span>Late Arrivals: <strong>{mgrProfile.attendanceSummary?.lateArrivals ?? 0}</strong></span>
                          </div>
                          {(mgrProfile.attendanceSummary?.recentRecords || []).slice(0, 6).map(a => (
                            <div key={a._id} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #e2e8f0' }}>
                              <span>{a.attendanceDate}</span>
                              <span>{a.status}</span>
                              <span>{((a.totalWorkingMinutes || 0) / 60).toFixed(1)}h</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {profileTab === 'tasks' && (
                        <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid var(--border)', fontSize: 12 }}>
                          <div style={{ marginBottom: 8 }}>
                            Assigned: <strong>{mgrProfile.tasksAndProjects?.totalAssigned ?? 0}</strong> · Completed: <strong>{mgrProfile.tasksAndProjects?.completedCount ?? 0}</strong> · Projects: <strong>{mgrProfile.tasksAndProjects?.projects?.length ?? 0}</strong>
                          </div>
                          {(mgrProfile.tasksAndProjects?.tasks || []).slice(0, 8).map(t => (
                            <div key={t._id} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #e2e8f0' }}>
                              <span>{t.title}</span>
                              <span style={{ textTransform: 'capitalize' }}>{t.status}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {profileTab === 'leaves' && (
                        <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid var(--border)', fontSize: 12 }}>
                          <div style={{ marginBottom: 8 }}>
                            Leave Requests: <strong>{mgrProfile.leaveInformation?.totalRequests ?? 0}</strong> · Approved Days: <strong>{mgrProfile.leaveInformation?.approvedDays ?? 0}d</strong> · Permissions: <strong>{mgrProfile.leaveInformation?.permissions?.length ?? 0}</strong>
                          </div>
                          {(mgrProfile.leaveInformation?.leaves || []).slice(0, 6).map(l => (
                            <div key={l._id} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #e2e8f0' }}>
                              <span>{l.leaveType} ({new Date(l.startDate).toLocaleDateString()})</span>
                              <strong>{l.status}</strong>
                            </div>
                          ))}
                        </div>
                      )}

                      {profileTab === 'activity' && (
                        <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid var(--border)', fontSize: 12 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                            <strong>Recent Activities &amp; Shared Documents ({mgrProfile.documents?.length ?? 0})</strong>
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ padding: '4px 10px', fontSize: 11.5 }}
                              onClick={() => { handleCloseProfile(); navigate(`/department-timeline/${empDetail._id}`); }}
                            >
                              Open Workday Timeline →
                            </button>
                          </div>
                          {(mgrProfile.documents || []).slice(0, 5).map(d => (
                            <div key={d.docId} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #e2e8f0' }}>
                              <span>📄 {d.title} ({d.fileName})</span>
                              <span>{d.visibility}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Metadata & Technical Identifiers */}
                  <div style={{ background: 'var(--bg-elevated)', borderRadius: 8, padding: 14, marginBottom: 20 }}>
                    <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--text-primary)', marginBottom: 8 }}>
                      Technical Identifiers & Provenance:
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, fontSize: 12 }}>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>System / UUID:</span>{' '}
                        <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                          {empDetail.externalId || empDetail._id}
                        </span>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Team UUID:</span>{' '}
                        <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                          {empDetail.teamId || 'Core Internal'}
                        </span>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Source Dataset:</span>{' '}
                        <span style={{ fontWeight: 600 }}>
                          {empDetail.sourceDataset || 'Pre-existing Database'}
                        </span>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-muted)' }}>Created Date:</span>{' '}
                        <span style={{ fontWeight: 600 }}>
                          {empDetail.createdAt ? new Date(empDetail.createdAt).toLocaleDateString() : 'N/A'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Recent Work Declarations */}
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)', marginBottom: 8 }}>
                      Recent Logged Work Declarations ({empDetail.recentDeclarations?.length || 0}):
                    </div>
                    {empDetail.recentDeclarations && empDetail.recentDeclarations.length > 0 ? (
                      <div className="data-table-wrap" style={{ maxHeight: 200, overflowY: 'auto' }}>
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Task Reference</th>
                              <th>Duration</th>
                              <th>Date</th>
                              <th>Bot Source</th>
                            </tr>
                          </thead>
                          <tbody>
                            {empDetail.recentDeclarations.map((d) => (
                              <tr key={d.id}>
                                <td style={{ fontFamily: 'monospace', fontSize: 11 }}>
                                  {d.taskId ? `Task ${d.taskId.slice(0, 8)}...` : 'General Task'}
                                </td>
                                <td style={{ fontWeight: 700, color: '#2563eb' }}>
                                  {d.durationHours} hrs
                                </td>
                                <td style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                  {d.date}
                                </td>
                                <td>
                                  <span className="badge-historical">
                                    {(d.source || 'bot').toUpperCase()}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ padding: 14, background: 'var(--bg-elevated)', borderRadius: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                        No declaration history recorded in this profile.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button className="btn-secondary" onClick={handleCloseProfile}>
                Close Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EmployeeList;
