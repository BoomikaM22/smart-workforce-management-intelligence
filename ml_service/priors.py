"""
SWMI ML Microservice — Production Priors Module (ml_service/priors.py)
Provides mathematically deterministic, order-invariant, zero-leakage expanding-window
project and global prior calculations.

Core Invariants Enforced:
1. Strict Temporal Precedence: Prior(Task at T) depends exclusively on completed
   tasks with timestamps strictly earlier than T (< T).
2. Simultaneous Task Isolation: Tasks sharing timestamp T receive identical priors
   and cannot observe or leak peer targets from timestamp T.
3. Deterministic Tie-Breaking & Order Invariance: Within any timestamp batch, tasks are
   ordered deterministically by a stable unique task identifier (UUID 'task_id').
   Permutations/shuffling of input rows yield bit-for-bit identical global and project priors.
4. Window Truncation Stability: The rolling 500-observation global history window
   retains its exact statistical meaning while remaining invariant to input row ordering.
5. Partition Isolation: Test partition targets never enter training or test prior histories.
6. Minimum Project History: Projects require at least 3 historical observations to form
   a project median; otherwise they deterministically fallback to global history.
7. Initial Fallback: Fixed dataset baseline of 6.75h when zero historical observations exist.
"""

from collections import defaultdict
from typing import Dict, List, Tuple, Optional
import numpy as np
import pandas as pd


def compute_training_priors(
    df: pd.DataFrame,
    min_prior_count: int = 3,
    default_prior: float = 6.75,
    window_size: int = 500
) -> Tuple[List[float], Dict[str, float], float]:
    """
    Computes deterministic, order-invariant temporal project and global priors for training tasks.

    Args:
        df: DataFrame containing at least 'created_dt', 'project_id', and 'elapsed_hours'.
            May optionally contain 'task_id' for stable tie-breaking within timestamp groups.
        min_prior_count: Minimum historical completed tasks required for a project median (default: 3).
        default_prior: Fallback prior when no historical observations exist (default: 6.75).
        window_size: Rolling observation window for recent global history median (default: 500).

    Returns:
        priors: List of calculated priors (hours) corresponding exactly to the row order of input df.
        final_proj_medians: Dict mapping project_id to historical median for projects with >= min_prior_count.
        final_global_median: Final global median across training history for test fallback.
    """
    # Preserve original input indexing so output matches the caller's row order
    original_index = df.index
    work_df = df.copy()

    # Determine stable tie-breaker:
    # 1. Use 'task_id' if present (unique UUID from dataset schema)
    # 2. Fall back to deterministic combination of elapsed_hours and project_id if task_id not provided
    sort_cols = ["created_dt"]
    if "task_id" in work_df.columns:
        sort_cols.append("task_id")
    else:
        # Secondary deterministic tie-breaker for synthetic datasets without explicit task_id
        sort_cols.extend(["elapsed_hours", "project_id"])

    # Sort deterministically by timestamp, then unique tie-breaker
    work_df = work_df.sort_values(sort_cols)

    proj_history = defaultdict(list)
    global_history = []
    priors_map = {}

    # Group by unique timestamp T in strict chronological order
    for dt, group_indices in work_df.groupby("created_dt", sort=True).groups.items():
        # Global fallback prior: strictly from tasks with timestamp < dt
        if len(global_history) > 0:
            batch_global_prior = float(np.median(global_history[-window_size:]))
        else:
            batch_global_prior = float(default_prior)

        # Step 1: Assign priors to all tasks in timestamp batch dt
        # No task in this batch can observe peer targets from timestamp dt
        batch_proj_priors = {}
        for idx in group_indices:
            p = str(work_df.at[idx, "project_id"])
            if p not in batch_proj_priors:
                hist = proj_history[p]
                if len(hist) >= min_prior_count:
                    batch_proj_priors[p] = float(np.median(hist))
                else:
                    batch_proj_priors[p] = batch_global_prior
            priors_map[idx] = batch_proj_priors[p]

        # Step 2: Append targets to history ONLY AFTER all tasks in batch dt have received priors.
        # Within batch dt, tasks are already sorted by the deterministic tie-breaker (sort_cols).
        # This guarantees that the order in which items enter global_history is strictly deterministic
        # and completely invariant to arbitrary input DataFrame row ordering.
        for idx in group_indices:
            p = str(work_df.at[idx, "project_id"])
            y_val = float(work_df.at[idx, "elapsed_hours"])
            proj_history[p].append(y_val)
            global_history.append(y_val)

    # Compute final frozen baselines for held-out test evaluation
    final_global_median = (
        float(np.median(global_history[-window_size:]))
        if len(global_history) > 0
        else float(default_prior)
    )
    final_proj_medians = {
        p: float(np.median(vals))
        for p, vals in proj_history.items()
        if len(vals) >= min_prior_count
    }

    # Reconstruct priors aligned to the original DataFrame row order
    priors = [priors_map[idx] for idx in original_index]

    return priors, final_proj_medians, final_global_median


def compute_test_priors(
    test_df: pd.DataFrame,
    final_proj_medians: Dict[str, float],
    final_global_median: float
) -> List[float]:
    """
    Assigns frozen training priors to held-out test tasks.
    Guarantees test partition targets never enter training or test prior histories.

    Args:
        test_df: Held-out test DataFrame.
        final_proj_medians: Frozen project medians computed exclusively from training data.
        final_global_median: Frozen global median computed exclusively from training data.

    Returns:
        List of prior duration estimates (hours) corresponding to test_df rows.
    """
    test_priors = []
    for _, row in test_df.iterrows():
        p = str(row["project_id"])
        if p in final_proj_medians:
            test_priors.append(final_proj_medians[p])
        else:
            test_priors.append(final_global_median)
    return test_priors
