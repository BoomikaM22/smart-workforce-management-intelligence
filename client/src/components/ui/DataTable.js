import React from 'react';

const DataTable = ({ columns = [], rows = [], emptyMessage = 'No records available.', caption }) => {
  if (!rows || rows.length === 0) {
    return (
      <div style={{ padding: '20px 12px', textAlign: 'center', fontSize: 13, color: 'var(--text-muted, #64748b)' }}>
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="ds-table-wrap">
      <table className="ds-table" aria-label={caption || 'Data table'}>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col" style={col.align ? { textAlign: col.align } : undefined}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr key={row._id || row.id || idx}>
              {columns.map((col) => (
                <td key={col.key} style={col.align ? { textAlign: col.align } : undefined}>
                  {col.render ? col.render(row) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default DataTable;
