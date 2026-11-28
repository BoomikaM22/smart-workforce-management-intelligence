import React from 'react';

const Profile = () => {
  const user = JSON.parse(localStorage.getItem('emp_user') || '{}');
  const name = user.name || 'Admin User';
  const email = user.email || 'admin@empmonitor.com';
  const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div style={{ maxWidth:560, margin:'0 auto' }}>
      <div className="card" style={{ textAlign:'center', marginBottom:16 }}>
        <div style={{
          width:80, height:80, borderRadius:20, background:'var(--blue-500)',
          display:'flex', alignItems:'center', justifyContent:'center',
          fontSize:28, fontWeight:800, color:'#fff', margin:'0 auto 16px',
          fontFamily:'var(--font-display)',
          boxShadow:'0 10px 30px rgba(26,115,232,0.35)',
        }}>
          {initials}
        </div>
        <div style={{ fontFamily:'var(--font-display)', fontSize:22, fontWeight:800, color:'var(--text-primary)' }}>
          {name}
        </div>
        <div style={{ color:'var(--text-muted)', fontSize:13, marginTop:4 }}>
          {email}
        </div>
        <div style={{ marginTop:10 }}>
          <span style={{ background:'rgba(26,115,232,0.15)', color:'var(--blue-300)', padding:'4px 12px', borderRadius:20, fontSize:11, fontFamily:'var(--font-display)', fontWeight:600, letterSpacing:1 }}>
            ADMINISTRATOR
          </span>
        </div>
      </div>

      <div className="card">
        <div className="card-title">⚙ Account Details</div>
        {[
          { label:'Full Name',   val: name,                  icon:'👤' },
          { label:'Email',       val: email,                 icon:'📧' },
          { label:'Role',        val: 'Administrator',       icon:'🔐' },
          { label:'Last Login',  val: new Date().toLocaleString('en-IN'), icon:'🕐' },
          { label:'System',      val: 'EmpMonitor v2.0',     icon:'📡' },
        ].map(item => (
          <div key={item.label} style={{ display:'flex', alignItems:'center', gap:14, padding:'12px 0', borderBottom:'1px solid var(--border)' }}>
            <span style={{ fontSize:16, width:24, textAlign:'center' }}>{item.icon}</span>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:10, color:'var(--text-muted)', letterSpacing:1.5, textTransform:'uppercase', fontFamily:'var(--font-display)', fontWeight:600, marginBottom:2 }}>
                {item.label}
              </div>
              <div style={{ fontSize:13, color:'var(--text-primary)' }}>{item.val}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default Profile;