const express = require('express');
const router = express.Router();
const { protect, managerOrAdmin } = require('../middleware/auth');
const documentController = require('../controllers/documentController');

router.use(protect);

router.get('/', documentController.listDocuments);
router.post('/', documentController.createDocument);
router.get('/requests', documentController.listAccessRequests);
router.get('/:id', documentController.getDocumentById);
router.get('/:id/download', documentController.downloadDocument);
router.post('/:id/versions', documentController.uploadNewVersion);
router.post('/:id/request-access', documentController.requestAccess);
router.post('/requests/:reqId/approve', managerOrAdmin, documentController.approveAccessRequest);
router.post('/requests/:reqId/reject', managerOrAdmin, documentController.rejectAccessRequest);
router.post('/requests/:reqId/revoke', managerOrAdmin, documentController.revokeAccessRequest);

module.exports = router;
