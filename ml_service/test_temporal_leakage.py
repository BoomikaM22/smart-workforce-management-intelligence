"""
SWMI Phase 2.2.2: Automated Temporal Leakage Prevention Test Suite

Tests:
1. test_own_target_leakage_prevention: Confirms a task's own target duration is never included in its calculated prior.
2. test_future_target_leakage_prevention: Confirms future tasks (timestamp T2 > T1) cannot influence priors at T1.
3. test_unseen_project_fallback: Confirms projects with < 3 prior tasks deterministically fallback to global history / default prior.
4. test_identical_timestamp_leakage_prevention: Confirms simultaneous tasks sharing timestamp T receive identical priors invariant to row ordering and do not leak peer targets.
5. test_test_target_leakage_prevention: Confirms test partition targets are never ingested into project priors.
"""

import sys
import unittest
import numpy as np
import pandas as pd
from collections import defaultdict

def compute_temporal_priors_batch(df_train, min_prior_count=3, default_prior=6.75):
    """
    Strict timestamp-batched expanding-window project prior computation.
    """
    sorted_df = df_train.sort_values("created_dt").reset_index(drop=True)
    proj_history = defaultdict(list)
    global_history = []
    priors = [None] * len(sorted_df)

    for dt, group_indices in sorted_df.groupby("created_dt", sort=True).groups.items():
        # Global prior strictly from history < dt
        if len(global_history) > 0:
            batch_global_prior = float(np.median(global_history[-500:]))
        else:
            batch_global_prior = default_prior

        # Project priors for this timestamp batch
        batch_proj_priors = {}
        for idx in group_indices:
            p = sorted_df.at[idx, "project_id"]
            if p not in batch_proj_priors:
                hist = proj_history[p]
                if len(hist) >= min_prior_count:
                    batch_proj_priors[p] = float(np.median(hist))
                else:
                    batch_proj_priors[p] = batch_global_prior
            priors[idx] = batch_proj_priors[p]

        # Only append targets AFTER entire batch dt has received priors
        for idx in group_indices:
            p = sorted_df.at[idx, "project_id"]
            y_val = float(sorted_df.at[idx, "elapsed_hours"])
            proj_history[p].append(y_val)
            global_history.append(y_val)

    sorted_df["proj_median_prior"] = priors
    final_global_median = float(np.median(global_history)) if len(global_history) > 0 else default_prior
    final_proj_medians = {p: float(np.median(vals)) for p, vals in proj_history.items() if len(vals) >= min_prior_count}
    return sorted_df, final_proj_medians, final_global_median


