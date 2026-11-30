const jwt      = require('jsonwebtoken');
const Employee = require('../models/Employee');
const { verifyToken } = require('../config/jwtConfig');

const isManager = (user) => {
  if (!user || !user.role) return false;
  const r = String(user.role).trim().toLowerCase();
  return r === 'manager' || r === 'department manager' || r === 'team lead';
};

const isAdmin = (user) => {
  if (!user) return false;
  if (user.isAdmin === true) return true;
  const r = user.role ? String(user.role).trim().toLowerCase() : '';
  return r === 'admin' || r === 'system administrator';
};

exports.isManager = isManager;
exports.isAdmin = isAdmin;

exports.protect = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token)
    return res.status(401).json({ success: false, message: 'Not authorised. No token provided.' });

  try {
    const decoded = verifyToken(token);
    req.user = await Employee.findById(decoded.id).select('-password');
    if (!req.user) return res.status(401).json({ success: false, message: 'User not found.' });
    if (req.user.status === 'disabled' || req.user.status === 'terminated') {
      return res.status(403).json({ success: false, message: 'Account is deactivated or disabled. Please contact an administrator.' });
    }
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired token.' });
  }
};

exports.adminOnly = (req, res, next) => {
  if (!isAdmin(req.user))
    return res.status(403).json({ success: false, message: 'Admin access required.' });
  next();
};

exports.managerOnly = (req, res, next) => {
  if (!isManager(req.user)) {
    return res.status(403).json({ success: false, message: 'Department Manager access required.' });
  }
  next();
};

exports.managerOrAdmin = (req, res, next) => {
  if (!isAdmin(req.user) && !isManager(req.user)) {
    return res.status(403).json({ success: false, message: 'Manager or Administrator access required.' });
  }
  next();
};