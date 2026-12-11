# SWMI — Final Review Demonstration Guide

1. **Services Running:**
   - **Frontend:** `http://localhost:3000`
   - **Backend API:** `http://localhost:5001` (connected to `emp-monitor-demo`, `5,262,324` documents)
   - **ML Service:** `http://localhost:8000` (`HistGradientBoosting` + `IsolationForest`)
2. **Login:** Use `http://localhost:3000/login` with either **Email** or **Employee ID** (`SWMI-ORIG-001`–`007` from local `credentials/demo_original_credentials.md`).
3. **Key Demo Flows:**
   - **Employee:** Check-in / Break / Check-out (`/attendance`), Submit Task Work (`/tasks`), Request Document Access (`/documents`), Change Password (`/onboarding`).
   - **Manager:** Department Dashboard (`/manager/dashboard`), Review Task Submissions, Approve Document Access (`/documents`), Workforce AI Agent (`/workforce-agent`), Activity Monitoring (`/manager/activity-monitoring`).
   - **Admin:** Organization Overview (`/dashboard`), Projects (`/projects` — `71,792` projects), ML Intelligence, Audit Logs.
