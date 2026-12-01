# SWMI PHASE 12 — COMPLETE IMPLEMENTATION PROMPT

**Project:** Smart Workforce Management & Intelligence Platform  
**Phase:** 12 — Employee Activity Monitoring, 50 Demo Employee Accounts & Automated Manager Email Alerts  
**Role:** Senior Full-Stack Architect, Backend Engineer, Frontend Engineer, Security Engineer and QA Lead.

## Repository Protection

Repository: `/Users/padmanaban/Desktop/employee-monitoring-system`

Starting baseline: `feat/phase-8-production-hardening` and its verified commit.

1. Inspect the actual repository before implementation.
2. Create a separate branch named `feat/phase-12-employee-activity-monitoring`.
3. Never modify the verified baseline branch.
4. Never mutate the production `emp-monitor` database.
5. Use only an isolated demo/test database.
6. Preserve all existing authentication, RBAC, AI, ML, Socket.IO, notification and audit functionality.
7. Do not claim that an existing feature is implemented without verifying its source code.

## Mandatory Feature Group 1 — Browser Tab Monitoring

Implement browser activity detection using:
- `visibilitychange`
- `document.visibilityState`
- `window.blur`
- `window.focus`
- page lifecycle events

Record:
- Employee ID
- User ID
- Department
- Session ID
- Event type
- Event timestamp
- Away duration
- Return timestamp

Distinguish tab visibility from window focus.

Do not assume that losing focus proves the employee stopped working.

## Mandatory Feature Group 2 — Application Exit and Inactivity

Implement:
- Best-effort page exit detection.
- Browser minimize detection where observable.
- Client heartbeat.
- Server-side heartbeat timeout.
- Network disconnection detection.
- Application return detection.
- Session reconciliation.

Use heartbeat and visibility events together.

Do not interpret a missing heartbeat as confirmed browser closure. Record it as a connection timeout or unknown session state.

Use server timestamps for authoritative event ordering.

## Mandatory Feature Group 3 — Automated Manager Email Alerts

Implement a reliable email notification service.

Requirements:
- Configurable inactivity threshold.
- Department-based Manager routing.
- Admin escalation configuration.
- Email templates.
- Duplicate suppression.
- Cooldown management.
- Email retry handling.
- Delivery and failure status.
- Notification audit records.

Use a configured SMTP/email provider through environment variables.

Never hardcode SMTP credentials.

Do not silently claim an email was delivered if the provider rejected it.

## Mandatory Feature Group 4 — 50 Demo Employee Accounts

Create exactly 50 realistic demo employee records.

Each record must include:
- Unique employee ID (`SWMI-EMP-001` through `SWMI-EMP-050`).
- Full name.
- Unique demo email.
- Department.
- Designation.
- Reporting Manager.
- Active/inactive status.
- Secure authentication credentials.

Distribute employees across Engineering, HR, Finance, Marketing, Sales and Operations.

Generate unique temporary passwords using a cryptographically secure generator.

Hash passwords using the existing bcrypt authentication implementation.

Never store plaintext passwords in MongoDB or expose them through normal employee APIs.

Create a controlled seed script that:
- Targets only the explicitly configured demo database.
- Refuses to run against production.
- Is idempotent.
- Does not create duplicates.
- Preserves existing non-demo records.

## Mandatory Feature Group 5 — Dedicated Employee Directory

Create an Admin-only page:

`/admin/demo-employees`

Features:
- Display all 50 demo employees.
- Search by employee ID and name.
- Filter by department.
- View employee profile.
- View account status.
- View reporting Manager.
- View activity history.
- Reset credentials securely.
- Export employee directory without passwords.

Do not expose plaintext passwords in the UI.

Create a secure, one-time temporary credential export for initial demo account distribution, accessible only to an authorized administrator.

## Mandatory Feature Group 6 — Activity Monitoring Dashboard

Create:
`/admin/activity-monitoring`

And a department-scoped Manager view.

Display:
- Active sessions.
- Away sessions.
- Tab-switch events.
- Application inactivity.
- Connection timeouts.
- Pending email alerts.
- Delivered and failed emails.
- Employee activity timelines.
- Department-level summaries.

Use real database values. No fabricated KPIs or hardcoded counts.

## Mandatory Feature Group 7 — 50 Additional Capabilities

Implement the following capabilities where appropriate:

