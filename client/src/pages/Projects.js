import React, { useEffect, useState, useCallback } from 'react';
import { listProjects, createProject, getProjectTasks } from '../services/api';

const Projects = () => {
  const user = JSON.parse(localStorage.getItem('emp_user') || '{}');
  const canCreate = !!user.isAdmin || ['admin', 'manager', 'department manager', 'system administrator'].includes(String(user.role || '').toLowerCase());

  const [projects, setProjects] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [selectedTasks, setSelectedTasks] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const loadProjects = useCallback(async () => {
    try {
      const res = await listProjects({ page, limit: 20, search });
      setProjects(res.data.projects || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to load projects.');
    }
  }, [page, search]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      await createProject({ name: newTitle.trim() });
      setNewTitle('');
      await loadProjects();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to create project.');
    }
  };

  const handleViewTasks = async (projId) => {
    try {
      const res = await getProjectTasks(projId);
      setSelectedTasks(res.data);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to load project tasks.');
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 style={{ margin: 0 }}>Projects ({total.toLocaleString()})</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '14px' }}>
          Historical &amp; active enterprise projects from the working database.
        </p>
      </div>

      {errorMsg && <div className="card" style={{ padding: '12px', marginBottom: '12px', backgroundColor: '#fee2e2', color: '#991b1b' }}>{errorMsg}</div>}

      <div className="card" style={{ padding: '14px', marginBottom: '14px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <input
          type="text"
          className="form-control"
          placeholder="Search projects..."
          value={search}
          onChange={(e) => { setPage(1); setSearch(e.target.value); }}
          style={{ flex: 1, minWidth: '200px', padding: '8px' }}
        />
        {canCreate && (
          <form onSubmit={handleCreate} style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              className="form-control"
              placeholder="New project name..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              style={{ padding: '8px' }}
            />
            <button type="submit" className="btn btn-primary">Create Project</button>
          </form>
        )}
      </div>

      <div className="card" style={{ padding: '16px', overflowX: 'auto' }}>
        <table className="table" style={{ width: '100%', fontSize: '13px' }}>
          <thead>
            <tr>
              <th>Project Name</th>
              <th>Department</th>
              <th>Status</th>
              <th>Source</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p._id}>
                <td><strong>{p.name || p.externalId}</strong></td>
                <td>{p.department || 'General'}</td>
                <td>{p.status || 'active'}</td>
                <td><code>{p.sourceDataset || 'INTERNAL'}</code></td>
                <td>
                  <button type="button" className="btn btn-secondary" style={{ fontSize: '12px', padding: '4px 10px' }} onClick={() => handleViewTasks(p._id)}>
                    View Tasks
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
          <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
          <span style={{ alignSelf: 'center', fontSize: '13px' }}>Page {page}</span>
          <button type="button" className="btn btn-secondary" disabled={projects.length < 20} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      </div>

      {selectedTasks && (
        <div className="card" style={{ padding: '16px', marginTop: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>Tasks for {selectedTasks.project?.name} ({selectedTasks.tasks?.length || 0})</h3>
            <button type="button" className="btn btn-secondary" onClick={() => setSelectedTasks(null)}>Close</button>
          </div>
          {(selectedTasks.tasks || []).map((t) => (
            <div key={t._id} style={{ padding: '6px 0', borderBottom: '1px solid #e2e8f0', fontSize: '13px' }}>
              <strong>{t.title}</strong> — Status: <code>{t.status}</code>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default Projects;
