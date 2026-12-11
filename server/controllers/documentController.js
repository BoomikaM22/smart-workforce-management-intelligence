const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const WorkDocument = require('../models/WorkDocument');
const DocumentAccessRequest = require('../models/DocumentAccessRequest');
const NotificationLog = require('../models/NotificationLog');
const { isAdmin, isManager } = require('../middleware/auth');
const { logAuditEvent } = require('../utils/auditLogger');

const PRIVATE_UPLOAD_DIR = path.resolve(__dirname, '../private_uploads');
const ALLOWED_EXTS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.csv', '.png', '.jpg', '.jpeg', '.txt']);
const BLOCKED_EXTS = new Set(['.exe', '.sh', '.js', '.bat', '.cmd', '.ps1', '.php', '.py', '.msi', '.dll']);
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

function validateUploadFile(fileName, contentBase64 = null) {
  const baseName = path.basename(String(fileName || ''));
  const ext = path.extname(baseName).toLowerCase();
  if (!baseName || baseName.includes('..')) {
    const err = new Error('Invalid file name.');
    err.statusCode = 400;
    throw err;
  }
  if (BLOCKED_EXTS.has(ext) || !ALLOWED_EXTS.has(ext)) {
    const err = new Error(`Unsupported or unsafe file extension "${ext || 'none'}". Allowed: ${Array.from(ALLOWED_EXTS).join(', ')}`);
    err.statusCode = 400;
    throw err;
  }
  if (contentBase64) {
    const buf = Buffer.from(String(contentBase64).replace(/^data:[^;]+;base64,/, ''), 'base64');
    if (buf.length > MAX_FILE_BYTES) {
      const err = new Error('File exceeds 5 MB maximum upload size.');
      err.statusCode = 400;
      throw err;
    }
    fs.mkdirSync(PRIVATE_UPLOAD_DIR, { recursive: true });
    const storedName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    const fullPath = path.join(PRIVATE_UPLOAD_DIR, storedName);
    if (!fullPath.startsWith(PRIVATE_UPLOAD_DIR)) {
      const err = new Error('Path traversal blocked.');
      err.statusCode = 400;
      throw err;
    }
    fs.writeFileSync(fullPath, buf, { mode: 0o600 });
    return { baseName, sizeBytes: buf.length, storedName };
  }
  return { baseName, sizeBytes: 0, storedName: null };
}

async function canReadDocument(user, doc) {
  if (isAdmin(user)) return true;
  if (String(doc.uploadedBy?._id || doc.uploadedBy) === String(user._id)) return true;
  if (doc.visibility === 'organization') return true;
  if (doc.visibility === 'department' && doc.department === user.department) return true;

  if ((doc.allowedUsers || []).some((id) => String(id) === String(user._id))) {
    // Check if an explicit approved request exists with expiry
    const reqRec = await DocumentAccessRequest.findOne({
      document: doc._id,
      requestedBy: user._id
    }).sort({ updatedAt: -1 }).lean();
    if (reqRec) {
      if (reqRec.status === 'REVOKED' || reqRec.status === 'REJECTED') return false;
      if (reqRec.expiresAt && new Date(reqRec.expiresAt) <= new Date()) return false;
    }
    return true;
  }
  return false;
}

