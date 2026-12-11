import React from 'react';
import AnimatedValue from './AnimatedValue';

const TONE_COLORS = {
  blue: '#2563eb',
  green: '#059669',
  amber: '#d97706',
  red: '#dc2626',
  purple: '#7c3aed',
  slate: '#334155',
};

const TONE_ACCENTS = {
  blue: 'linear-gradient(90deg, #2563eb, #38bdf8)',
  green: 'linear-gradient(90deg, #059669, #34d399)',
  amber: 'linear-gradient(90deg, #d97706, #fbbf24)',
  red: 'linear-gradient(90deg, #dc2626, #fb7185)',
  purple: 'linear-gradient(90deg, #7c3aed, #a78bfa)',
  slate: 'linear-gradient(90deg, #334155, #94a3b8)',
};

const StatCard = ({ label, value, subtitle, tone = 'blue', icon, index = 0 }) => {
  const color = TONE_COLORS[tone] || TONE_COLORS.blue;
  const accent = TONE_ACCENTS[tone] || TONE_ACCENTS.blue;
  return (
    <div
      className="ds-card ds-card-interactive ds-stagger-item"
      role="region"
      aria-label={label}
      style={{ '--stagger-idx': index, '--card-accent': accent, cursor: 'default' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div className="ds-stat-label">{label}</div>
        {icon && (
          <span
            className="ds-card-icon"
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: `${color}14`,
              color,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 15
            }}
          >
            {icon}
          </span>
        )}
      </div>
      <div className="ds-stat-value" style={{ color }}>
        <AnimatedValue value={value} />
      </div>
      {subtitle && <div className="ds-stat-sub">{subtitle}</div>}
    </div>
  );
};

export default StatCard;
