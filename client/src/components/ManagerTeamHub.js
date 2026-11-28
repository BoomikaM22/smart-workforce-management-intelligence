import React from 'react';

const getStatusBadge = (status) => {
  switch (status) {
    case 'active':
      return { label: 'Active at Work', color: '#059669', bg: '#ecfdf5', border: '#a7f3d0' };
    case 'on-break':
      return { label: 'On Break', color: '#d97706', bg: '#fffbeb', border: '#fde68a' };
    case 'checked-out':
      return { label: 'Checked Out', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' };
    default:
      return { label: 'Offline', color: '#64748b', bg: '#f1f5f9', border: '#e2e8f0' };
  }
};

const getInitials = (name) => {
  if (!name) return 'TM';
  return name
    .split(' ')
    .map(n => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
};

const ManagerTeamHub = ({ teamMembers = [], department = '' }) => {
  if (!teamMembers || teamMembers.length === 0) {
    return (
      <div style={{
        background: '#ffffff',
        borderRadius: 12,
        padding: '32px 24px',
        textAlign: 'center',
        border: '1px solid #e2e8f0'
      }}>
        <div style={{ fontSize: 32, marginBottom: 8 }}>👥</div>
        <h4 style={{ margin: '0 0 6px', color: '#0f172a', fontWeight: 600 }}>No Team Members Found</h4>
        <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>
          There are currently no active operational team members assigned to {department}.
        </p>
      </div>
    );
  }

  return (
    <div style={{
      background: '#ffffff',
      borderRadius: 12,
      border: '1px solid #e2e8f0',
      overflow: 'hidden'
    }}>
      <div style={{
        padding: '16px 20px',
        borderBottom: '1px solid #e2e8f0',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: '#f8fafc'
      }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
            Department Team Roster ({teamMembers.length})
          </h3>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
            Direct subordinates within {department} department
          </p>
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              <th style={{ padding: '12px 20px', fontWeight: 600 }}>Team Member</th>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Live Status</th>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Check-In Time</th>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Working Time</th>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Productivity</th>
              <th style={{ padding: '12px 20px', fontWeight: 600 }}>Active Tasks</th>
            </tr>
          </thead>
          <tbody>
            {teamMembers.map((member) => {
              const badge = getStatusBadge(member.liveStatus);
              const workingHours = member.workingMinutes ? (member.workingMinutes / 60).toFixed(1) : '0.0';
              const formattedCheckIn = member.checkInTime ? new Date(member.checkInTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '—';

              return (
                <tr key={member.id} style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s' }}>
                  <td style={{ padding: '14px 20px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{
                        width: 36,
                        height: 36,
                        borderRadius: '50%',
                        background: '#eff6ff',
                        color: '#2563eb',
                        fontWeight: 700,
                        fontSize: 13,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: '1px solid #dbeafe',
                        flexShrink: 0
                      }}>
                        {getInitials(member.name)}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{member.name}</div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>{member.role || 'Staff Member'}</div>
                      </div>
                    </div>
                  </td>

                  <td style={{ padding: '14px 16px' }}>
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '3px 10px',
                      borderRadius: 12,
                      color: badge.color,
                      background: badge.bg,
                      border: `1px solid ${badge.border}`
                    }}>
                      <span style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: badge.color
                      }} />
                      {badge.label}
                    </span>
                  </td>

                  <td style={{ padding: '14px 16px', color: '#334155', fontWeight: 500 }}>
                    {formattedCheckIn}
                  </td>

                  <td style={{ padding: '14px 16px', color: '#334155' }}>
                    <span style={{ fontWeight: 600 }}>{workingHours}</span> hrs
                  </td>

                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{
                        width: 60,
                        height: 6,
                        background: '#e2e8f0',
                        borderRadius: 3,
                        overflow: 'hidden'
                      }}>
                        <div style={{
                          width: `${Math.min(100, Math.max(0, member.productivityScore || 0))}%`,
                          height: '100%',
                          background: member.productivityScore >= 75 ? '#059669' : member.productivityScore >= 50 ? '#2563eb' : '#d97706',
                          borderRadius: 3
                        }} />
                      </div>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#0f172a' }}>
                        {member.productivityScore || 0}%
                      </span>
                    </div>
                  </td>

                  <td style={{ padding: '14px 20px' }}>
                    <span style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: member.activeTasks > 0 ? '#2563eb' : '#64748b',
                      background: member.activeTasks > 0 ? '#eff6ff' : '#f8fafc',
                      padding: '2px 8px',
                      borderRadius: 6,
                      border: '1px solid #e2e8f0'
                    }}>
                      {member.activeTasks || 0} active ({member.completedTasks || 0} done)
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ManagerTeamHub;
