# SWMI — Document Management & Access Governance Report

- **Models:** `WorkDocument.js` (`private`, `department`, `organization`, `allowedUsers[]`) and `DocumentAccessRequest.js` (`PENDING`, `APPROVED`, `REJECTED`, `REVOKED`).
- **Endpoints (`/api/documents`):**
  - `GET /api/documents` & `GET /api/documents/:id` (backend RBAC: owner, `allowedUsers`, `organization`, or same-department `department` visibility)
  - `POST /api/documents` (metadata + sanitized filename)
  - `POST /api/documents/:id/request-access` (Employee access request)
  - `POST /api/documents/requests/:reqId/approve` / `reject` / `revoke` (Manager dept-scoped / Admin; updates `allowedUsers[]` & `AuditLog`)
- **Frontend:** `client/src/pages/Documents.js` (`/documents`).