class TestTemporalLeakagePrevention(unittest.TestCase):

    def test_own_target_leakage_prevention(self):
        """
        TEST 1: Own-target leakage prevention.
        Task 1 has target 50.0h. Its assigned prior must NOT equal 50.0h.
        """
        data = pd.DataFrame([
            {"created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 50.0},
            {"created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
        ])
        result_df, _, _ = compute_temporal_priors_batch(data)
        
        # Task 0 has no history, should receive default fallback 6.75, NEVER its own 50.0
        self.assertNotEqual(result_df.at[0, "proj_median_prior"], 50.0)
        self.assertEqual(result_df.at[0, "proj_median_prior"], 6.75)
        print("  ✓ PASS: test_own_target_leakage_prevention (Task prior does not reflect own target)")

    def test_future_target_leakage_prevention(self):
        """
        TEST 2: Future-target leakage prevention.
        Tasks at T1 cannot be influenced by an extreme target at future timestamp T2 > T1.
        """
        data = pd.DataFrame([
            {"created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 8.0},
            {"created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 8.0},
            {"created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P1", "elapsed_hours": 8.0},
            {"created_dt": pd.to_datetime("2023-01-04 10:00:00"), "project_id": "P1", "elapsed_hours": 8.0},
            # Future extreme outlier at T5
            {"created_dt": pd.to_datetime("2023-01-05 10:00:00"), "project_id": "P1", "elapsed_hours": 150.0},
        ])
        result_df, _, _ = compute_temporal_priors_batch(data)

        # Prior for Task 3 at 2023-01-04 is median([8.0, 8.0, 8.0]) = 8.0.
        # It must NOT be affected by the future 150.0 at 2023-01-05.
        self.assertEqual(result_df.at[3, "proj_median_prior"], 8.0)
        print("  ✓ PASS: test_future_target_leakage_prevention (Future outlier does not contaminate past priors)")

    def test_unseen_project_fallback(self):
        """
        TEST 3: Fallback for projects without historical tasks.
        An unseen project with 0 prior tasks deterministically receives global median fallback.
        """
        data = pd.DataFrame([
            {"created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P_KNOWN", "elapsed_hours": 12.0},
            {"created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P_KNOWN", "elapsed_hours": 12.0},
            {"created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P_KNOWN", "elapsed_hours": 12.0},
            # New project P_NEW has 0 prior tasks at 2023-01-04
            {"created_dt": pd.to_datetime("2023-01-04 10:00:00"), "project_id": "P_NEW", "elapsed_hours": 20.0},
        ])
        result_df, _, global_med = compute_temporal_priors_batch(data)

        # P_NEW should receive global median of prior tasks [12.0, 12.0, 12.0] = 12.0
        self.assertEqual(result_df.at[3, "proj_median_prior"], 12.0)
        print("  ✓ PASS: test_unseen_project_fallback (Deterministic fallback to global historical median)")

    def test_identical_timestamp_leakage_prevention(self):
        """
        TEST 4: Identical-timestamp leakage prevention.
        Two simultaneous tasks A and B sharing timestamp T must receive IDENTICAL priors.
        Neither task A nor task B may consume the other's target.
        """
        t_same = pd.to_datetime("2023-02-01 10:00:00")
        data = pd.DataFrame([
            # 3 historical tasks establishing median 10.0h
            {"created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            # Simultaneous batch at t_same with divergent targets
            {"created_dt": t_same, "project_id": "P1", "elapsed_hours": 5.0},
            {"created_dt": t_same, "project_id": "P1", "elapsed_hours": 25.0},
            {"created_dt": t_same, "project_id": "P1", "elapsed_hours": 80.0},
        ])
        result_df, _, _ = compute_temporal_priors_batch(data)

        prior_3 = result_df.at[3, "proj_median_prior"]
        prior_4 = result_df.at[4, "proj_median_prior"]
        prior_5 = result_df.at[5, "proj_median_prior"]

        # All 3 simultaneous tasks must have identical priors equal to historical median (10.0h)
        self.assertEqual(prior_3, 10.0)
        self.assertEqual(prior_4, 10.0)
        self.assertEqual(prior_5, 10.0)

        # Reversing the order of simultaneous rows must NOT alter calculated priors
        data_reversed = pd.concat([data.iloc[:3], data.iloc[3:].iloc[::-1]]).reset_index(drop=True)
        res_rev, _, _ = compute_temporal_priors_batch(data_reversed)
        self.assertEqual(res_rev.at[3, "proj_median_prior"], 10.0)
        self.assertEqual(res_rev.at[4, "proj_median_prior"], 10.0)
        self.assertEqual(res_rev.at[5, "proj_median_prior"], 10.0)
        print("  ✓ PASS: test_identical_timestamp_leakage_prevention (Simultaneous tasks receive identical priors without peer leakage)")

    def test_test_target_leakage_prevention(self):
        """
        TEST 5: Test-target leakage prevention.
        Test set targets are NEVER appended to project history when computing test priors.
        """
        train_data = pd.DataFrame([
            {"created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
        ])
        _, proj_medians, global_median = compute_temporal_priors_batch(train_data)

        test_data = pd.DataFrame([
            # Extreme test targets
            {"created_dt": pd.to_datetime("2023-02-01 10:00:00"), "project_id": "P1", "elapsed_hours": 100.0},
            {"created_dt": pd.to_datetime("2023-02-02 10:00:00"), "project_id": "P1", "elapsed_hours": 200.0},
        ])

        test_priors = [proj_medians.get(p, global_median) for p in test_data["project_id"]]

        # Both test tasks must receive training historical median (10.0h), not 100.0 or 200.0
        self.assertEqual(test_priors[0], 10.0)
        self.assertEqual(test_priors[1], 10.0)
        print("  ✓ PASS: test_test_target_leakage_prevention (Test targets never pollute test priors)")


if __name__ == "__main__":
    print("\n" + "="*70)
    print("🧪 RUNNING SWMI TEMPORAL LEAKAGE PREVENTION UNIT TESTS")
    print("="*70)
    suite = unittest.TestLoader().loadTestsFromTestCase(TestTemporalLeakagePrevention)
    runner = unittest.TextTestRunner(verbosity=0)
    result = runner.run(suite)
    print("="*70)
    if result.wasSuccessful():
        print(f"✅ ALL {result.testsRun} TEMPORAL LEAKAGE PREVENTION TESTS PASSED\n")
        sys.exit(0)
    else:
        print(f"❌ {len(result.failures)} FAILURES, {len(result.errors)} ERRORS\n")
        sys.exit(1)
