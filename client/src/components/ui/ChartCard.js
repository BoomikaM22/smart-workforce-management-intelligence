import React from 'react';
import { ResponsiveContainer } from 'recharts';
import SectionCard from './SectionCard';
import { EmptyState } from './StateFeedback';

const ChartCard = ({ title, subtitle, action, height = 240, hasData = true, emptyMessage, children }) => (
  <SectionCard title={title} subtitle={subtitle} action={action}>
    {hasData ? (
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    ) : (
      <EmptyState message={emptyMessage || 'No chart data available yet.'} />
    )}
  </SectionCard>
);

export default ChartCard;
