import React from 'react';

const BADGE_STYLES = {
  success: { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  warning: { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  danger:  { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  info:    { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  purple:  { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
  neutral: { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' },
};

const StatusBadge = ({ variant = 'neutral', children }) => {
  const s = BADGE_STYLES[variant] || BADGE_STYLES.neutral;
  return (
    <span
      className="ds-badge"
      style={{
        background: s.bg,
        color: s.color,
        border: `1px solid ${s.border}`,
      }}
    >
      {children}
    </span>
  );
};

export default StatusBadge;
