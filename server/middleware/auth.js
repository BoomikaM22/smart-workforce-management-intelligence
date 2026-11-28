const jwt      = require('jsonwebtoken');
const Employee = require('../models/Employee');

exports.protect = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token)
    return res.status(401).json({ message: 'Not authorised. No token provided.' });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await Employee.findById(decoded.id).select('-password');
    if (!req.user) return res.status(401).json({ message: 'User not found.' });
    if (req.user.status === 'inactive' || req.user.status === 'disabled' || req.user.status === 'terminated') {
      return res.status(403).json({ message: 'Account is deactivated or disabled. Please contact an administrator.' });
    }
    next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }
};

exports.adminOnly = (req, res, next) => {
  if (!req.user?.isAdmin)
    return res.status(403).json({ message: 'Admin access required.' });
  next();
};