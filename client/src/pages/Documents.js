import React, { useEffect, useState, useCallback } from 'react';
import {
  listWorkDocuments,
  createWorkDocument,
  uploadDocumentVersion,
  requestDocumentAccess,
  listDocumentAccessRequests,
  approveDocumentRequest,
  rejectDocumentRequest,
  revokeDocumentRequest,
  downloadWorkDocument
} from '../services/api';
import { getCurrentUser, isManagerOrAdminUser } from '../utils/authRole';
import { IconCheck, IconClock, IconLock } from '../components/AttendanceIcons';

const Documents = () => {
  const user = getCurrentUser();
  const isAdminOrMgr = isManagerOrAdminUser(user);

  const [docs, setDocs] = useState([]);
  const [requests, setRequests] = useState([]);
  const [search, setSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState('all');

  const [title, setTitle] = useState('');
  const [fileName, setFileName] = useState('');
  const [contentBase64, setContentBase64] = useState(null);
  const [mimeType, setMimeType] = useState('application/pdf');
  const [visibility, setVisibility] = useState('department');

  const [selectedDoc, setSelectedDoc] = useState(null);
  const [verFileName, setVerFileName] = useState('');
  const [verBase64, setVerBase64] = useState(null);
  const [expiryDates, setExpiryDates] = useState({});
  const [requestReason, setRequestReason] = useState('Required for project deliverable');

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [dRes, rRes] = await Promise.all([listWorkDocuments(), listDocumentAccessRequests()]);
      setDocs(dRes.data.documents || []);
      setRequests(rRes.data.requests || []);
    } catch (e) {
      setErr(e.response?.data?.message || 'Failed to load documents.');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setMimeType(file.type || 'application/octet-stream');
    const reader = new FileReader();
    reader.onload = () => setContentBase64(reader.result);
    reader.readAsDataURL(file);
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await createWorkDocument({ title, fileName, mimeType, visibility, contentBase64 });
      setTitle('');
      setFileName('');
      setContentBase64(null);
      setMsg('Document uploaded & stored securely.');
      await loadAll();
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Failed to upload document.');
    }
  };

  const handleUploadNewVersion = async (e) => {
    e.preventDefault();
    if (!selectedDoc || !verFileName) return;
    setErr('');
    try {
      await uploadDocumentVersion(selectedDoc.docId, { fileName: verFileName, contentBase64: verBase64 });
      setMsg(`New version uploaded for ${selectedDoc.title}.`);
      setVerFileName('');
      setVerBase64(null);
      setSelectedDoc(null);
      await loadAll();
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Version upload failed.');
    }
  };

  const handleDownload = async (doc) => {
    setErr('');
    try {
      const res = await downloadWorkDocument(doc.docId);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Download unauthorized or unavailable.');
    }
  };

  const handleRequest = async (docId) => {
    setErr('');
    setMsg('');
    try {
      await requestDocumentAccess(docId, { reason: requestReason.trim() || 'Project deliverable access' });
      setMsg('Access request submitted. Awaiting manager approval.');
      await loadAll();
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Request failed.');
    }
  };

  const handleReview = async (reqId, action) => {
    try {
      const expiresAt = expiryDates[reqId] || undefined;
      if (action === 'approve') await approveDocumentRequest(reqId, { expiresAt });
      else if (action === 'reject') await rejectDocumentRequest(reqId, {});
      else await revokeDocumentRequest(reqId, {});
      setMsg(`Request ${reqId} ${action}d.`);
      await loadAll();
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Review failed.');
    }
  };

  const filteredDocs = docs.filter(d => {
    if (visibilityFilter !== 'all' && d.visibility !== visibilityFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        String(d.title || '').toLowerCase().includes(q) ||
        String(d.fileName || '').toLowerCase().includes(q) ||
        String(d.docId || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 style={{ margin: 0 }}>Work Documents &amp; Access Governance</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: 13 }}>
          Department-scoped secure storage, version tracking, and authorized access approval workflow
        </p>
      </div>

      {err && <div className="card" style={{ padding: '12px', marginBottom: '12px', backgroundColor: '#fee2e2', color: '#991b1b' }}>{err}</div>}
      {msg && <div className="card" style={{ padding: '12px', marginBottom: '12px', backgroundColor: '#dcfce7', color: '#166534' }}>{msg}</div>}

      <div className="card" style={{ padding: '14px', marginBottom: '16px' }}>
        <form onSubmit={handleUpload} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input className="form-control" placeholder="Document Title" value={title} onChange={(e) => setTitle(e.target.value)} required style={{ flex: 1, minWidth: '160px', padding: '8px' }} />
          <input type="file" onChange={handleFilePick} style={{ fontSize: '12px' }} />
          <input className="form-control" placeholder="Filename (e.g. spec.pdf)" value={fileName} onChange={(e) => setFileName(e.target.value)} required style={{ flex: 1, minWidth: '150px', padding: '8px' }} />
          <select className="form-control" value={visibility} onChange={(e) => setVisibility(e.target.value)} style={{ padding: '8px' }}>
            <option value="department">Department</option>
            <option value="private">Private</option>
            <option value="organization">Organization</option>
          </select>
          <button type="submit" className="btn btn-primary">Upload Document</button>
        </form>
      </div>

      <div className="card" style={{ padding: '16px', marginBottom: '16px', overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>Document Repository ({filteredDocs.length})</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {isAdminOrMgr
                ? 'Private documents require employee access requests and your approval before employees can download them.'
                : 'Restricted documents require manager approval before download access is unlocked.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {!isAdminOrMgr && (
              <input
                className="form-input"
                placeholder="Request reason (optional)..."
                value={requestReason}
                onChange={(e) => setRequestReason(e.target.value)}
                style={{ width: 220, padding: '6px 10px', fontSize: 12.5 }}
                aria-label="Default access request reason"
              />
            )}
            <input
              className="form-input"
              placeholder="Search title, ID, filename..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: 200, padding: '6px 10px', fontSize: 12.5 }}
            />
            <select
              className="form-input"
              value={visibilityFilter}
              onChange={(e) => setVisibilityFilter(e.target.value)}
              style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}
            >
              <option value="all">All Visibility</option>
              <option value="department">Department</option>
              <option value="private">Private</option>
              <option value="organization">Organization</option>
            </select>
          </div>
        </div>

        <table className="table" style={{ width: '100%', fontSize: '13px' }}>
          <thead>
            <tr>
              <th>Doc ID</th>
              <th>Title</th>
              <th>File (Ver)</th>
              <th>Owner</th>
              <th>Department</th>
              <th>Visibility</th>
              <th>Access</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredDocs.length === 0 ? (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>No documents found.</td></tr>
            ) : filteredDocs.map((d) => {
              const hasAccess = d.hasAccess !== false;
              const isPending = d.myRequestStatus === 'PENDING';
              return (
                <tr key={d.docId}>
                  <td><code>{d.docId}</code></td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{d.title}</div>
                    {d.description && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>{d.description}</div>
                    )}
                  </td>
                  <td>{d.fileName} (v{d.version || 1})</td>
                  <td>{d.uploadedBy?.name || 'Manager'}</td>
                  <td>{d.department}</td>
                  <td>
                    <span className="ds-badge" style={{
                      background: d.visibility === 'private' ? '#fef2f2' : '#eff6ff',
                      color: d.visibility === 'private' ? '#b91c1c' : '#1d4ed8',
                      textTransform: 'capitalize'
                    }}>
                      {d.visibility}
                    </span>
                  </td>
                  <td>
                    {hasAccess ? (
                      <span className="ds-badge" style={{ background: '#ecfdf5', color: '#047857' }}>
                        <IconCheck size={12} color="#047857" />
                        <span>Authorized</span>
                      </span>
                    ) : isPending ? (
                      <span className="ds-badge" style={{ background: '#fffbeb', color: '#b45309' }}>
                        <IconClock size={12} color="#b45309" />
                        <span>Pending Approval</span>
                      </span>
                    ) : (
                      <span className="ds-badge" style={{ background: '#f1f5f9', color: '#475569' }}>
                        <IconLock size={12} color="#475569" />
                        <span>Request Required</span>
                      </span>
                    )}
                  </td>
                  <td style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {hasAccess ? (
                      <>
                        <button type="button" className="btn btn-primary" style={{ fontSize: '12px', padding: '4px 10px' }} onClick={() => handleDownload(d)}>
                          Download
                        </button>
                        <button type="button" className="btn btn-secondary" style={{ fontSize: '12px', padding: '4px 10px' }} onClick={() => setSelectedDoc(d)}>
                          Metadata
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={isPending}
                        style={{ fontSize: '12px', padding: '4px 10px', opacity: isPending ? 0.65 : 1 }}
                        onClick={() => handleRequest(d.docId)}
                      >
                        {isPending ? 'Requested (Pending)' : 'Request Access'}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ padding: '16px', overflowX: 'auto' }}>
        <h3 style={{ marginTop: 0 }}>Document Access Requests ({requests.length})</h3>
        <table className="table" style={{ width: '100%', fontSize: '13px' }}>
          <thead>
            <tr>
              <th>Request ID</th>
              <th>Document</th>
              <th>Requested By</th>
              <th>Reason</th>
              <th>Status</th>
              {isAdminOrMgr && <th>Access Expiry &amp; Actions</th>}
            </tr>
          </thead>
          <tbody>
            {requests.length === 0 ? (
              <tr><td colSpan={isAdminOrMgr ? 6 : 5} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No access requests recorded.</td></tr>
            ) : requests.map((r) => (
              <tr key={r.requestId}>
                <td><code>{r.requestId}</code></td>
                <td>{r.document?.title || r.document?.docId}</td>
                <td>{r.requestedBy?.name}</td>
                <td>{r.reason || '—'}</td>
                <td><strong>{r.status}</strong></td>
                {isAdminOrMgr && (
                  <td style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                    {r.status === 'PENDING' && (
                      <>
                        <input
                          type="date"
                          className="form-input"
                          title="Optional expiry date"
                          value={expiryDates[r.requestId] || ''}
                          onChange={(e) => setExpiryDates(prev => ({ ...prev, [r.requestId]: e.target.value }))}
                          style={{ width: 'auto', padding: '3px 6px', fontSize: 11 }}
                        />
                        <button type="button" className="btn btn-primary" style={{ fontSize: '12px', padding: '3px 8px' }} onClick={() => handleReview(r.requestId, 'approve')}>Approve</button>
                        <button type="button" className="btn btn-secondary" style={{ fontSize: '12px', padding: '3px 8px' }} onClick={() => handleReview(r.requestId, 'reject')}>Reject</button>
                      </>
                    )}
                    {r.status === 'APPROVED' && (
                      <button type="button" className="btn btn-secondary" style={{ fontSize: '12px', padding: '3px 8px' }} onClick={() => handleReview(r.requestId, 'revoke')}>Revoke</button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Document Metadata & Versioning Modal */}
      {selectedDoc && (
        <div className="modal-overlay" onClick={() => setSelectedDoc(null)}>
          <div className="modal-content" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Document Metadata — {selectedDoc.title}</div>
              <button className="modal-close" onClick={() => setSelectedDoc(null)}>✕</button>
            </div>
            <div className="modal-body" style={{ fontSize: 13 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
                <div><strong>Doc ID:</strong> <code>{selectedDoc.docId}</code></div>
                <div><strong>Version:</strong> v{selectedDoc.version || 1}</div>
                <div><strong>MIME Type:</strong> {selectedDoc.mimeType}</div>
                <div><strong>Size:</strong> {selectedDoc.sizeBytes ? `${(selectedDoc.sizeBytes / 1024).toFixed(1)} KB` : 'Metadata only'}</div>
                <div><strong>Department:</strong> {selectedDoc.department}</div>
                <div><strong>Visibility:</strong> {selectedDoc.visibility}</div>
              </div>
              {String(selectedDoc.uploadedBy?._id || selectedDoc.uploadedBy) === String(user.id || user._id) && (
                <form onSubmit={handleUploadNewVersion} style={{ background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid var(--border)' }}>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>Upload New Version</div>
                  <input
                    type="file"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setVerFileName(f.name);
                      const reader = new FileReader();
                      reader.onload = () => setVerBase64(reader.result);
                      reader.readAsDataURL(f);
                    }}
                    style={{ marginBottom: 8 }}
                  />
                  <input className="form-input" placeholder="New filename..." value={verFileName} onChange={e => setVerFileName(e.target.value)} required style={{ marginBottom: 8 }} />
                  <button type="submit" className="btn-primary">Upload Version</button>
                </form>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn-secondary" onClick={() => setSelectedDoc(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Documents;
