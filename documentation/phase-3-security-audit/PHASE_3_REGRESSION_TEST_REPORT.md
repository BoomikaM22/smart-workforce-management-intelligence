# SWMI Phase 3 — Regression Test Execution Report

**Branch:** `fix/phase-3-security-hardening`  
**Execution Date:** 2026-12-02  
**Original Production Database (`emp-monitor`):** `5,262,324` documents (100% frozen, verified pre- and post-test)

## 1. Executed Test Suites & Observed Results

| Suite | Command | Passed | Failed | Skipped | Target DB |
| :--- | :--- | ---: | ---: | ---: | :--- |
| **Phase 3 Audit Verification (New)** | `node server/test_phase3_audit_verification.js` | 17 | 0 | 0 | `emp-monitor-test` |
| **Phase 3 Unified Security** | `node server/test_phase3_unified.js` | 59 | 0 | 0 | `emp-monitor-test` |
| **Phase 4 Smart Assign & AI** | `node server/test_phase4_unified.js` | 27 | 0 | 0 | `emp-monitor-test` |
| **Phase 6 Security Remediation** | `node server/test_phase6_unified.js` | 24 | 0 | 0 | `emp-monitor-test` |
| **Phase 8 Production Hardening** | `node server/test_phase8_unified.js` | 16 | 0 | 0 | `emp-monitor-test` |
| **Phase 11 Agentic AI Unified** | `node server/test_phase11_agent_unified.js` | 38 | 0 | 0 | `emp-monitor-test` |
| **Phase 12 Activity Monitoring** | `node server/test_phase12_monitoring_unified.js` | 27 | 0 | 0 | `emp-monitor-test` |
| **Phase 2 ML Integration** | `node server/test_phase2_ml.js` | 57 | 0 | 0 | `emp-monitor-test` |
| **ML Temporal Leakage (Python)** | `ml_service/venv/bin/python ml_service/test_temporal_leakage.py` | 14 | 0 | 0 | In-memory |
| **Final Demo Integrity** | `node server/test_final_demo_integrity.js` | 11 | 0 | 0 | `emp-monitor-test` |
| **Enterprise Original Integration** | `node server/test_final_original_integration.js` | 20 | 0 | 0 | `emp-monitor-test` |
| **Backend Syntax Lint** | `npm --prefix server run lint` | OK | 0 | 0 | N/A |
| **Python AST Syntax Check** | `ml_service/venv/bin/python -B -c "import ast..."` | OK | 0 | 0 | N/A |

## 2. Frontend Build & Lint Caveat (Observed)
- Clean frontend dependencies (`1,339` packages) were installed into `/tmp/swmi_client_deps`.
- Re-running `npm run build` / `npm run lint` against `client/src` was blocked because `45` files in `client/src/` and `client/public/` remain macOS iCloud-offloaded (`dataless`) and stalled file reads during `cp -R`.
- The existing `client/build` bundle (`index.html`, `main.5c8cb583.js`, `main.0b1720a8.css`, `favicon.ico`, `manifest.json`) was hydrated via `brctl download` and verified serving HTTP `200 OK` with full byte lengths (`1,061,635` bytes JS, `20,441` bytes CSS).
