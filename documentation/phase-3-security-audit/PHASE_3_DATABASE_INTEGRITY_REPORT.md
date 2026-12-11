# SWMI Phase 3 — Database Integrity & Reconciliation Report

**Source Database (Read-Only):** `emp-monitor`  
**Working Demo Database:** `emp-monitor-demo`  
**Isolated Test Database:** `emp-monitor-test`  

## 1. Exact Collection Count Reconciliation (`countDocuments()`)

Executed directly against MongoDB (`localhost:27017`) via Mongoose `countDocuments()`:

| Collection | `emp-monitor` (Source) | `emp-monitor-demo` (Working) | Match Status |
| :--- | ---: | ---: | :--- |
| `activities` | 4,446,669 | 4,446,669 | EXACT MATCH |
| `tasks` | 717,475 | 717,475 | EXACT MATCH |
| `projects` | 71,792 | 71,792 | EXACT MATCH |
| `employees` | 20,563 | 20,563 | EXACT MATCH |
| `teams` | 2,838 | 2,838 | EXACT MATCH |
| `subscriptions` | 2,838 | 2,838 | EXACT MATCH |
| `notificationlogs` | 62 | 62 | EXACT MATCH |
| `auditlogs` | 39 | 39 | EXACT MATCH |
| `websitepolicies` | 16 | 16 | EXACT MATCH |
| `leaveledgers` | 16 | 16 | EXACT MATCH |
| `websiteactivities` | 5 | 5 | EXACT MATCH |
| `holidays` | 5 | 5 | EXACT MATCH |
| `leavepolicies` | 4 | 4 | EXACT MATCH |
| `workschedules` | 1 | 1 | EXACT MATCH |
| `leaves` | 1 | 1 | EXACT MATCH |
| `attendances` | 0 | 0 | EXACT MATCH |
| **Original 16-Collection Total** | **5,262,324** | **5,262,324** | **EXACT MATCH** |

Additional Phase 11–13 operational collections initialized (empty `0` docs) in `emp-monitor-demo`:
`agentexecutions`, `agentproposals`, `documentaccessrequests`, `emaildeliverylogs`, `employeeactivityevents`, `employeeactivitysessions`, `manageractivityalerts`, `monitoringconfigurations`, `workdocuments`.

## 2. Historical 26-Document Discrepancy Note
- All 16 original collections sum to **5,262,324** documents in both `emp-monitor` and `emp-monitor-demo` (`0` missing, `0` extra, `0` synthetic `SWMI-EMP-*` accounts).
- No records were deleted or silently repaired in `emp-monitor`.
- Runtime configuration in `server/.env` was corrected from `emp-monitor` to `emp-monitor-demo` so live operations never mutate `emp-monitor`.
