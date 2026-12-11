# SWMI — Employee Account Activation Report

- **Total Original Employees in `emp-monitor-demo`:** `20,563`
- **Eligible Core Accounts Configured for Immediate Login (`SWMI-ORIG-001`–`007`):** `7` (`Admin User`, `Sales Manager Dave`, `Eng Manager Lisa` with preserved bcrypt passwords; `John Doe`, `Sarah Connor`, `Alex Morgan`, `Boomika M` upgraded from legacy passwords to unique `bcrypt`-hashed temporary passwords with `mustChangePassword: true`).
- **Historical Dataset Profiles (`GRYZZLY_28114247`):** `20,556` preserved without fabricating fake passwords/emails; onboardable via Admin/Manager `POST /api/onboarding/invite` + `POST /api/onboarding/activate`.
- **Git-Ignored Credential Files (`chmod 600`):** `credentials/demo_original_credentials.csv` and `credentials/demo_original_credentials.md`.