exports.listDocuments = async (req, res) => {
  try {
    let query = {};
    if (!isAdmin(req.user)) {
      query = {
        $or: [
          { uploadedBy: req.user._id },
          { allowedUsers: req.user._id },
          { visibility: 'organization' },
          { visibility: 'department', department: req.user.department },
          { visibility: 'private', department: req.user.department }
        ]
      };
    }

    const docs = await WorkDocument.find(query)
      .populate('uploadedBy', 'name email role department')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const myRequests = await DocumentAccessRequest.find({
      requestedBy: req.user._id,
      document: { $in: docs.map((d) => d._id) }
    })
      .sort({ updatedAt: -1 })
      .lean();

    const reqStatusByDoc = new Map();
    for (const r of myRequests) {
      const k = String(r.document);
      if (!reqStatusByDoc.has(k)) {
        reqStatusByDoc.set(k, r.status);
      }
    }

    const enriched = await Promise.all(
      docs.map(async (doc) => {
        const hasAccess = await canReadDocument(req.user, doc);
        const myRequestStatus = reqStatusByDoc.get(String(doc._id)) || null;
        if (!hasAccess) {
          const { storagePath, versions, ...safeMeta } = doc;
          return {
            ...safeMeta,
            versionsCount: Array.isArray(versions) ? versions.length : 1,
            hasAccess: false,
            myRequestStatus
          };
        }
        return {
          ...doc,
          hasAccess: true,
          myRequestStatus
        };
      })
    );

    res.json({ success: true, documents: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getDocumentById = async (req, res) => {
  try {
    const doc = await WorkDocument.findOne({
      $or: [{ docId: req.params.id }, ...(req.params.id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: req.params.id }] : [])]
    }).populate('uploadedBy', 'name email department').lean();

    if (!doc) return res.status(404).json({ success: false, message: 'Document not found.' });
    if (!(await canReadDocument(req.user, doc))) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not have permission to view this document.' });
    }
    res.json({ success: true, document: doc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.downloadDocument = async (req, res) => {
  try {
    const doc = await WorkDocument.findOne({
      $or: [{ docId: req.params.id }, ...(req.params.id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: req.params.id }] : [])]
    }).lean();
    if (!doc) return res.status(404).json({ success: false, message: 'Document not found.' });
    if (!(await canReadDocument(req.user, doc))) {
      return res.status(403).json({ success: false, message: 'Forbidden: Download authorization denied or expired.' });
    }

    await logAuditEvent(req, {
      actor: req.user,
      action: 'DOCUMENT_DOWNLOADED',
      targetModel: 'WorkDocument',
      targetId: doc._id,
      description: `Document ${doc.docId} downloaded by ${req.user.email}`
    });

    if (doc.storagePath) {
      const safePath = path.join(PRIVATE_UPLOAD_DIR, path.basename(doc.storagePath));
      if (fs.existsSync(safePath)) {
        return res.download(safePath, doc.fileName);
      }
    }
    res.json({ success: true, fileName: doc.fileName, contentAvailable: false, message: 'Metadata-only document authorized.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createDocument = async (req, res) => {
  try {
    const { title, description, department, fileName, mimeType, sizeBytes, visibility = 'department', contentBase64 = null } = req.body || {};
    if (!title || !fileName) {
      return res.status(400).json({ success: false, message: 'title and fileName are required.' });
    }

    const fileInfo = validateUploadFile(fileName, contentBase64);
    const targetDept = isAdmin(req.user) ? (department || req.user.department || 'Engineering') : (req.user.department || 'Engineering');

    const doc = await WorkDocument.create({
      docId: `DOC-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      title: String(title).trim(),
      description: String(description || ''),
      department: targetDept,
      uploadedBy: req.user._id,
      fileName: fileInfo.baseName,
      mimeType: String(mimeType || 'application/pdf'),
      sizeBytes: fileInfo.sizeBytes || Number(sizeBytes) || 0,
      storagePath: fileInfo.storedName,
      visibility: ['private', 'department', 'organization'].includes(visibility) ? visibility : 'department',
      allowedUsers: [req.user._id],
      version: 1,
      versions: [{
        version: 1,
        fileName: fileInfo.baseName,
        storagePath: fileInfo.storedName,
        sizeBytes: fileInfo.sizeBytes || Number(sizeBytes) || 0,
        uploadedBy: req.user._id,
        uploadedAt: new Date()
      }]
    });

    await logAuditEvent(req, {
      actor: req.user,
      action: 'DOCUMENT_CREATED',
      targetModel: 'WorkDocument',
      targetId: doc._id,
      description: `Document "${doc.title}" (${doc.docId}) uploaded in ${targetDept}`
    });

    res.status(201).json({ success: true, document: doc });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

exports.uploadNewVersion = async (req, res) => {
  try {
    const doc = await WorkDocument.findOne({ docId: req.params.id });
    if (!doc) return res.status(404).json({ success: false, message: 'Document not found.' });
    if (!isAdmin(req.user) && String(doc.uploadedBy) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Only document owner or Admin can upload new version.' });
    }
    const { fileName, contentBase64 = null } = req.body || {};
    if (!fileName) return res.status(400).json({ success: false, message: 'fileName is required.' });
    const fileInfo = validateUploadFile(fileName, contentBase64);

    doc.version = (doc.version || 1) + 1;
    doc.fileName = fileInfo.baseName;
    if (fileInfo.storedName) doc.storagePath = fileInfo.storedName;
    if (fileInfo.sizeBytes) doc.sizeBytes = fileInfo.sizeBytes;
    doc.versions = doc.versions || [];
    doc.versions.push({
      version: doc.version,
      fileName: fileInfo.baseName,
      storagePath: fileInfo.storedName,
      sizeBytes: fileInfo.sizeBytes,
      uploadedBy: req.user._id,
      uploadedAt: new Date()
    });
    await doc.save();

    res.json({ success: true, document: doc });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

exports.requestAccess = async (req, res) => {
  try {
    const doc = await WorkDocument.findOne({
      $or: [{ docId: req.params.id }, ...(req.params.id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: req.params.id }] : [])]
    });
    if (!doc) return res.status(404).json({ success: false, message: 'Document not found.' });

    const existing = await DocumentAccessRequest.findOne({
      document: doc._id,
      requestedBy: req.user._id,
      status: 'PENDING'
    });
    if (existing) {
      return res.status(409).json({ success: false, message: 'An access request is already pending.' });
    }

    const reqDoc = await DocumentAccessRequest.create({
      requestId: `DREQ-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      document: doc._id,
      requestedBy: req.user._id,
      department: doc.department,
      reason: String(req.body?.reason || 'Work task requirement').substring(0, 500),
      status: 'PENDING'
    });

    await logAuditEvent(req, {
      actor: req.user,
      action: 'DOCUMENT_ACCESS_REQUESTED',
      targetModel: 'DocumentAccessRequest',
      targetId: reqDoc._id,
      description: `Access requested for ${doc.docId} by ${req.user.name}`
    });

    try {
      const notif = await NotificationLog.create({
        employee: req.user._id,
        employeeName: req.user.name,
        employeeEmail: req.user.email,
        department: doc.department,
        recipient: req.user.email || 'manager@company.com',
        notificationType: 'document_access_request',
        emailSubject: `Document Access Requested: ${doc.title}`,
        emailBodyPreview: `${req.user.name} requested access to ${doc.docId} (${reqDoc.reason})`,
        deliveryStatus: 'sent',
        sentAt: new Date()
      });
      if (req.io) {
        req.io.to(`dept_${doc.department}`).to('admin_room').emit('notification', notif);
      }
    } catch (e) { /* non-blocking */ }

    res.status(201).json({ success: true, request: reqDoc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.listAccessRequests = async (req, res) => {
  try {
    const query = {};
    if (!isAdmin(req.user)) {
      if (isManager(req.user)) {
        query.department = req.user.department;
      } else {
        query.requestedBy = req.user._id;
      }
    }
    const requests = await DocumentAccessRequest.find(query)
      .populate('document', 'docId title department visibility')
      .populate('requestedBy', 'name email department')
      .populate('reviewedBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ success: true, requests });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

async function handleReviewRequest(req, res, targetStatus) {
  try {
    if (!isAdmin(req.user) && !isManager(req.user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Manager or Admin required.' });
    }
    const reqDoc = await DocumentAccessRequest.findOne({ requestId: req.params.reqId });
    if (!reqDoc) return res.status(404).json({ success: false, message: 'Access request not found.' });

    if (!isAdmin(req.user) && reqDoc.department !== req.user.department) {
      return res.status(403).json({ success: false, message: 'Forbidden: Cross-department document access review blocked.' });
    }

    reqDoc.status = targetStatus;
    reqDoc.reviewedBy = req.user._id;
    reqDoc.reviewedAt = new Date();
    if (req.body?.expiresAt) {
      reqDoc.expiresAt = new Date(req.body.expiresAt);
    }
    reqDoc.reviewNotes = String(req.body?.notes || '').substring(0, 300);
    await reqDoc.save();

    if (targetStatus === 'APPROVED') {
      await WorkDocument.updateOne({ _id: reqDoc.document }, { $addToSet: { allowedUsers: reqDoc.requestedBy } });
    } else if (targetStatus === 'REVOKED' || targetStatus === 'REJECTED') {
      await WorkDocument.updateOne({ _id: reqDoc.document }, { $pull: { allowedUsers: reqDoc.requestedBy } });
    }

    await logAuditEvent(req, {
      actor: req.user,
      action: `DOCUMENT_ACCESS_${targetStatus}`,
      targetModel: 'DocumentAccessRequest',
      targetId: reqDoc._id,
      description: `Document access ${targetStatus} for ${reqDoc.requestId} by ${req.user.name}`
    });

    try {
      const notif = await NotificationLog.create({
        employee: reqDoc.requestedBy,
        employeeName: req.user.name,
        department: reqDoc.department,
        recipient: 'employee@company.com',
        notificationType: 'document_access_update',
        emailSubject: `Document Access ${targetStatus}: ${reqDoc.requestId}`,
        emailBodyPreview: `Reviewed by ${req.user.name}${reqDoc.reviewNotes ? ' — ' + reqDoc.reviewNotes : ''}`,
        deliveryStatus: 'sent',
        sentAt: new Date()
      });
      if (req.io) {
        req.io.to(`user_${reqDoc.requestedBy}`).emit('notification', notif);
      }
    } catch (e) { /* non-blocking */ }

    res.json({ success: true, request: reqDoc });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

exports.approveAccessRequest = (req, res) => handleReviewRequest(req, res, 'APPROVED');
exports.rejectAccessRequest = (req, res) => handleReviewRequest(req, res, 'REJECTED');
exports.revokeAccessRequest = (req, res) => handleReviewRequest(req, res, 'REVOKED');
