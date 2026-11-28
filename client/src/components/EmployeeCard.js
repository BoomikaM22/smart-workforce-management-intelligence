import React from 'react';
import { useNavigate } from 'react-router-dom';

const AVATAR_COLORS = ['#1a73e8','#1557b0','#0f3d8c','#1565c0','#0d47a1','#1976d2','#1e40af','#1d4ed8'];

const scoreColor = (n) => n >= 85 ? 'var(--green)' : n >= 70 ? 'var(--yellow)' : 'var(--red)';

const EmployeeCard = ({ employee, index = 0, onClick }) => {
  const navigate = useNavigate();
  const {
    _id, name, role, department, status,
    productivityScore = 0, tasksAssigned = 0, tasksDone = 0,
    loginTime, avatar,
  } = employee;

  const initials = name
    ? name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
    : '??';

  const avatarBg = AVATAR_COLORS[index % AVATAR_COLORS.length];

  const handleClick = () => {
    if (onClick) return onClick(employee);
    navigate(`/employees/${_id}`);
  };

  return (
    <div className="employee-card" onClick={handleClick}>
      {/* Header */}
      <div className="emp-header">
        <div className="emp-avatar" style={{ background: avatarBg }}>
          {avatar || initials}
        </div>
        <div style={{ flex: 1 }}>
          <div className="emp-name">{name}</div>
          <div className="emp-role">{role} · {department}</div>
        </div>
        <span className={`status-badge status-${status || 'inactive'}`}>
          {status === 'active' ? '🟢' : status === 'break' ? '🟡' : '🔴'}
          {' '}
          {status === 'active' ? 'Active' : status === 'break' ? 'Break' : 'Inactive'}
        </span>
      </div>

      {/* Score bar */}
      <div>
        <div className="flex-between mb-16" style={{ marginBottom: 6 }}>
          <span style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, textTransform: 'uppercase', fontFamily: 'var(--font-display)' }}>
            Productivity
          </span>
          <span className="score-val" style={{ color: scoreColor(productivityScore) }}>
            {productivityScore}%
          </span>
        </div>
        <div className="score-bar-wrap">
          <div
            className="score-bar-fill"
            style={{ width: `${productivityScore}%`, background: scoreColor(productivityScore) }}
          />
        </div>
      </div>

      {/* Task progress */}
      <div style={{ display: 'flex', gap: 16, fontSize: 11, color: 'var(--text-muted)' }}>
        <span>
          Tasks:{' '}
          <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
            {tasksDone}/{tasksAssigned}
          </span>
        </span>
        {loginTime && (
          <span>
            Login:{' '}
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              {loginTime}
            </span>
          </span>
        )}
      </div>
    </div>
  );
};

export default EmployeeCard;