import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addEmployee } from '../services/api';

const DEPARTMENTS = ['Engineering','Design','Product','QA','Infra','Marketing','HR','Finance','Sales','Management'];
const ROLES       = ['Manager','Department Manager','Team Lead','Frontend Dev','Backend Dev','Full Stack Dev','UI Designer','UX Designer',
                     'Product Manager','QA Engineer','DevOps','Data Analyst','HR Manager'];

const AddEmployee = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name:'', email:'', phone:'', role:'', designation:'', employeeIdCode:'', department:'',
    salary:'', joiningDate: new Date().toISOString().split('T')[0],
    status:'active',
  });
  const [success, setSuccess] = useState(false);
  const [error,   setError]   = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = e =>
    setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  const handleSubmit = async e => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      await addEmployee(form);
      setSuccess(true);
      setTimeout(() => navigate('/employees'), 1500);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to register employee.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth:640, margin:'0 auto' }}>
      <div className="card">
        <div className="card-title">➕ New Employee Registration</div>

        {success && (
          <div style={{
            background:'var(--green-dim)', border:'1px solid rgba(52,211,153,0.25)',
            borderRadius:8, padding:'12px 16px', fontSize:13, color:'var(--green)', marginBottom:20,
          }}>
            ✅ Employee added successfully! Redirecting...
          </div>
        )}

        {error && (
          <div style={{
            background:'var(--red-dim)', border:'1px solid rgba(248,113,113,0.25)',
            borderRadius:8, padding:'12px 16px', fontSize:13, color:'var(--red)', marginBottom:20,
          }}>
            ⚠ {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input className="form-input" name="name" placeholder="e.g. Rahul Sharma"
                value={form.name} onChange={handleChange} required />
            </div>
            <div className="form-group">
              <label className="form-label">Email Address *</label>
              <input className="form-input" type="email" name="email" placeholder="rahul@company.com"
                value={form.email} onChange={handleChange} required />
            </div>
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Phone Number</label>
              <input className="form-input" name="phone" placeholder="+91 98765 43210"
                value={form.phone} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label className="form-label">Joining Date</label>
              <input className="form-input" type="date" name="joiningDate"
                value={form.joiningDate} onChange={handleChange} />
            </div>
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Role / Designation *</label>
              <select className="form-select" name="role" value={form.role} onChange={handleChange} required>
                <option value="">Select Role</option>
                {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Department *</label>
              <select className="form-select" name="department" value={form.department} onChange={handleChange} required>
                <option value="">Select Department</option>
                {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Salary (₹ / month)</label>
              <input className="form-input" name="salary" type="number" placeholder="e.g. 60000"
                value={form.salary} onChange={handleChange} />
            </div>
            <div className="form-group">
              <label className="form-label">Initial Status</label>
              <select className="form-select" name="status" value={form.status} onChange={handleChange}>
                <option value="active">🟢 Active</option>
                <option value="inactive">🔴 Inactive</option>
              </select>
            </div>
          </div>

          <div style={{ display:'flex', gap:10, marginTop:8 }}>
            <button className="btn-primary" type="submit" disabled={loading} style={{ flex:1 }}>
              {loading ? 'Adding...' : '✅ Add Employee'}
            </button>
            <button className="btn-secondary" type="button" onClick={() => navigate('/employees')}>
              Cancel
            </button>
          </div>
        </form>
      </div>

      {/* Info box */}
      <div style={{
        marginTop:16, padding:'14px 18px',
        background:'rgba(26,115,232,0.05)', border:'1px solid rgba(26,115,232,0.15)',
        borderRadius:10, fontSize:12, color:'var(--text-secondary)', lineHeight:1.7,
      }}>
        <strong style={{ color:'var(--blue-300)', fontFamily:'var(--font-display)', fontSize:10, letterSpacing:1.5, textTransform:'uppercase' }}>
          📌 Note
        </strong>
        <br />
        After adding, the employee will receive login credentials via email. The system will
        auto-track their login time, task activity, and calculate daily productivity scores.
      </div>
    </div>
  );
};

export default AddEmployee;