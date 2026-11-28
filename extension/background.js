// EmpMonitor Browser Extension — Background Service Worker
// Privacy Standard: Collects ONLY domain, timestamps, category, and event type.
// NEVER captures keystrokes, form inputs, passwords, messages, or page content.

const API_BASE = 'http://localhost:5001/api';

let currentSession = {
  domain: null,
  startedAt: null,
  tabId: null
};

// Helper: extract clean hostname
function extractDomain(url) {
  try {
    if (!url || !url.startsWith('http')) return null;
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch (e) {
    return null;
  }
}

// Send event to EmpMonitor server
async function sendActivityEvent(eventType, domain, durationSeconds, startedAt, endedAt) {
  try {
    const config = await chrome.storage.local.get(['token', 'employeeId', 'employeeName', 'employeeEmail', 'monitoringConsent']);
    
    // Check employee consent (Condition 1 & 11)
    if (!config.monitoringConsent) {
      console.log('EmpMonitor: Monitoring paused or consent not granted by employee.');
      return;
    }

    const payload = {
      employeeId: config.employeeId || null,
      employeeName: config.employeeName || 'Active Employee',
      employeeEmail: config.employeeEmail || null,
      domain: domain,
      eventType: eventType,
      durationSeconds: durationSeconds || 0,
      startedAt: startedAt ? new Date(startedAt).toISOString() : new Date().toISOString(),
      endedAt: endedAt ? new Date(endedAt).toISOString() : new Date().toISOString(),
      monitoringSource: 'browser_extension',
      monitoringConsent: true
    };

    const headers = { 'Content-Type': 'application/json' };
    if (config.token) {
      headers['Authorization'] = `Bearer ${config.token}`;
    }

    await fetch(`${API_BASE}/website-activity/events`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload)
    });
  } catch (err) {
    console.warn('EmpMonitor telemetry sync notice:', err.message);
  }
}

// Handle tab switch
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const now = Date.now();

    // Close out previous domain session
    if (currentSession.domain && currentSession.startedAt) {
      const durSec = Math.max(1, Math.round((now - currentSession.startedAt) / 1000));
      await sendActivityEvent('tab_switch_away', currentSession.domain, durSec, currentSession.startedAt, now);
    }

    // Inspect newly focused tab
    const tab = await chrome.tabs.get(activeInfo.tabId);
    const domain = extractDomain(tab.url);

    if (domain) {
      currentSession = {
        domain: domain,
        startedAt: now,
        tabId: activeInfo.tabId
      };
      await sendActivityEvent('tab_switch_back', domain, 0, now, now);
      await chrome.storage.local.set({ currentDomain: domain, currentSessionStart: now });
    } else {
      currentSession = { domain: null, startedAt: null, tabId: null };
      await chrome.storage.local.set({ currentDomain: 'internal/browser', currentSessionStart: now });
    }
  } catch (err) {
    // Ignore non-http internal tabs (e.g. chrome://)
  }
});

// Handle URL updates in active tab
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.url && tab.active) {
    const now = Date.now();
    const newDomain = extractDomain(changeInfo.url);

    if (currentSession.domain && currentSession.domain !== newDomain) {
      const durSec = Math.max(1, Math.round((now - currentSession.startedAt) / 1000));
      await sendActivityEvent('domain_leave', currentSession.domain, durSec, currentSession.startedAt, now);
    }

    if (newDomain) {
      currentSession = { domain: newDomain, startedAt: now, tabId: tabId };
      await chrome.storage.local.set({ currentDomain: newDomain, currentSessionStart: now });
    }
  }
});

