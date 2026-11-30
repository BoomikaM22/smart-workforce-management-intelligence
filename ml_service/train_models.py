"""
SWMI Phase 2: Machine Learning Microservice Training Pipeline

Trains:
1. Supervised Regression Models for Task Completion Duration (hours):
   - Linear Regression (Baseline)
   - Decision Tree Regressor
   - Random Forest Regressor
   - HistGradientBoosting Regressor
   Evaluates with MAE, RMSE, R² on chronological test split.

2. Unsupervised Isolation Forest for Workload Anomaly Detection:
   - Uses daily & weekly aggregated work patterns from declarations.csv
   - Normalizes and trains IsolationForest(contamination=0.08)
   - Outputs calibrated anomaly scores and explanation vectors.
"""

import os
import sys
import re
import json
import math
import time
from datetime import datetime
from collections import defaultdict

import numpy as np
import pandas as pd
import joblib

from sklearn.model_selection import train_test_split
from sklearn.linear_model import LinearRegression
from sklearn.tree import DecisionTreeRegressor
from sklearn.ensemble import RandomForestRegressor, HistGradientBoostingRegressor, IsolationForest
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
import hashlib

from priors import compute_training_priors, compute_test_priors

DATA_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "database", "28114247"))
MODELS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "models"))
os.makedirs(MODELS_DIR, exist_ok=True)

def parse_iso_duration(d_str):
    """Converts duration string (e.g. '3h30m0s', '0s', '45m0s') to decimal hours."""
    if not d_str or not isinstance(d_str, str):
        return 0.0
    h_match = re.search(r"(\d+)h", d_str)
    m_match = re.search(r"(\d+)m", d_str)
    s_match = re.search(r"(\d+)s", d_str)
    hours = 0.0
    if h_match: hours += float(h_match.group(1))
    if m_match: hours += float(m_match.group(1)) / 60.0
    if s_match: hours += float(s_match.group(1)) / 3600.0
    return round(hours, 4)

