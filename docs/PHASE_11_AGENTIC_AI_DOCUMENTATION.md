# SWMI — Phase 11: Agentic AI Workforce Operations & Intelligent Task Orchestration

## 1. Overview
Phase 11 upgrades the Smart Workforce Management & Intelligence Platform (SWMI) from a read-only AI Workforce Analytics Assistant into a controlled, tool-using **Agentic AI Workforce Operations** system following the deterministic lifecycle:

**Observe → Analyse → Plan → Recommend → Explain → Request Approval → Execute → Audit.**

All workforce mutations (task reassignments and triage assignments) require explicit **Human-in-the-Loop (HITL)** approval and separate execution by an authorized **Manager** (strictly within their department) or **Administrator**.

---

## 2. Architecture
```mermaid
flowchart LR
    UI["React 18 UI\n(/workforce-agent)"] -->|"JWT + REST"| Routes["/api/agent/*\n(agentRoutes.js)"]
    Routes --> Validator["agentValidators.js\n(NoSQL & Input Guard)"]
    Validator --> Ctrl["agentController.js"]
    Ctrl --> Agent["workforceAgentService.js\n(Planner + Context + Explanation)"]
    Agent --> Registry["agentToolRegistry.js\n(16 Allowlisted Tools)"]
    Registry --> Smart["smartAssignmentService.js"]
    Registry --> ML["mlService.js -> FastAPI\n(HistGradientBoosting & IsolationForest)"]
    Ctrl --> Approval["agentApprovalService.js\n(AgentProposal + SHA-256 Integrity)"]
    Ctrl --> Exec["agentExecutionService.js\n(AgentExecution + dbTransaction + AuditLog)"]
    Exec -->|"dept_ / admin_room"| Socket["Socket.IO Server"]
```

---

## 3. Agent Workflow & Planning Process
1. **Prompt & Injection Guard (`agentPolicyService.js`):** Validates message length (`<= 1000` chars) and blocks prompt-injection, NoSQL operator injection, and tool-override attempts.
2. **Intent Classification (`agentPlanner.js`):** Maps natural-language requests into structured operational intents (`workload_rebalance`, `workload_analysis`, `task_triage`, `overdue_triage`, `unassigned_triage`, `duration_prediction`, `proposal_status`, `general_overview`).
3. **Bounded Tool Execution (`agentToolRegistry.js`):** Invokes only allowlisted read/action tools with `MAX_AGENT_ITERATIONS = 6` and `MAX_PROPOSAL_ACTIONS = 15`.
4. **AI Provider Compatibility:** Preserves `grounded-local` (zero external API keys required) as well as optional `anthropic` and `openai` provider configuration.

---

## 4. Allowlisted Tool Registry (16 Tools)
### Read-Only Tools (1–10)
1. `getDepartmentWorkload` — Department employees with active counts, planned hours, capacity ratio.
2. `getEmployeeWorkload` — Single authorized employee workload summary.
3. `getOverdueTasks` — Overdue tasks within authorized scope.
4. `getUnassignedTasks` — Unassigned active tasks within authorized scope.
5. `getTaskDetails` — Detailed metadata for a single authorized task.
6. `predictTaskDuration` — Calls FastAPI `HistGradientBoostingRegressor` (`/predict/task-duration`).
7. `detectWorkloadAnomalies` — Calls FastAPI `IsolationForest` (`/detect/workload-anomaly`).
8. `recommendTaskAssignees` — Calls `smartAssignmentService.recommendAssignees` (top 3 candidates).
9. `getDepartmentTaskSummary` — Pending, in-progress, overdue, and unassigned counts.
10. `getEmployeeAvailability` — Non-leave teammates with available capacity.

### Action & Governance Tools (11–16)
11. `createReassignmentProposal` — Persists `AgentProposal` with `PENDING_APPROVAL` and SHA-256 `integrityHash`.
12. `approveReassignment` — Atomic `PENDING_APPROVAL -> APPROVED` transition.
13. `rejectReassignment` — Atomic `PENDING_APPROVAL -> REJECTED` transition.
14. `executeApprovedReassignment` — Atomic `APPROVED -> EXECUTING -> EXECUTED` execution via `smartAssignmentService.assignTaskToEmployee`.
15. `getProposalStatus` — Retrieves proposal state and integrity metadata.
16. `getAgentExecutionHistory` — Paginated `AgentExecution` records.

---

