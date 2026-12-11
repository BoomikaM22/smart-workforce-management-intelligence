# SWMI — Database Reconciliation (`emp-monitor` vs `emp-monitor-demo`)

**Source Database:** `emp-monitor` (Read-Only)  
**Destination Database:** `emp-monitor-demo`  
**Total Source Documents:** `5,262,324`  
**Total Destination Documents:** `5,262,324`  
**Phase 12 Demo Accounts in `emp-monitor-demo`:** `0`  
**Synthetic Supplement Flags in `emp-monitor-demo`:** `0`  
**Eligible Core Accounts Configured for Login:** `7`  
**Elapsed Time:** `1363s`

| Collection | Source (`emp-monitor`) | Destination (`emp-monitor-demo`) | Status |
| :--- | ---: | ---: | :--- |
| `activities` | 4,446,669 | 4,446,669 | MATCH (cloned) |
| `attendances` | 0 | 0 | MATCH (empty) |
| `auditlogs` | 39 | 39 | MATCH (cloned) |
| `employees` | 20,563 | 20,563 | MATCH (cloned) |
| `holidays` | 5 | 5 | MATCH (cloned) |
| `leaveledgers` | 16 | 16 | MATCH (cloned) |
| `leavepolicies` | 4 | 4 | MATCH (cloned) |
| `leaves` | 1 | 1 | MATCH (cloned) |
| `notificationlogs` | 62 | 62 | MATCH (cloned) |
| `projects` | 71,792 | 71,792 | MATCH (cloned) |
| `subscriptions` | 2,838 | 2,838 | MATCH (cloned) |
| `tasks` | 717,475 | 717,475 | MATCH (cloned) |
| `teams` | 2,838 | 2,838 | MATCH (cloned) |
| `websiteactivities` | 5 | 5 | MATCH (cloned) |
| `websitepolicies` | 16 | 16 | MATCH (cloned) |
| `workschedules` | 1 | 1 | MATCH (cloned) |
| **TOTAL** | **5,262,324** | **5,262,324** | **EXACT MATCH** |