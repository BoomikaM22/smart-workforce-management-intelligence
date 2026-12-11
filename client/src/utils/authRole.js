export function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem('emp_user') || '{}');
  } catch {
    return {};
  }
}

export function isAdminUser(user = getCurrentUser()) {
  if (!user) return false;
  const r = String(user.role || '').trim().toLowerCase();
  return !!user.isAdmin || r === 'admin' || r === 'system administrator';
}

export function isManagerUser(user = getCurrentUser()) {
  if (!user || isAdminUser(user)) return false;
  const r = String(user.role || '').trim().toLowerCase();
  return r === 'manager' || r === 'department manager' || r === 'team lead';
}

export function isManagerOrAdminUser(user = getCurrentUser()) {
  return isAdminUser(user) || isManagerUser(user);
}

export function getHomePath(user = getCurrentUser()) {
  if (isAdminUser(user)) return '/admin/dashboard';
  if (isManagerUser(user)) return '/manager/dashboard';
  return '/dashboard';
}