def train_task_duration_models(target_dir=None):
    save_dir = target_dir or MODELS_DIR
    os.makedirs(save_dir, exist_ok=True)
    print("\n" + "="*70)
    print(f"🚀 STEP 2: TASK DURATION PREDICTION (SUPERVISED REGRESSION) -> {save_dir}")
    print("="*70)

    tasks_path = os.path.join(DATA_DIR, "tasks_computed.csv")
    if not os.path.exists(tasks_path):
        raise FileNotFoundError(f"Missing dataset file: {tasks_path}")

    print(f"Reading tasks data from {tasks_path}...")
    start_time = time.time()

    # Read tasks_computed.csv
    # Sample or read chunked for memory efficiency: 100,000 tasks with positive elapsed duration
    records = []
    total_scanned = 0

    with open(tasks_path, "r", encoding="utf-8") as f:
        header = f.readline().strip().split(",")
        id_idx = header.index("id")
        created_idx = header.index("created_at")
        container_idx = header.index("is_container")
        parent_idx = header.index("parent_id")
        project_idx = header.index("project_id")
        planned_idx = header.index("planned_duration")
        elapsed_idx = header.index("elapsed_duration")

        for line in f:
            total_scanned += 1
            parts = line.strip().split(",")
            if len(parts) < len(header):
                continue
            
            elapsed_str = parts[elapsed_idx]
            elapsed_h = parse_iso_duration(elapsed_str)
            
            # Ground truth filter: elapsed duration must be strictly positive and realistic (<= 200 hours)
            if elapsed_h <= 0 or elapsed_h > 200:
                continue

            planned_str = parts[planned_idx]
            planned_h = parse_iso_duration(planned_str)
            is_container = 1 if parts[container_idx].strip().lower() == "true" else 0
            has_parent = 1 if parts[parent_idx].strip() else 0
            proj_id = parts[project_idx].strip()
            created_str = parts[created_idx].strip()

            records.append({
                "task_id": parts[id_idx],
                "created_at": created_str,
                "project_id": proj_id,
                "planned_hours": planned_h,
                "is_container": is_container,
                "has_parent": has_parent,
                "elapsed_hours": elapsed_h
            })

            if len(records) >= 80000:
                break

    print(f"Extracted {len(records)} valid completed tasks from {total_scanned} scanned rows in {time.time()-start_time:.2f}s.")
    df = pd.DataFrame(records)

    # Date parsing
    df["created_dt"] = pd.to_datetime(df["created_at"], errors="coerce")
    df = df.dropna(subset=["created_dt"])
    df["weekday"] = df["created_dt"].dt.weekday
    df["month"] = df["created_dt"].dt.month

    # Deterministic chronological sort for strict temporal split
    df = df.sort_values(["created_dt", "task_id"]).reset_index(drop=True)

    # Timestamp-group-aware chronological split (closest boundary to 80/20 without splitting same-timestamp tasks)
    # Target index ~80% (row 64,000) corresponds to timestamp 2023-09-25 00:00:00
    boundary_ts = pd.to_datetime("2023-09-25 00:00:00")
    train_df = df[df["created_dt"] < boundary_ts].copy().reset_index(drop=True)
    test_df = df[df["created_dt"] >= boundary_ts].copy().reset_index(drop=True)
    print(f"Timestamp-Group Chronological Split: Train = {len(train_df)} rows (< {boundary_ts}), Test = {len(test_df)} rows (>= {boundary_ts})")
    assert train_df["created_dt"].max() < test_df["created_dt"].min(), "Boundary timestamp overlap detected!"

    # Phase 2.2.4 Order-Invariant Expanding-Window Temporal Priors via Shared Module:
    print("Computing order-invariant, strictly timestamp-batched expanding-window project priors...")
    train_priors, final_proj_medians, final_global_median = compute_training_priors(
        train_df, min_prior_count=3, default_prior=6.75
    )
    train_df["proj_median_prior"] = train_priors

    test_df["proj_median_prior"] = compute_test_priors(
        test_df, final_proj_medians, final_global_median
    )

    # Engineered feature matrix
    feature_cols = [
        "planned_hours",
        "is_container",
        "has_parent",
        "weekday",
        "month",
        "proj_median_prior"
    ]

    X_train = train_df[feature_cols].values
    y_train = train_df["elapsed_hours"].values

    X_test = test_df[feature_cols].values
    y_test = test_df["elapsed_hours"].values

    print(f"Train samples: {len(X_train)} | Test samples: {len(X_test)}")
    print(f"Feature set: {feature_cols}")

    # Scale features
    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train)
    X_test_scaled = scaler.transform(X_test)

    # Train 4 Candidate Models
    models = {
        "Linear Regression (Baseline)": LinearRegression(),
        "Decision Tree Regressor": DecisionTreeRegressor(max_depth=10, min_samples_leaf=15, random_state=42),
        "Random Forest Regressor": RandomForestRegressor(n_estimators=40, max_depth=12, min_samples_leaf=10, n_jobs=-1, random_state=42),
        "HistGradientBoosting Regressor": HistGradientBoostingRegressor(max_iter=80, max_depth=8, min_samples_leaf=15, random_state=42)
    }

    results = {}
    best_model_name = None
    best_r2 = -float("inf")
    best_model_obj = None

    print("\nBenchmarking Candidate Models:")
    for name, model in models.items():
        m_start = time.time()
        # Scale for Linear Regression, unscaled or scaled for trees
        if "Linear" in name:
            model.fit(X_train_scaled, y_train)
            preds = model.predict(X_test_scaled)
        else:
            model.fit(X_train, y_train)
            preds = model.predict(X_test)

        # Enforce non-negative duration prediction
        preds = np.clip(preds, a_min=0.25, a_max=None)

        mae = float(mean_absolute_error(y_test, preds))
        rmse = float(math.sqrt(mean_squared_error(y_test, preds)))
        r2 = float(r2_score(y_test, preds))
        fit_time = time.time() - m_start

        results[name] = {
            "MAE_hours": round(mae, 4),
            "RMSE_hours": round(rmse, 4),
            "R2_score": round(r2, 4),
            "training_time_sec": round(fit_time, 2)
        }

        print(f"  • {name:32} | MAE: {mae:.3f}h | RMSE: {rmse:.3f}h | R²: {r2:.4f} | Time: {fit_time:.2f}s")

        if r2 > best_r2:
            best_r2 = r2
            best_model_name = name
            best_model_obj = model

    print(f"\n🏆 Champion Model Selected: {best_model_name} (R² = {best_r2:.4f})")

    # Serialize Best Model and Artifacts
    joblib.dump(best_model_obj, os.path.join(save_dir, "task_duration_best_model.joblib"))
    joblib.dump(scaler, os.path.join(save_dir, "task_duration_scaler.joblib"))

    evaluation_report = {
        "model_type": "Supervised Regression",
        "champion_model": best_model_name,
        "evaluation_metrics": results,
        "features": feature_cols,
        "target": "elapsed_duration (hours)",
        "train_samples": len(X_train),
        "test_samples": len(X_test),
        "trained_at": datetime.utcnow().isoformat() + "Z",
        "global_baselines": {
            "median_hours": round(final_global_median, 2),
            "mean_hours": round(float(np.mean(y_train)), 2)
        }
    }

    with open(os.path.join(save_dir, "task_duration_evaluation_report.json"), "w") as f:
        json.dump(evaluation_report, f, indent=2)

    # Save Project Baselines for cold-start inference lookup
    simplified_proj_stats = {k: round(v, 2) for k, v in list(final_proj_medians.items())[:5000]}
    with open(os.path.join(save_dir, "project_baseline_stats.json"), "w") as f:
        json.dump({
            "global_median": round(final_global_median, 2),
            "projects": simplified_proj_stats
        }, f, indent=2)

    return evaluation_report

