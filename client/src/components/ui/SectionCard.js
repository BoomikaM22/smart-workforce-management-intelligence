import React from 'react';

const SectionCard = ({ title, subtitle, action, children, style = {}, className = '' }) => (
  <section className={`ds-card ds-stagger-item ${className}`.trim()} style={style}>
    {(title || action) && (
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 12,
        marginBottom: 14,
        flexWrap: 'wrap'
      }}>
        <div>
          {title && (
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--text-primary, #0f172a)' }}>
              {title}
            </h2>
          )}
          {subtitle && (
            <div style={{ fontSize: 12, color: 'var(--text-muted, #64748b)', marginTop: 2 }}>
              {subtitle}
            </div>
          )}
        </div>
        {action && <div>{action}</div>}
      </div>
    )}
    {children}
  </section>
);

export default SectionCard;
