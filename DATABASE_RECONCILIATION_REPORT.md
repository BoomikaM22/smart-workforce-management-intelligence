# SWMI — Database Reconciliation Report (`emp-monitor` vs `emp-monitor-demo`)

- **Source (`emp-monitor`):** `5,262,324` documents (Read-Only, untouched)
- **Destination (`emp-monitor-demo`):** `5,262,324` documents (100% Exact Match across all 16 collections)
- **Phase 12 Fake Demo Accounts (`SWMI-EMP-*`):** `0`
- **Synthetic Supplement Records:** `0`

| Collection | Source (`emp-monitor`) | Destination (`emp-monitor-demo`) | Status |
| :--- | ---: | ---: | :--- |
| `activities` | 4,446,669 | 4,446,669 | MATCH |
| `tasks` | 717,475 | 717,475 | MATCH |
| `projects` | 71,792 | 71,792 | MATCH |
| `employees` | 20,563 | 20,563 | MATCH |
| `teams` | 2,838 | 2,838 | MATCH |
| `subscriptions` | 2,838 | 2,838 | MATCH |
| `notificationlogs` | 62 | 62 | MATCH |
| `auditlogs` | 39 | 39 | MATCH |
| `websitepolicies` | 16 | 16 | MATCH |
| `leaveledgers` | 16 | 16 | MATCH |
| `websiteactivities` | 5 | 5 | MATCH |
| `holidays` | 5 | 5 | MATCH |
| `leavepolicies` | 4 | 4 | MATCH |
| `workschedules` | 1 | 1 | MATCH |
| `leaves` | 1 | 1 | MATCH |
| `attendances` | 0 | 0 | MATCH |
| **TOTAL** | **5,262,324** | **5,262,324** | **EXACT MATCH** |