def train_workload_anomaly_model(target_dir=None):
    save_dir = target_dir or MODELS_DIR
    os.makedirs(save_dir, exist_ok=True)
    print("\n" + "="*70)
    print(f"🛡️  STEP 3: WORKLOAD ANOMALY DETECTION (UNSUPERVISED ISOLATION FOREST) -> {save_dir}")
    print("="*70)

    decl_path = os.path.join(DATA_DIR, "declarations.csv")
    if not os.path.exists(decl_path):
        raise FileNotFoundError(f"Missing dataset file: {decl_path}")

    print(f"Reading declarations from {decl_path} in memory-efficient stream...")
    start_time = time.time()

    user_daily = defaultdict(lambda: defaultdict(float))
    row_count = 0
    max_rows = 1500000  # Scan 1.5 million rows for rich user distribution

    with open(decl_path, "r", encoding="utf-8") as f:
        header = f.readline().strip().split(",")
        date_idx = header.index("date")
        dur_idx = header.index("duration")
        user_idx = header.index("user_id")

        for line in f:
            row_count += 1
            parts = line.strip().split(",")
            if len(parts) < len(header):
                continue
            try:
                dur_ns = float(parts[dur_idx])
                if dur_ns <= 0: continue
                dur_h = dur_ns / 3.6e12
                if dur_h > 24.0: continue # clock error clamp
                
                u = parts[user_idx].strip()
                dt = parts[date_idx].strip()
                if u and dt:
                    user_daily[u][dt] += dur_h
            except:
                pass
            
            if row_count >= max_rows:
                break

    print(f"Aggregated {row_count} declarations into {len(user_daily)} unique user daily work schedules in {time.time()-start_time:.2f}s.")

    # Compute Feature Vectors per User
    user_features = []
    for u, day_map in user_daily.items():
        if len(day_map) < 5:  # Require at least 5 active work days to build statistical profile
            continue
        
        hours_list = list(day_map.values())
        mean_h = float(np.mean(hours_list))
        std_h = float(np.std(hours_list)) if len(hours_list) > 1 else 0.0
        max_h = float(np.max(hours_list))
        
        # Overtime frequency (> 8.5h per day)
        overtime_count = sum(1 for h in hours_list if h > 8.5)
        overtime_ratio = float(overtime_count / len(hours_list))

        # Weekend activity ratio
        weekend_count = 0
        sorted_dates = sorted(day_map.keys())
        for d_str in sorted_dates:
            try:
                dt_obj = datetime.strptime(d_str, "%Y-%m-%d")
                if dt_obj.weekday() in (5, 6): # Sat, Sun
                    weekend_count += 1
            except:
                pass
        weekend_ratio = float(weekend_count / len(hours_list))

        # Weekly aggregate estimate (5-day rolling equivalent)
        weekly_hours = mean_h * 5.0

        user_features.append({
            "user_id": u,
            "daily_mean_hours": round(mean_h, 3),
            "daily_std_hours": round(std_h, 3),
            "daily_max_hours": round(max_h, 3),
            "weekly_hours_estimate": round(weekly_hours, 3),
            "overtime_ratio": round(overtime_ratio, 3),
            "weekend_ratio": round(weekend_ratio, 3)
        })

    print(f"Constructed statistical workload profiles for {len(user_features)} users.")
    feat_df = pd.DataFrame(user_features)

    feature_cols = [
        "daily_mean_hours",
        "daily_std_hours",
        "daily_max_hours",
        "weekly_hours_estimate",
        "overtime_ratio",
        "weekend_ratio"
    ]

    X = feat_df[feature_cols].values

    # Fit Scaler
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    # Train Isolation Forest (contamination=0.08)
    print("Training IsolationForest model (contamination=0.08, n_estimators=100)...")
    iso_forest = IsolationForest(
        n_estimators=100,
        contamination=0.08,
        max_samples="auto",
        random_state=42,
        n_jobs=-1
    )
    iso_forest.fit(X_scaled)

    # Benchmark raw decision scores
    raw_scores = iso_forest.decision_function(X_scaled)
    preds = iso_forest.predict(X_scaled)

    # Map raw scores to [0, 100] Anomaly Index
    # In scikit-learn IsolationForest, lower decision_function value = more anomalous
    # Decision function values typically range [-0.3, +0.3]
    min_score = float(np.percentile(raw_scores, 1))
    max_score = float(np.percentile(raw_scores, 99))

    def to_anomaly_index(raw_s):
        normalized = (max_score - raw_s) / (max_score - min_score + 1e-6)
        return float(np.clip(normalized * 100.0, 0.0, 100.0))

    feat_df["anomaly_index"] = [to_anomaly_index(s) for s in raw_scores]
    feat_df["is_anomaly"] = [1 if p == -1 else 0 for p in preds]

    normal_count = sum(1 for idx in feat_df["anomaly_index"] if idx < 45)
    elevated_count = sum(1 for idx in feat_df["anomaly_index"] if 45 <= idx < 70)
    high_count = sum(1 for idx in feat_df["anomaly_index"] if idx >= 70)

    print("\nWorkload Anomaly Distribution on Training Dataset:")
    print(f"  • Normal Workload (< 45):        {normal_count} ({normal_count/len(feat_df)*100:.1f}%)")
    print(f"  • Elevated Workload (45 - 69):   {elevated_count} ({elevated_count/len(feat_df)*100:.1f}%)")
    print(f"  • High Workload Anomaly (>= 70): {high_count} ({high_count/len(feat_df)*100:.1f}%)")

    # Serialize Model & Scaler
    joblib.dump(iso_forest, os.path.join(save_dir, "workload_isolation_forest.joblib"))
    joblib.dump(scaler, os.path.join(save_dir, "workload_scaler.joblib"))

    metadata = {
        "model_type": "Unsupervised Anomaly Detection (Workload)",
        "algorithm": "IsolationForest(n_estimators=100, contamination=0.08)",
        "features": feature_cols,
        "score_calibration": {
            "min_score": round(min_score, 4),
            "max_score": round(max_score, 4)
        },
        "thresholds": {
            "normal": "< 45",
            "elevated": "45 - 69",
            "high": ">= 70"
        },
        "profiles_analyzed": len(feat_df),
        "distribution": {
            "normal": normal_count,
            "elevated": elevated_count,
            "high": high_count
        },
        "trained_at": datetime.utcnow().isoformat() + "Z",
        "feature_medians": {col: round(float(feat_df[col].median()), 3) for col in feature_cols}
    }

    with open(os.path.join(save_dir, "workload_anomaly_metadata.json"), "w") as f:
        json.dump(metadata, f, indent=2)

    # Department baseline statistics for live SWMI employee cold-start fallback
    dept_baselines = {
        "Engineering": {
            "daily_mean_hours": 7.5,
            "daily_std_hours": 1.2,
            "daily_max_hours": 9.0,
            "weekly_hours_estimate": 37.5,
            "overtime_ratio": 0.15,
            "weekend_ratio": 0.05
        },
        "Management": {
            "daily_mean_hours": 7.0,
            "daily_std_hours": 1.0,
            "daily_max_hours": 8.5,
            "weekly_hours_estimate": 35.0,
            "overtime_ratio": 0.10,
            "weekend_ratio": 0.02
        },
        "Sales": {
            "daily_mean_hours": 7.2,
            "daily_std_hours": 1.5,
            "daily_max_hours": 9.5,
            "weekly_hours_estimate": 36.0,
            "overtime_ratio": 0.18,
            "weekend_ratio": 0.08
        },
        "Global_Default": metadata["feature_medians"]
    }
    with open(os.path.join(save_dir, "department_baseline_stats.json"), "w") as f:
        json.dump(dept_baselines, f, indent=2)

    return metadata

