import React from 'react';

const TONE_COLORS = {
  blue: '#2563eb',
  green: '#059669',
  amber: '#d97706',
  red: '#dc2626',
  purple: '#7c3aed',
  slate: '#334155',
};

const StatCard = ({ label, value, subtitle, tone = 'blue' }) => {
  const color = TONE_COLORS[tone] || TONE_COLORS.blue;
  return (
    <div className="ds-card" role="region" aria-label={label}>
      <div className="ds-stat-label">{label}</div>
      <div className="ds-stat-value" style={{ color }}>
        {typeof value === 'number' ? value.toLocaleString() : value}
      </div>
      {subtitle && <div className="ds-stat-sub">{subtitle}</div>}
    </div>
  );
};

export default StatCard;
