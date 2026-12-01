import React from 'react';

const AgentToolActivity = ({ toolsUsed = [], loading = false }) => {
  if (!loading && (!toolsUsed || toolsUsed.length === 0)) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', marginTop: '8px' }}>
      <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600 }}>
        {loading ? 'Executing authorized tools...' : 'Tools Invoked:'}
      </span>
      {toolsUsed.map((tool) => (
        <span
          key={tool}
          className="badge"
          style={{
            backgroundColor: '#eef2ff',
            color: '#3730a3',
            fontSize: '11px',
            padding: '2px 8px',
            borderRadius: '10px',
            fontFamily: 'monospace'
          }}
        >
          {tool}
        </span>
      ))}
    </div>
  );
};

export default AgentToolActivity;
