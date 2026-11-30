"""
SWMI ML Microservice — Production Priors Module (ml_service/priors.py)
Provides mathematically deterministic, order-invariant, zero-leakage expanding-window
project and global prior calculations with fail-safe task identifier validation.

Core Invariants Enforced:
1. Fail-Safe Task Identity: 'task_id' is mandatory. Missing, null, empty, or duplicate
   task IDs are strictly rejected with clear ValueError exceptions.
2. Strict Temporal Precedence: Prior(Task at T) depends exclusively on completed
   tasks with timestamps strictly earlier than T (< T).
3. Simultaneous Task Isolation: Tasks sharing timestamp T receive identical priors
   and cannot observe or leak peer targets from timestamp T.
4. Deterministic Tie-Breaking & Order Invariance: Within any timestamp batch, tasks are
   ordered deterministically by the unique 'task_id'. Permutations/shuffling of input
   rows yield bit-for-bit identical global and project priors.
5. Zero Target Dependency in Sorting: Target values ('elapsed_hours') are NEVER used
   as sorting or tie-breaking keys.
6. Window Truncation Stability: The rolling 500-observation global history window
   retains its exact statistical meaning while remaining invariant to input row ordering.
7. Partition Isolation: Test partition targets never enter training or test prior histories.
8. Minimum Project History: Projects require at least 3 historical observations to form
   a project median; otherwise they deterministically fallback to global history.
9. Initial Fallback: Fixed dataset baseline of 6.75h when zero historical observations exist.
"""

from collections import defaultdict
from typing import Dict, List, Tuple, Optional
import numpy as np
import pandas as pd


def validate_task_identifiers(df: pd.DataFrame) -> None:
    """
    Validates that task_id exists, contains no nulls, no empty strings,
    and has zero duplicate identifiers across the entire input DataFrame.
    
    Raises:
        ValueError: If task_id column is missing, or contains null, empty, or duplicate values.
    """
    if "task_id" not in df.columns:
        raise ValueError("Validation Error: 'task_id' column is required for deterministic prior calculation.")

    # Check for null / NaN values
    null_mask = df["task_id"].isnull()
    if null_mask.any():
        null_count = int(null_mask.sum())
        raise ValueError(
            f"Validation Error: 'task_id' contains {null_count} null/NaN values. "
            "All tasks must possess a valid, non-null identifier."
        )

    # Check for empty or whitespace-only strings
    task_id_str = df["task_id"].astype(str).str.strip()
    empty_mask = (task_id_str == "") | (task_id_str.str.lower() == "none") | (task_id_str.str.lower() == "nan")
    if empty_mask.any():
        empty_count = int(empty_mask.sum())
        raise ValueError(
            f"Validation Error: 'task_id' contains {empty_count} empty or whitespace-only values. "
            "All task IDs must be non-empty strings."
        )

    # Check for duplicates (within timestamp batches or across timestamps)
    dup_mask = df["task_id"].duplicated(keep=False)
    if dup_mask.any():
        dup_rows = df[dup_mask]
        dup_sample = list(dup_rows["task_id"].unique()[:5])
        num_dup_ids = len(dup_rows["task_id"].unique())
        
        # Distinguish between intra-timestamp and cross-timestamp duplicates for clear error reporting
        if "created_dt" in df.columns and dup_rows.duplicated(subset=["created_dt", "task_id"]).any():
            raise ValueError(
                f"Validation Error: Duplicate task_id detected within the same timestamp batch "
                f"({num_dup_ids} duplicate IDs, e.g. {dup_sample}). "
                "Task IDs must be globally unique to guarantee deterministic order invariance."
            )
        else:
            raise ValueError(
                f"Validation Error: Duplicate task_id detected across different timestamps "
                f"({num_dup_ids} duplicate IDs, e.g. {dup_sample}). "
                "Task IDs must be globally unique to guarantee deterministic order invariance."
            )


def compute_training_priors(
    df: pd.DataFrame,
    min_prior_count: int = 3,
    default_prior: float = 6.75,
    window_size: int = 500
) -> Tuple[List[float], Dict[str, float], float]:
    """
    Computes deterministic, order-invariant temporal project and global priors for training tasks.

    Args:
        df: DataFrame containing 'created_dt', 'task_id', 'project_id', and 'elapsed_hours'.
        min_prior_count: Minimum historical completed tasks required for a project median (default: 3).
        default_prior: Fallback prior when no historical observations exist (default: 6.75).
        window_size: Rolling observation window for recent global history median (default: 500).

    Returns:
        priors: List of calculated priors (hours) corresponding exactly to the row order of input df.
        final_proj_medians: Dict mapping project_id to historical median for projects with >= min_prior_count.
        final_global_median: Final global median across training history for test fallback.
        
    Raises:
        ValueError: If 'task_id' is missing, contains nulls/empty strings, or contains duplicate values.
    """
    # 1. Strict Fail-Safe Identifier Validation
    validate_task_identifiers(df)

    # Preserve original input indexing so output matches the caller's row order
    original_index = df.index
    work_df = df.copy()

    # 2. Deterministic Tie-Breaking (Strictly timestamp and task_id; NO target values used)
    sort_cols = ["created_dt", "task_id"]
    work_df = work_df.sort_values(sort_cols)

    proj_history = defaultdict(list)
    global_history = []
    priors_map = {}

    # 3. Group by unique timestamp T in strict chronological order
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
        # Within batch dt, tasks are already sorted by unique task_id.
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
