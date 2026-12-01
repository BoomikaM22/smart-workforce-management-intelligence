import { postMonitoringEvent } from './api';

const SESSION_KEY = 'swmi_activity_session_id';

function getSessionId() {
  let sid = sessionStorage.getItem(SESSION_KEY);
  if (!sid) {
    sid = `SES-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(SESSION_KEY, sid);
  }
  return sid;
}

function makeEventId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function startBrowserActivityTracker() {
  const token = localStorage.getItem('emp_token');
  if (!token) return () => {};

  const sessionId = getSessionId();
  const apiBase = process.env.REACT_APP_API_URL || 'http://localhost:5001/api';

  const sendEvent = (eventType, extra = {}) => {
    if (!localStorage.getItem('emp_token')) return;
    postMonitoringEvent({
      eventId: makeEventId(eventType),
      sessionId,
      eventType,
      visibilityState: document.visibilityState || 'unknown',
      windowFocused: document.hasFocus(),
      clientTimestamp: new Date().toISOString(),
      ...extra
    }).catch(() => {
      // Non-blocking telemetry
    });
  };

  const onVisibilityChange = () => {
    const type = document.visibilityState === 'hidden' ? 'visibility_hidden' : 'visibility_visible';
    sendEvent(type);
  };

  const onBlur = () => sendEvent('window_blur');
  const onFocus = () => sendEvent('window_focus');
  const onOnline = () => sendEvent('network_online');
  const onOffline = () => sendEvent('network_offline');

  const onPageExit = () => {
    const currentToken = localStorage.getItem('emp_token');
    if (!currentToken) return;
    try {
      fetch(`${apiBase}/monitoring/events`, {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${currentToken}`
        },
        body: JSON.stringify({
          eventId: makeEventId('page_exit'),
          sessionId,
          eventType: 'page_exit',
          visibilityState: document.visibilityState || 'hidden',
          windowFocused: false,
          clientTimestamp: new Date().toISOString()
        })
      });
    } catch {
      // Best-effort exit
    }
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  window.addEventListener('pagehide', onPageExit);

  // Initial heartbeat + 30s interval
  sendEvent('heartbeat');
  const hbTimer = setInterval(() => sendEvent('heartbeat'), 30000);

  return () => {
    clearInterval(hbTimer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    window.removeEventListener('pagehide', onPageExit);
  };
}
