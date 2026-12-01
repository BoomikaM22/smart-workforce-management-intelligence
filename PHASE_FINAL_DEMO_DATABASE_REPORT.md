# SWMI — Final Demo Database Restructuring & Employee Login Report

## 1. Repository, Branch & Safety Baseline
- **Repository:** `/Users/padmanaban/Desktop/employee-monitoring-system`
- **Production-Hardening Baseline:** `feat/phase-8-production-hardening` (`9d21529ec2a1507bf588f14e1cc4bd3984004290`) — untouched
- **Phase 12 Parent Branch:** `feat/phase-12-employee-activity-monitoring` (`36bf5afc30f3f90268274109d255c6369e71a623`) — untouched
- **Final Demo Branch:** `feat/final-demo-db-employee-login`
- **Target Database:** `emp-monitor-test` (pre-restructure backup saved in `database/backup_pre_final_demo/`, git-ignored)
- **Source Database:** `emp-monitor` (strictly read-only; verified untouched at `20,563` employees and `717,475` tasks)

## 2. Removed Phase 12 Demo Accounts
- Removed **50** Phase 12 demo employee accounts (`SWMI-EMP-001` through `SWMI-EMP-050`) and their exclusively associated synthetic monitoring records from `emp-monitor-test`.
- Preserved existing `Admin User`, audit history, leave policies, holidays, and work schedules.

## 3. Selected Original Employees (14 Preserved Accounts)
Selected **14** original employees from `emp-monitor` (**6 core operational staff + 8 Gryzzly dataset employees** across distinct teams with real historical tasks & activities), preserving original `_id`, `externalId`, `name`, `department`, and `sourceDataset`:

