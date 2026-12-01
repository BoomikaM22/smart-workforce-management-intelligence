function hasUnsafeOperators(obj) {
  if (!obj || typeof obj !== 'object') return false;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) return true;
    if (hasUnsafeOperators(obj[key])) return true;
  }
  return false;
}

function validateChatRequest(req, res, next) {
  if (hasUnsafeOperators(req.body)) {
    return res.status(400).json({ success: false, message: 'Unsafe operator detected in request body.' });
  }
  const { message } = req.body || {};
  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ success: false, message: 'A non-empty string "message" is required.' });
  }
  if (message.trim().length > 1000) {
    return res.status(400).json({ success: false, message: 'Message exceeds maximum length of 1000 characters.' });
  }
  next();
}

function validateProposalIdParam(req, res, next) {
  const { id } = req.params;
  if (!id || !/^PROP-\d+-[A-F0-9]+$/i.test(String(id).trim())) {
    return res.status(400).json({ success: false, message: 'Invalid proposal identifier format.' });
  }
  next();
}

function validateAnalyzeRequest(req, res, next) {
  if (hasUnsafeOperators(req.body)) {
    return res.status(400).json({ success: false, message: 'Unsafe operator detected in request body.' });
  }
  next();
}

module.exports = {
  validateChatRequest,
  validateProposalIdParam,
  validateAnalyzeRequest
};