1. Employee activity dashboard.
2. Demo employee seeding.
3. Unique employee IDs.
4. Employee profile management.
5. Department mapping.
6. Manager mapping.
7. Secure authentication.
8. Role permissions.
9. Employee directory.
10. Employee search.
11. Tab visibility tracking.
12. Tab-switch history.
13. Window blur tracking.
14. Window focus tracking.
15. Best-effort minimize detection.
16. Page lifecycle tracking.
17. Heartbeat monitoring.
18. Connection timeout detection.
19. Return-to-tab detection.
20. Away-duration calculation.
21. Activity timeline.
22. Configurable thresholds.
23. Duplicate-event prevention.
24. Session identification.
25. Multiple-tab reconciliation.
26. Manager email alerts.
27. Admin escalation.
28. Email templates.
29. Email delivery tracking.
30. Email retries.
31. Alert cooldown.
32. Daily summaries.
33. Repeated-event alerts.
34. Critical alert escalation.
35. Manager preferences.
36. In-app alerts.
37. Real-time Socket.IO alerts.
38. Alert acknowledgement.
39. Alert resolution.
40. Alert history.
41. Daily reports.
42. Weekly reports.
43. Department analytics.
44. Employee analytics.
45. CSV export.
46. Department data isolation.
47. Credential protection.
48. Audit logging.
49. Monitoring transparency and retention.
50. Monitoring configuration.

Do not implement duplicate functionality if it already exists. Integrate with the existing modules.

## Mandatory Security Requirements

- Preserve JWT authentication.
- Preserve existing refresh-token rotation.
- Enforce Admin, Manager and Employee permissions.
- Managers must only see their own department.
- Employees must only access their own activity records.
- Prevent IDOR and mass assignment.
- Validate all event payloads.
- Reject NoSQL operators.
- Rate-limit activity event ingestion.
- Prevent replay and duplicate event abuse.
- Protect email endpoints.
- Never expose passwords or secrets.
- Add audit records for sensitive administrative actions.

## Database Models

Inspect existing schemas before creating models.

Create or extend appropriate models for:
- EmployeeActivityEvent
- EmployeeActivitySession
- ManagerActivityAlert
- EmailDeliveryLog
- MonitoringConfiguration

Add suitable indexes and TTL policies where appropriate.

Use existing AuditLog and notification infrastructure wherever possible.

## Frontend Requirements

Create a professional enterprise interface consistent with the existing SWMI design system.

Pages:
1. `/admin/demo-employees`
2. `/admin/activity-monitoring`
3. `/manager/activity-monitoring`
4. Employee self-activity page.

Use responsive tables, filters, activity timelines, charts and notification status indicators.

## Testing Requirements

Create isolated automated tests covering:

1. Tab switching.
2. Visibility changes.
3. Focus and blur.
4. Heartbeat.
5. Missing heartbeat.
6. Browser exit best-effort handling.
7. Return detection.
8. Away-duration calculations.
9. Manager email routing.
10. Admin escalation.
11. Email retry.
12. Duplicate suppression.
13. RBAC.
14. Department isolation.
15. Employee self-only access.
16. Credential security.
17. Demo seed idempotency.
18. Exactly 50 demo accounts.
19. Audit logging.
20. Existing Phase 1–11 regression compatibility.

Do not double-count assertions.

Do not modify production data during tests.

## Final Acceptance Criteria

- All three mandatory monitoring capabilities implemented and independently verified.
- Actual manager email delivery verified using a test email provider.
- Exactly 50 demo accounts created in the isolated database.
- Dedicated employee directory working.
- Activity monitoring dashboard working.
- All RBAC boundaries verified.
- No plaintext passwords stored.
- No production database mutations.
- Existing tests preserved.
- Frontend and backend builds pass.
- No critical security vulnerabilities.
- Git working tree clean after commit.

## Final Report

Provide:
1. Repository and branch information.
2. Commit hash.
3. All implemented features.
4. All 50 employee IDs and demo names.
5. Secure credential-distribution instructions.
6. Database schema changes.
7. API documentation.
8. Email configuration instructions.
9. Test results and unique assertion count.
10. Screenshots of implemented pages.
11. Known limitations.
12. Independent verification results.

Never report PASS for an unexecuted test. Clearly distinguish implemented, tested, simulated and unverified functionality.