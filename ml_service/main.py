"""
SWMI ML Microservice — FastAPI Service
Port: 8000
Endpoints:
- GET  /health
- GET  /metrics
- POST /predict/task-duration
- POST /detect/workload-anomaly
"""

import os
import json
import time
from datetime import datetime
from typing import Optional, List, Dict, Any

import numpy as np
import joblib
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

MODELS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "models"))

app = FastAPI(
    title="SWMI Machine Learning Intelligence Microservice",
    description="Locally trained supervised regression and unsupervised anomaly detection for workforce intelligence.",
    version="2.1.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory Model Registry
registry = {
    "task_regressor": None,
    "task_scaler": None,
    "task_report": None,
    "project_stats": None,
    "iso_forest": None,
    "workload_scaler": None,
    "workload_meta": None,
    "dept_baselines": None,
    "started_at": time.time()
}

@app.on_event("startup")
def load_models():
    print("⏳ Loading serialized ML models from disk...")
    try:
        registry["task_regressor"] = joblib.load(os.path.join(MODELS_DIR, "task_duration_best_model.joblib"))
        registry["task_scaler"] = joblib.load(os.path.join(MODELS_DIR, "task_duration_scaler.joblib"))
        
        with open(os.path.join(MODELS_DIR, "task_duration_evaluation_report.json"), "r") as f:
            registry["task_report"] = json.load(f)
            
        with open(os.path.join(MODELS_DIR, "project_baseline_stats.json"), "r") as f:
            registry["project_stats"] = json.load(f)

        registry["iso_forest"] = joblib.load(os.path.join(MODELS_DIR, "workload_isolation_forest.joblib"))
        registry["workload_scaler"] = joblib.load(os.path.join(MODELS_DIR, "workload_scaler.joblib"))

        with open(os.path.join(MODELS_DIR, "workload_anomaly_metadata.json"), "r") as f:
            registry["workload_meta"] = json.load(f)

        with open(os.path.join(MODELS_DIR, "department_baseline_stats.json"), "r") as f:
            registry["dept_baselines"] = json.load(f)

        print("✅ All ML models and statistical artifacts loaded successfully.")
    except Exception as e:
        print(f"❌ Error loading ML models: {e}")
        raise e

# ── Schemas ──────────────────────────────────────────────────────────────────
class TaskDurationRequest(BaseModel):
    task_title: Optional[str] = Field(default="Untitled Task", description="Administrative tracking label (does not alter regression feature vector)")
    planned_hours: float = Field(default=0.0, ge=0.0, description="Planned or estimated duration in hours")
    project_id: Optional[str] = Field(default=None, description="Project identifier to look up historical completion priors")
    is_container: bool = Field(default=False, description="Whether task is an aggregate/milestone container")
    has_parent: bool = Field(default=False, description="Whether task is a subtask of another task")
    department: Optional[str] = Field(default="Engineering", description="Departmental organizational scope")

class TaskDurationResponse(BaseModel):
    task_title: str
    predicted_duration_hours: float
    predicted_duration_minutes: int
    unit: str = "hours"
    confidence_interval_hours: List[float] = Field(description="Nominal planning range [lower, upper] in hours (retained for backward compatibility)")
    planning_range_hours: Optional[List[float]] = Field(default=None, description="Nominal planning range [lower, upper] in hours based on expected completion variance")
    model_name: str
    model_version: str
    is_cold_start_fallback: bool
    fallback_reason: Optional[str] = None
    project_prior_median: float

class WorkloadAnomalyRequest(BaseModel):
    user_id: Optional[str] = "anonymous"
    department: Optional[str] = "Engineering"
    daily_mean_hours: Optional[float] = None
    daily_std_hours: Optional[float] = None
    daily_max_hours: Optional[float] = None
    weekly_hours: Optional[float] = None
    overtime_ratio: Optional[float] = None
    weekend_ratio: Optional[float] = None
    days_logged: int = Field(default=0, ge=0)

class WorkloadAnomalyResponse(BaseModel):
    user_id: str
    department: str
    anomaly_score: float
    anomaly_category: str  # Normal Workload, Elevated Workload, High Workload Anomaly
    is_anomaly: bool
    contributing_indicators: List[str]
    is_cold_start_fallback: bool
    fallback_reason: Optional[str] = None
    disclaimer: str
    analyzed_metrics: Dict[str, float]

# ── Endpoints ────────────────────────────────────────────────────────────────
@app.get("/health")
def health_check():
    uptime_sec = int(time.time() - registry["started_at"])
    models_ready = bool(registry["task_regressor"] and registry["iso_forest"])
    return {
        "status": "healthy" if models_ready else "degraded",
        "service": "SWMI Python Machine Learning Microservice",
        "port": 8000,
        "uptime_seconds": uptime_sec,
        "models_loaded": {
            "task_duration_regressor": registry["task_report"]["champion_model"] if registry["task_report"] else None,
            "workload_anomaly_detector": "IsolationForest(contamination=0.08)" if registry["iso_forest"] else None
        },
        "dataset_source": "Figshare Gryzzly Dataset (DOI: 10.6084/m9.figshare.28114247.v2)"
    }

@app.get("/metrics")
def get_model_metrics():
    if not registry["task_report"] or not registry["workload_meta"]:
        raise HTTPException(status_code=503, detail="Models not loaded yet.")
    return {
        "task_duration_regression": registry["task_report"],
        "workload_anomaly_detection": registry["workload_meta"],
        "retrieved_at": datetime.utcnow().isoformat() + "Z"
    }

@app.post("/predict/task-duration", response_model=TaskDurationResponse)
def predict_task_duration(req: TaskDurationRequest):
    if not registry["task_regressor"]:
        raise HTTPException(status_code=503, detail="Model service not ready.")

    now = datetime.utcnow()
    weekday = now.weekday()
    month = now.month

    # Project historical prior lookup
    is_fallback = False
    fallback_msg = None
    global_median = registry["project_stats"]["global_median"]
    proj_map = registry["project_stats"]["projects"]

    if req.project_id and req.project_id in proj_map:
        proj_prior = float(proj_map[req.project_id])
    else:
        proj_prior = float(global_median)
        is_fallback = True
        fallback_msg = "Project has no historical task telemetry. Falling back to global dataset baseline prior."

    # Build feature vector
    features = np.array([[
        float(req.planned_hours),
        1 if req.is_container else 0,
        1 if req.has_parent else 0,
        weekday,
        month,
        proj_prior
    ]])

    raw_pred = float(registry["task_regressor"].predict(features)[0])
    
    # Enforce logical boundary: task takes at least 15 mins (0.25h)
    pred_hours = max(0.25, round(raw_pred, 2))
    pred_minutes = int(round(pred_hours * 60))

    # Nominal planning range derived from expected completion variance (~15h on long tasks, tighter on short)
    # Note: Represents nominal planning spread based on model MAE; empirical coverage on heavy-tailed test tasks is ~18%
    mae = registry["task_report"]["evaluation_metrics"][registry["task_report"]["champion_model"]]["MAE_hours"]
    error_margin = max(0.5, round(min(mae * 0.4, pred_hours * 0.35), 2))
    ci_lower = max(0.25, round(pred_hours - error_margin, 2))
    ci_upper = round(pred_hours + error_margin, 2)
    planning_range = [ci_lower, ci_upper]

    return TaskDurationResponse(
        task_title=req.task_title,
        predicted_duration_hours=pred_hours,
        predicted_duration_minutes=pred_minutes,
        unit="hours",
        confidence_interval_hours=planning_range,
        planning_range_hours=planning_range,
        model_name=registry["task_report"]["champion_model"],
        model_version="2.1.0",
        is_cold_start_fallback=is_fallback,
        fallback_reason=fallback_msg,
        project_prior_median=round(proj_prior, 2)
    )

@app.post("/detect/workload-anomaly", response_model=WorkloadAnomalyResponse)
def detect_workload_anomaly(req: WorkloadAnomalyRequest):
    if not registry["iso_forest"]:
        raise HTTPException(status_code=503, detail="Anomaly model service not ready.")

    dept = req.department or "Engineering"
    is_fallback = False
    fallback_msg = None

    # Cold-start fallback detection for live employees with < 5 logged days
    if req.days_logged < 5 or req.daily_mean_hours is None:
        is_fallback = True
        fallback_msg = f"Insufficient operational history ({req.days_logged} days logged, minimum 5 required). Calibrated using {dept} baseline."
        baseline = registry["dept_baselines"].get(dept, registry["dept_baselines"]["Global_Default"])
        mean_h = float(baseline["daily_mean_hours"])
        std_h = float(baseline["daily_std_hours"])
        max_h = float(baseline["daily_max_hours"])
        weekly_h = float(baseline["weekly_hours_estimate"])
        ot_ratio = float(baseline["overtime_ratio"])
        wk_ratio = float(baseline["weekend_ratio"])
    else:
        mean_h = float(req.daily_mean_hours)
        std_h = float(req.daily_std_hours or 0.0)
        max_h = float(req.daily_max_hours or mean_h)
        weekly_h = float(req.weekly_hours or (mean_h * 5.0))
        ot_ratio = float(req.overtime_ratio or 0.0)
        wk_ratio = float(req.weekend_ratio or 0.0)

    # Feature vector
    X = np.array([[mean_h, std_h, max_h, weekly_h, ot_ratio, wk_ratio]])
    X_scaled = registry["workload_scaler"].transform(X)

    raw_score = float(registry["iso_forest"].decision_function(X_scaled)[0])
    raw_pred = int(registry["iso_forest"].predict(X_scaled)[0])

    min_s = registry["workload_meta"]["score_calibration"]["min_score"]
    max_s = registry["workload_meta"]["score_calibration"]["max_score"]
    
    # Normalized Anomaly Index [0 - 100]
    anomaly_index = float(np.clip(((max_s - raw_score) / (max_s - min_s + 1e-6)) * 100.0, 0.0, 100.0))
    anomaly_index = round(anomaly_index, 1)

    # Classification
    if anomaly_index < 45.0:
        category = "Normal Workload"
        is_anom = False
    elif anomaly_index < 70.0:
        category = "Elevated Workload"
        is_anom = False
    else:
        category = "High Workload Anomaly"
        is_anom = True

    # Identify contributing factors
    indicators = []
    if ot_ratio >= 0.25:
        indicators.append(f"Frequent daily overtime ({int(ot_ratio*100)}% of work sessions exceed 8.5 hours)")
    if wk_ratio >= 0.15:
        indicators.append(f"Weekend work telemetry detected ({int(wk_ratio*100)}% of activity)")
    if max_h >= 11.0:
        indicators.append(f"Extreme single-day workload spike ({max_h:.1f} hours logged)")
    if std_h >= 2.5:
        indicators.append(f"High working-hour volatility (std dev {std_h:.1f}h indicates erratic schedule)")
    if weekly_h >= 50.0:
        indicators.append(f"Excessive cumulative weekly load ({weekly_h:.1f} hours/week)")

    if not indicators:
        indicators.append("Work pattern remains within standard historical operating thresholds.")

    return WorkloadAnomalyResponse(
        user_id=req.user_id or "anonymous",
        department=dept,
        anomaly_score=anomaly_index,
        anomaly_category=category,
        is_anomaly=is_anom,
        contributing_indicators=indicators,
        is_cold_start_fallback=is_fallback,
        fallback_reason=fallback_msg,
        disclaimer="Workload anomaly detection evaluates statistical work patterns only. It is NOT a medical burnout diagnosis or psychological assessment.",
        analyzed_metrics={
            "daily_mean_hours": round(mean_h, 2),
            "daily_std_hours": round(std_h, 2),
            "daily_max_hours": round(max_h, 2),
            "weekly_hours_estimate": round(weekly_h, 2),
            "overtime_ratio": round(ot_ratio, 2),
            "weekend_ratio": round(wk_ratio, 2)
        }
    )

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
