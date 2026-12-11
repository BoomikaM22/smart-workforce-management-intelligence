# SWMI — Stage 1: Existing Implementation Audit

**Inspected Branch:** `feat/swmi-full-enterprise-integration` (from `af4773259ac783215d6b1a530208cd1d5a577e65`)  
**Source Database:** `emp-monitor` (`5,262,324` documents across 16 collections)

## Feature Classification Matrix

| Module / Capability | Status | Existing Evidence in Repository | Gap / Required Upgrade |
| :--- | :--- | :--- | :--- |
| **Authentication & Dual-Token JWT** | **Already Implemented** | `employeeController.js`, `jwtConfig.js`, `validateEnv.js`, Employee ID + Email login | Add onboarding activation, forgot/reset password, and self password change |
| **3-Tier RBAC & Dept Isolation** | **Already Implemented** | `middleware/auth.js`, `analyticsController.js`, `taskController.js` | Preserve across new Project, Document, and Onboarding modules |
| **Attendance, Breaks & Corrections** | **Already Implemented** | `models/Attendance.js`, `attendanceRoutes.js` (`check-in`, `check-out`, `break/start`, `break/end`, `corrections`, `schedules`) | No duplication needed; verified complete |
| **Leave Management & Ledgers** | **Already Implemented** | `Leave.js`, `LeaveLedger.js`, `LeavePolicy.js`, `Holiday.js`, `leaveRoutes.js` | No duplication needed |
| **ML Service (`HistGradientBoosting` + `IsolationForest`)** | **Already Implemented** | `ml_service/main.py`, `priors.py`, `server/services/mlService.js` | Preserve artifacts; ensure queries work against `emp-monitor-demo` |
| **Smart Task Assignment & Agentic AI (Phase 11)** | **Already Implemented** | `smartAssignmentService.js`, `server/services/agent/*`, `WorkforceAgent.js` | Preserve & test against full original dataset |
| **Activity Monitoring & Email Alerts (Phase 12)** | **Already Implemented** | `activityMonitoringService.js`, `managerAlertService.js`, `monitoringRoutes.js` | Preserve & test |
| **Complete Original Demo DB (`emp-monitor-demo`)** | **Missing** | `emp-monitor-test` only holds 15 employees / 49 tasks | Clone all 5,262,324 docs from `emp-monitor` into `emp-monitor-demo` |
| **Employee Onboarding & Activation** | **Partially Implemented** | `Employee.js` has `isEmailVerified`, `mustChangePassword` | Add activation tokens, invite, activate, forgot/reset/change password + UI |
| **Project Management Module** | **Missing** | `projects` collection exists in MongoDB (71,792 docs); no Mongoose model/routes/UI | Add `Project.js`, `projectRoutes.js`, `Projects.js` |
| **Task Submission & Review Lifecycle** | **Partially Implemented** | `Task.js` supports `pending`, `in-progress`, `completed`, `overdue` | Add `submitted`, `accepted`, `on-hold`, `reopened` + `workSubmissions[]` + review API |
| **Document Management & Access Requests** | **Missing** | Not present in `server/models/`, `routes/`, or `client/src/pages/` | Add `WorkDocument.js`, `DocumentAccessRequest.js`, `documentRoutes.js`, `Documents.js` |