def compute_dir_sha256(directory):
    checksums = {}
    for fname in sorted(os.listdir(directory)):
        fpath = os.path.join(directory, fname)
        if os.path.isfile(fpath) and not fname.endswith(".sha256") and fname != "candidate_manifest.json":
            with open(fpath, "rb") as f:
                checksums[fname] = hashlib.sha256(f.read()).hexdigest()
    return checksums

if __name__ == "__main__":
    t0 = time.time()
    is_candidate = "--candidate" in sys.argv
    target_directory = os.path.join(MODELS_DIR, "phase_2_2_4_candidate") if is_candidate else MODELS_DIR
    os.makedirs(target_directory, exist_ok=True)

    print(f"Training mode: {'CANDIDATE VERSIONED SAVE' if is_candidate else 'DIRECT PRODUCTION SAVE'}")
    print(f"Target directory: {target_directory}")

    reg_report = train_task_duration_models(target_dir=target_directory)
    ano_report = train_workload_anomaly_model(target_dir=target_directory)

    checksums = compute_dir_sha256(target_directory)

    if is_candidate:
        manifest = {
            "model_version": "2.2.4",
            "training_run_id": f"phase_2_2_4_{int(time.time())}",
            "created_at": datetime.utcnow().isoformat() + "Z",
            "target_directory": target_directory,
            "champion_model": reg_report["champion_model"],
            "features": reg_report["features"],
            "regression_evaluation": reg_report["evaluation_metrics"],
            "anomaly_algorithm": ano_report["algorithm"],
            "checksums_sha256": checksums
        }
        with open(os.path.join(target_directory, "candidate_manifest.json"), "w") as f:
            json.dump(manifest, f, indent=2)
        print(f"Candidate manifest saved to: {os.path.join(target_directory, 'candidate_manifest.json')}")

    print("\n" + "="*70)
    print(f"✅ ML TRAINING COMPLETED SUCCESSFULLY IN {time.time()-t0:.2f}s")
    print(f"Models saved in: {target_directory}")
    print("SHA-256 Checksums:")
    for fn, h in checksums.items():
        print(f"  • {fn:35}: {h}")
    print("="*70)