## 5. ML Integration & Algorithms
- **Workload Rebalancing (`analyzeWorkload`):** Combines `IsolationForest` anomaly classification (`Normal Workload`, `Elevated Workload`, `High Workload Anomaly`) with heuristic capacity ratios (`activeTaskCount >= maxConcurrentTasks`). Excludes completed tasks and employees on approved leave. When FastAPI is unreachable, reports `mlAvailable: false` without fabricating ML scores.
- **Proactive Task Triage (`analyzeTasks`):** Scans overdue, unassigned, and urgent high-priority tasks, retrieves `HistGradientBoostingRegressor` duration estimates, flags unrealistic planned durations, and ranks up to 3 eligible candidates via `smartAssignmentService.js`.

---

## 6. Proposal Lifecycle & Human Approval Workflow
States: `DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `EXECUTING`, `EXECUTED`, `FAILED`, `EXPIRED`.
- **Integrity Protection:** SHA-256 `integrityHash` over canonical `{ proposalId, proposalType, department, version, proposedActions }`.
- **Stale Task Detection:** Captures `taskUpdatedAtSnapshot` and `taskAssigneeSnapshot` at proposal creation and revalidates before execution.
- **Concurrency Safety:** Atomic `findOneAndUpdate` transitions (`PENDING_APPROVAL -> APPROVED`, `APPROVED -> EXECUTING`) prevent duplicate approvals and concurrent duplicate executions.

---

## 7. Database Schema
- **`AgentProposal` (`server/models/AgentProposal.js`):** Stores proposal metadata, `proposedActions[]`, `modelPredictions`, `riskLevel`, `status`, `expiresAt`, `version`, and `integrityHash`.
- **`AgentExecution` (`server/models/AgentExecution.js`):** Stores `executionId`, `proposalId`, `initiatedBy`, `approvedBy`, `department`, `executionStatus`, `actionResults[]`, `failureReason`, and timestamps.
- **`AuditLog` (`server/models/AuditLog.js`):** Reused for `AGENT_PROPOSAL_CREATED`, `AGENT_PROPOSAL_APPROVED`, `AGENT_PROPOSAL_REJECTED`, `AGENT_PROPOSAL_EXECUTED`, and `AGENT_PROPOSAL_EXECUTION_FAILED`.

---

## 8. API Documentation (`/api/agent/*`)
| Method | Endpoint | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/agent/chat` | Authenticated (Employee self-scoped; Manager/Admin full) | Natural-language agent interaction |
| `POST` | `/api/agent/analyze/workload` | Manager / Admin | Workload rebalancing analysis & optional proposal |
| `POST` | `/api/agent/analyze/tasks` | Manager / Admin | Proactive task triage & optional proposal |
| `POST` | `/api/agent/analyze/department` | Manager / Admin | Combined department intelligence summary |
| `GET` | `/api/agent/proposals` | Manager / Admin (dept-scoped) | Paginated proposal list |
| `GET` | `/api/agent/proposals/:id` | Manager / Admin (dept-scoped) | Single proposal details |
| `POST` | `/api/agent/proposals/:id/approve` | Manager / Admin (dept-scoped) | Explicit human approval |
| `POST` | `/api/agent/proposals/:id/reject` | Manager / Admin (dept-scoped) | Explicit rejection |
| `POST` | `/api/agent/proposals/:id/execute` | Manager / Admin (dept-scoped) | Execute approved proposal |
| `GET` | `/api/agent/executions` | Manager / Admin (dept-scoped) | Paginated execution history |

---

## 9. RBAC Matrix & Security Architecture
| Action | Admin | Manager | Employee | Unauthenticated |
| :--- | :---: | :---: | :---: | :---: |
| Self Workload Chat | Allow | Allow | Allow (self only) | 401 |
| Dept Workload / Triage Analysis | Allow (org/dept) | Allow (own dept) | 403 | 401 |
| Approve / Reject / Execute Proposal | Allow | Allow (own dept) | 403 | 401 |

---

## 10. Setup & Demonstration Workflow
1. Start MongoDB, FastAPI ML service (`port 8000`), Express backend (`port 5001` on `emp-monitor-test`), and React frontend (`port 3000`).
2. Sign in as a **Manager** or **Admin** and navigate to **`/workforce-agent`** in the sidebar.
3. Click **"Propose Workload Rebalance"** or type `"Prepare a workload redistribution plan."` in the chat panel.
4. Click **"Review & Approve"** on the generated `PENDING_APPROVAL` proposal card, verify the before/after assignment and ML duration, click **"Confirm Approval"**, then click **"Execute Approved Actions"** and inspect the updated **Agent Execution History** and `AuditLog`.
