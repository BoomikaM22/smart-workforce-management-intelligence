# SWMI — Security & RBAC Audit Summary

- **Authentication:** Employee ID (`SWMI-ORIG-001`) + Email login, `bcrypt` (cost 12), 15m HS256 JWT + 7d `httpOnly` atomic refresh rotation, `refreshTokenVersion++` revocation on password change/reset.
- **RBAC:** Enforced server-side on all `/api/onboarding`, `/api/projects`, `/api/tasks`, `/api/documents`, `/api/agent`, `/api/monitoring`, and `/api/ml` routes.
- **Verified Blocks (`403` / `401`):** Employees blocked from creating projects, approving/revoking document requests, reading private documents without permission, and Manager/Admin analytics; cross-department Managers blocked from approving external department document requests.
