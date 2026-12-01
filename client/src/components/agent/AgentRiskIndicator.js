import React from 'react';

const RISK_STYLES = {
  low: { bg: '#dcfce7', color: '#166534', label: 'Low Risk' },
  medium: { bg: '#fef9c3', color: '#854d0e', label: 'Medium Risk' },
  high: { bg: '#fee2e2', color: '#991b1b', label: 'High Risk' },
  critical: { bg: '#7f1d1d', color: '#ffffff', label: 'Critical Risk' }
};

const AgentRiskIndicator = ({ level = 'medium' }) => {
  const key = String(level || 'medium').toLowerCase();
  const style = RISK_STYLES[key] || RISK_STYLES.medium;
  return (
    <span
      className="badge"
      style={{
        backgroundColor: style.bg,
        color: style.color,
        padding: '3px 10px',
        borderRadius: '12px',
        fontSize: '12px',
        fontWeight: 600
      }}
    >
      {style.label}
    </span>
  );
};

export default AgentRiskIndicator;
