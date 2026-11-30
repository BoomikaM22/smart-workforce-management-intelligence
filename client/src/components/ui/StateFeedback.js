import React from 'react';

export const LoadingState = ({ message = 'Loading live workforce data...' }) => (
  <div className="ds-card" role="status" aria-live="polite" style={{ textAlign: 'center', padding: 36 }}>
    <div style={{ fontSize: 22, marginBottom: 8 }}>⏳</div>
    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary, #0f172a)' }}>{message}</div>
  </div>
);

export const ErrorState = ({ message = 'Unable to load data.', onRetry }) => (
  <div
    className="ds-card"
    role="alert"
    style={{
      borderColor: '#fecaca',
      background: '#fef2f2',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
      flexWrap: 'wrap'
    }}
  >
    <div style={{ fontSize: 13, color: '#991b1b', fontWeight: 600 }}>⚠ {message}</div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="ds-btn"
        style={{
          padding: '7px 14px',
          borderRadius: 6,
          border: '1px solid #dc2626',
          background: '#ffffff',
          color: '#dc2626',
          fontWeight: 700,
          fontSize: 12,
          cursor: 'pointer'
        }}
      >
        Retry
      </button>
    )}
  </div>
);

export const EmptyState = ({ message = 'No records available for the current selection.' }) => (
  <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: 13, color: 'var(--text-muted, #64748b)' }}>
    {message}
  </div>
);