| Login ID | Original ID / External ID | Name | Email | Department | Designation | Source |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SWMI-ORIG-001` | `6af9a651870ce82852220438` | John Doe | `john@company.com` | Engineering | Backend Developer | CORE |
| `SWMI-ORIG-002` | `6af9a651870ce82852220437` | Sarah Connor | `sarah@company.com` | Engineering | Frontend Engineer | CORE |
| `SWMI-ORIG-003` | `6af9a651870ce82852220439` | Alex Morgan | `alex@company.com` | Design | UI/UX Designer | CORE |
| `SWMI-ORIG-004` | `6af9b56a3e83a7436c7f2572` | Boomika M | `mboomika205@gmail.com` | Engineering | Frontend Dev | CORE |
| `SWMI-ORIG-005` | `6afd1da7ce91a19f25e63b9b` | Sales Manager Dave | `sales.mgr@company.com` | Sales | Manager | CORE |
| `SWMI-ORIG-006` | `6afd1da8ce91a19f25e63b9e` | Eng Manager Lisa | `eng.mgr@company.com` | Engineering | Manager | CORE |
| `SWMI-ORIG-007` | `000d64b9-80ea-4fea-be0f-ebfa8f649077` | User 000d64b9 | `user_000d64b9-80ea-4fea-be0f-ebfa8f649077@gryzzly.anonymous` | Team 364de318 | Team Member | GRYZZLY_28114247 |
| `SWMI-ORIG-008` | `001136dd-c2a2-46c7-b359-becdc7521438` | User 001136dd | `user_001136dd-c2a2-46c7-b359-becdc7521438@gryzzly.anonymous` | Team ea318017 | Team Member | GRYZZLY_28114247 |
| `SWMI-ORIG-009` | `00202e36-a777-425c-b1bb-93b9a315f17b` | User 00202e36 | `user_00202e36-a777-425c-b1bb-93b9a315f17b@gryzzly.anonymous` | Team cad594d3 | Team Member | GRYZZLY_28114247 |
| `SWMI-ORIG-010` | `00273d70-0146-4f20-a5cf-dc472ce59178` | User 00273d70 | `user_00273d70-0146-4f20-a5cf-dc472ce59178@gryzzly.anonymous` | Team 1754d15d | Team Member | GRYZZLY_28114247 |
| `SWMI-ORIG-011` | `002788ce-01f4-4415-946c-e4f7a113c3c2` | User 002788ce | `user_002788ce-01f4-4415-946c-e4f7a113c3c2@gryzzly.anonymous` | Team e07093d0 | Team Member | GRYZZLY_28114247 |
| `SWMI-ORIG-012` | `003c1669-fd1c-498e-acbd-1b86e19c5053` | User 003c1669 | `user_003c1669-fd1c-498e-acbd-1b86e19c5053@gryzzly.anonymous` | Team 4f939147 | Team Member | GRYZZLY_28114247 |
| `SWMI-ORIG-013` | `0042b279-e801-4aca-8fd3-6a837418616b` | User 0042b279 | `user_0042b279-e801-4aca-8fd3-6a837418616b@gryzzly.anonymous` | Team 01137489 | Team Member | GRYZZLY_28114247 |
| `SWMI-ORIG-014` | `004e2428-16df-495c-9e1a-a6238750319a` | User 004e2428 | `user_004e2428-16df-495c-9e1a-a6238750319a@gryzzly.anonymous` | Team 3e91f049 | Team Member | GRYZZLY_28114247 |

*(Plus `Admin User` (`admin@company.com`), bringing total `employees` in `emp-monitor-test` to `15`.)*

## 4. Original Data Preserved vs. Synthetic Supplements
- **Preserved:** Original `_id`, `externalId`, `name`, `email`, `department`, `sourceDataset`, **38 copied historical `tasks`** (`11 → 49` total tasks in `emp-monitor-test`), and **79 copied historical `activities`** (`0 → 79`).
- **Synthetic Supplements (explicitly marked `isSyntheticDemoSupplement: true`):** Added missing `phone`, `designation`, `joiningDate`, `reportingManager`, **11** `LeaveLedger` documents (`16 → 27`), and **14** `Attendance` baseline documents (`0 → 14`).

## 5. Employee ID + Email Login Implementation
- **Backend ([employeeController.js](file:///Users/padmanaban/Desktop/employee-monitoring-system/server/controllers/employeeController.js)):** `POST /api/auth/login` accepts `email` or `employeeId` / `identifier`, normalizes input, performs unambiguous case-insensitive lookup on `email`, `employeeIdCode` (`SWMI-ORIG-001`), or `externalId`, and preserves `bcrypt` verification, dual-token JWT/httpOnly refresh rotation, RBAC, and `AuditLog`.
- **Frontend ([Login.js](file:///Users/padmanaban/Desktop/employee-monitoring-system/client/src/pages/Login.js)):** Updated input label and placeholder to `"Email Address or Employee ID"` (`type="text"`).

## 6. Individual Credentials Location (Git-Ignored)
- `credentials/demo_employee_credentials.csv` (git-ignored via `.gitignore`)
- `credentials/demo_employee_credentials.md` (git-ignored via `.gitignore`)
- Plaintext passwords are **never** stored in MongoDB or committed to Git.

## 7. Regression & Integrity Verification Results
- **Final Demo Integrity Suite (`server/test_final_demo_integrity.js`):** **11 / 11 passed**, `0` failed (verified 0 Phase 12 demo accounts remaining, 14 `SWMI-ORIG-*` accounts, 0 duplicate emails/IDs, 0 plaintext passwords, 0 broken task references, Employee ID login `200`, Email login `200`, invalid password `401`, production `emp-monitor` untouched at `20,563` employees & `717,475` tasks).
- **Phase 11 Regression (`test_phase11_agent_unified.js`):** **38 / 38 passed**, `0` failed, with exact DB count restoration (`employees: 15, tasks: 49`).
- **Frontend Build (`npm run build`):** Exited with code `0` (`0` errors).

## 8. Database Counts Comparison (`emp-monitor-test`)
| Collection | Before Restructure | After Restructure |
| :--- | :---: | :---: |
| `employees` | 55 | **15** (Admin + 14 Original) |
| `tasks` | 11 | **49** (+38 Historical Tasks) |
| `activities` | 0 | **79** (+79 Historical Activities) |
| `attendances` | 0 | **14** (Synthetic Demo Supplements) |
| `leaveledgers` | 16 | **27** (+11 Synthetic Demo Supplements) |

## 9. Remaining Limitations
- The 8 Gryzzly employees retain their anonymized dataset labels (`User <hex>` and `Team <hex>`) and `.anonymous` email addresses because `emp-monitor` stores anonymized Figshare Gryzzly records; they can still log in directly via their `SWMI-ORIG-007`–`SWMI-ORIG-014` Employee IDs or emails listed in `credentials/demo_employee_credentials.md`.
