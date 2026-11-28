document.addEventListener('DOMContentLoaded', async () => {
  const currentDomainEl = document.getElementById('currentDomain');
  const empNameEl = document.getElementById('empName');
  const empEmailEl = document.getElementById('empEmail');
  const consentToggle = document.getElementById('consentToggle');
  const statusBadge = document.getElementById('statusBadge');
  const openPortalBtn = document.getElementById('openPortalBtn');

  // Query current active tab
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs && tabs[0] && tabs[0].url) {
      try {
        const u = new URL(tabs[0].url);
        currentDomainEl.textContent = u.hostname.replace(/^www\./, '');
      } catch (e) {
        currentDomainEl.textContent = 'internal / browser';
      }
    }
  });

  // Load stored employee config
  chrome.storage.local.get(['employeeName', 'employeeEmail', 'monitoringConsent'], (res) => {
    if (res.employeeName) empNameEl.textContent = res.employeeName;
    if (res.employeeEmail) empEmailEl.textContent = res.employeeEmail;
    
    const isConsented = res.monitoringConsent !== false;
    consentToggle.checked = isConsented;
    updateStatusBadge(isConsented);
  });

  function updateStatusBadge(active) {
    if (active) {
      statusBadge.className = 'status-badge status-active';
      statusBadge.innerHTML = '<span>●</span> <span>MONITORING ACTIVE</span>';
    } else {
      statusBadge.className = 'status-badge status-paused';
      statusBadge.innerHTML = '<span>○</span> <span>MONITORING PAUSED</span>';
    }
  }

  consentToggle.addEventListener('change', (e) => {
    const active = e.target.checked;
    chrome.storage.local.set({ monitoringConsent: active });
    updateStatusBadge(active);
  });

  openPortalBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: 'http://localhost:3000/website-activity' });
  });
});

