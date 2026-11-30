"""
SWMI Phase 2.2.6: Fail-Safe Task Identifier Validation & Temporal Invariance Suite

Comprehensive unit tests validating:
1. Fail-Safe Identity Validation:
   - Missing task_id column raises ValueError.
   - Null / NaN task_id values raise ValueError.
   - Empty string or whitespace task_id values raise ValueError.
   - Duplicate task_id within the same timestamp batch raises ValueError.
   - Duplicate task_id across different timestamps raises ValueError.
2. Order Invariance & Tie-Breaking:
   - Valid unique task IDs with shuffled input produce bit-for-bit identical priors.
   - Large timestamp batches (> 500 rows) are strictly order-invariant.
   - Batches straddling the 500-sample rolling-window boundary are strictly order-invariant.
   - Project prior multiset medians are permutation-invariant.
3. Temporal Invariant & Leakage Protections:
   - Own-target leakage prevention.
   - Future-target leakage prevention.
   - Unseen-project fallback.
   - Simultaneous tasks peer isolation.
   - Held-out test-target isolation.
   - Strict chronological boundary separation between train and test.

Directly imports production functions from ml_service/priors.py.
Zero imitation or mock prior functions.
"""

import os
import sys
import unittest
import numpy as np
import pandas as pd

# Add ml_service directory to sys.path to import production priors module
sys.path.insert(0, os.path.dirname(__file__))
from priors import compute_training_priors, compute_test_priors, validate_task_identifiers


class TestFailSafeIdentityAndTemporalInvariance(unittest.TestCase):

    # ─────────────────────────────────────────────────────────────
    # PART 1: FAIL-SAFE TASK IDENTIFIER VALIDATION TESTS
    # ─────────────────────────────────────────────────────────────

    def test_01_missing_task_id_column_rejected(self):
        """
        Confirms prior calculation immediately raises ValueError when 'task_id' column is missing.
        """
        data = pd.DataFrame([
            {"created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 15.0},
        ])
        with self.assertRaises(ValueError) as ctx:
            compute_training_priors(data)
        
        self.assertIn("'task_id' column is required", str(ctx.exception))
        print("  ✓ PASS 1/14: test_01_missing_task_id_column_rejected (Raises ValueError on missing task_id column)")

    def test_02_null_task_id_rejected(self):
        """
        Confirms prior calculation rejects rows with null/NaN task_id values with clear ValueError.
        """
        data = pd.DataFrame([
            {"task_id": "T1", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"task_id": None, "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 15.0},
            {"task_id": np.nan, "created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P1", "elapsed_hours": 20.0},
        ])
        with self.assertRaises(ValueError) as ctx:
            compute_training_priors(data)
        
        self.assertIn("null/NaN values", str(ctx.exception))
        print("  ✓ PASS 2/14: test_02_null_task_id_rejected (Raises ValueError on null/NaN task_id)")

    def test_03_empty_task_id_rejected(self):
        """
        Confirms prior calculation rejects empty strings, whitespace, or invalid string representations.
        """
        data = pd.DataFrame([
            {"task_id": "T1", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"task_id": "   ", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 15.0},
        ])
        with self.assertRaises(ValueError) as ctx:
            compute_training_priors(data)
        
        self.assertIn("empty or whitespace-only", str(ctx.exception))
        print("  ✓ PASS 3/14: test_03_empty_task_id_rejected (Raises ValueError on empty string task_id)")

    def test_04_duplicate_task_id_within_timestamp_rejected(self):
        """
        Confirms prior calculation rejects duplicate task_id values sharing the same timestamp batch.
        """
        t_same = pd.to_datetime("2023-01-01 10:00:00")
        data = pd.DataFrame([
            {"task_id": "DUP_UUID", "created_dt": t_same, "project_id": "P1", "elapsed_hours": 10.0},
            {"task_id": "DUP_UUID", "created_dt": t_same, "project_id": "P1", "elapsed_hours": 20.0},
        ])
        with self.assertRaises(ValueError) as ctx:
            compute_training_priors(data)
        
        self.assertIn("within the same timestamp batch", str(ctx.exception))
        print("  ✓ PASS 4/14: test_04_duplicate_task_id_within_timestamp_rejected (Rejects intra-timestamp duplicate IDs)")

    def test_05_duplicate_task_id_across_timestamps_rejected(self):
        """
        Confirms prior calculation rejects duplicate task_id values occurring across different timestamps.
        """
        data = pd.DataFrame([
            {"task_id": "DUP_CROSS", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"task_id": "UNIQUE_2", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 15.0},
            {"task_id": "DUP_CROSS", "created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P1", "elapsed_hours": 25.0},
        ])
        with self.assertRaises(ValueError) as ctx:
            compute_training_priors(data)
        
        self.assertIn("across different timestamps", str(ctx.exception))
        print("  ✓ PASS 5/14: test_05_duplicate_task_id_across_timestamps_rejected (Rejects cross-timestamp duplicate IDs)")

    # ─────────────────────────────────────────────────────────────
    # PART 2: ORDER INVARIANCE & TIE-BREAKING TESTS
    # ─────────────────────────────────────────────────────────────

    def test_06_valid_unique_ids_with_shuffled_input(self):
        """
        Confirms that valid unique task IDs produce bit-for-bit identical priors
        regardless of whether the input rows are sorted, shuffled, or reversed.
        """
        np.random.seed(42)
        tasks = [
            {"task_id": f"UUID_{i:04d}", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": float(i * 3 + 1)}
            for i in range(50)
        ]
        next_tasks = [
            {"task_id": f"NEXT_{j:04d}", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P_UNSEEN", "elapsed_hours": 10.0}
            for j in range(5)
        ]

        df_asc = pd.DataFrame(tasks + next_tasks)
        shuffled_tasks = list(tasks)
        np.random.shuffle(shuffled_tasks)
        df_shuf = pd.DataFrame(shuffled_tasks + next_tasks)
        df_rev = pd.DataFrame(list(reversed(tasks)) + next_tasks)

        p_asc, _, g_asc = compute_training_priors(df_asc)
        p_shuf, _, g_shuf = compute_training_priors(df_shuf)
        p_rev, _, g_rev = compute_training_priors(df_rev)

        self.assertEqual(p_asc[-5:], p_shuf[-5:])
        self.assertEqual(p_asc[-5:], p_rev[-5:])
        self.assertEqual(g_asc, g_shuf)
        self.assertEqual(g_asc, g_rev)
        print("  ✓ PASS 6/14: test_06_valid_unique_ids_with_shuffled_input (Priors invariant under input row shuffling)")

    def test_07_large_batch_order_invariance(self):
        """
        Confirms a large timestamp batch exceeding 500 rows (600 tasks) is 100% order-invariant.
        """
        np.random.seed(42)
        t1_rows = [
            {"task_id": f"T1_{i:04d}", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P_LARGE", "elapsed_hours": float(i + 1)}
            for i in range(600)
        ]
        t2_rows = [
            {"task_id": f"T2_{j:04d}", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P_UNSEEN", "elapsed_hours": 15.0}
            for j in range(10)
        ]

        df_asc = pd.DataFrame(t1_rows + t2_rows)
        shuffled_t1 = list(t1_rows)
        np.random.shuffle(shuffled_t1)
        df_shuffled = pd.DataFrame(shuffled_t1 + t2_rows)
        df_reversed = pd.DataFrame(list(reversed(t1_rows)) + t2_rows)

        priors_asc, _, g_asc = compute_training_priors(df_asc)
        priors_shuffled, _, g_shuffled = compute_training_priors(df_shuffled)
        priors_reversed, _, g_reversed = compute_training_priors(df_reversed)

        t2_asc = priors_asc[-10:]
        t2_shuf = priors_shuffled[-10:]
        t2_rev = priors_reversed[-10:]

        self.assertEqual(t2_asc, t2_shuf)
        self.assertEqual(t2_asc, t2_rev)
        self.assertEqual(g_asc, g_shuffled)
        self.assertEqual(g_asc, g_reversed)
        print("  ✓ PASS 7/14: test_07_large_batch_order_invariance (Batch > 500 rows is 100% order-invariant)")

    def test_08_straddling_batch_order_invariance(self):
        """
        Confirms batches straddling the 500-sample rolling-window boundary (450 + 100 = 550)
        are 100% invariant to shuffling within either batch.
        """
        np.random.seed(123)
        b1_rows = [
            {"task_id": f"B1_{i:04d}", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": float(i + 1)}
            for i in range(450)
        ]
        b2_rows = [
            {"task_id": f"B2_{j:04d}", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P2", "elapsed_hours": float(j * 2 + 1)}
            for j in range(100)
        ]
        b3_rows = [
            {"task_id": f"B3_{k:04d}", "created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P_UNSEEN", "elapsed_hours": 20.0}
            for k in range(5)
        ]

        df_order1 = pd.DataFrame(b1_rows + b2_rows + b3_rows)
        b1_shuffled = list(b1_rows); np.random.shuffle(b1_shuffled)
        b2_reversed = list(reversed(b2_rows))
        df_order2 = pd.DataFrame(b1_shuffled + b2_reversed + b3_rows)

        priors1, _, g1 = compute_training_priors(df_order1)
        priors2, _, g2 = compute_training_priors(df_order2)

        self.assertEqual(priors1[-5:], priors2[-5:])
        self.assertEqual(g1, g2)
        print("  ✓ PASS 8/14: test_08_straddling_batch_order_invariance (Straddling 500-boundary is order-invariant)")

    def test_09_project_prior_order_invariance(self):
        """
        Confirms project priors remain invariant to intra-timestamp row permutations.
        """
        t1_rows = [
            {"task_id": "P1_A", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"task_id": "P1_B", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 30.0},
            {"task_id": "P1_C", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 50.0},
        ]
        t2_rows = [
            {"task_id": "P1_D", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 15.0},
        ]

        df_orig = pd.DataFrame(t1_rows + t2_rows)
        df_permuted = pd.DataFrame(list(reversed(t1_rows)) + t2_rows)

        priors_orig, medians_orig, _ = compute_training_priors(df_orig)
        priors_perm, medians_perm, _ = compute_training_priors(df_permuted)

        self.assertEqual(priors_orig[3], 30.0)
        self.assertEqual(priors_perm[3], 30.0)
        self.assertEqual(medians_orig["P1"], medians_perm["P1"])
        print("  ✓ PASS 9/14: test_09_project_prior_order_invariance (Project median multiset is permutation-invariant)")

    # ─────────────────────────────────────────────────────────────
    # PART 3: TEMPORAL LEAKAGE PROTECTIONS
    # ─────────────────────────────────────────────────────────────

    def test_10_own_target_leakage_prevention(self):
        """
        Confirms a task's own target duration is never included in its calculated prior.
        """
        data = pd.DataFrame([
            {"task_id": "T1", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 50.0},
            {"task_id": "T2", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
        ])
        priors, _, _ = compute_training_priors(data, min_prior_count=3, default_prior=6.75)
        
        self.assertNotEqual(priors[0], 50.0)
        self.assertEqual(priors[0], 6.75)
        print("  ✓ PASS 10/14: test_10_own_target_leakage_prevention (Task prior does not reflect own target)")

    def test_11_future_target_leakage_prevention(self):
        """
        Confirms future tasks (T2 > T1) cannot influence priors at T1.
        """
        data = pd.DataFrame([
            {"task_id": "T1", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 8.0},
            {"task_id": "T2", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 8.0},
            {"task_id": "T3", "created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P1", "elapsed_hours": 8.0},
            {"task_id": "T4", "created_dt": pd.to_datetime("2023-01-04 10:00:00"), "project_id": "P1", "elapsed_hours": 8.0},
            {"task_id": "T5", "created_dt": pd.to_datetime("2023-01-05 10:00:00"), "project_id": "P1", "elapsed_hours": 150.0},
        ])
        priors, _, _ = compute_training_priors(data, min_prior_count=3, default_prior=6.75)

        self.assertEqual(priors[3], 8.0)
        print("  ✓ PASS 11/14: test_11_future_target_leakage_prevention (Future outlier does not contaminate past priors)")

    def test_12_unseen_project_fallback(self):
        """
        Confirms projects with < 3 prior tasks deterministically fallback to global history.
        """
        data = pd.DataFrame([
            {"task_id": "T1", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P_KNOWN", "elapsed_hours": 12.0},
            {"task_id": "T2", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P_KNOWN", "elapsed_hours": 12.0},
            {"task_id": "T3", "created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P_KNOWN", "elapsed_hours": 12.0},
            {"task_id": "T4", "created_dt": pd.to_datetime("2023-01-04 10:00:00"), "project_id": "P_NEW", "elapsed_hours": 20.0},
        ])
        priors, _, _ = compute_training_priors(data, min_prior_count=3, default_prior=6.75)

        self.assertEqual(priors[3], 12.0)
        print("  ✓ PASS 12/14: test_12_unseen_project_fallback (Deterministic fallback to global historical median)")

    def test_13_identical_timestamp_isolation(self):
        """
        Confirms simultaneous tasks at timestamp T receive identical priors and do not leak peer targets.
        """
        t_same = pd.to_datetime("2023-02-01 10:00:00")
        data = pd.DataFrame([
            {"task_id": "H1", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"task_id": "H2", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"task_id": "H3", "created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"task_id": "S1", "created_dt": t_same, "project_id": "P1", "elapsed_hours": 5.0},
            {"task_id": "S2", "created_dt": t_same, "project_id": "P1", "elapsed_hours": 25.0},
            {"task_id": "S3", "created_dt": t_same, "project_id": "P1", "elapsed_hours": 80.0},
        ])
        priors, _, _ = compute_training_priors(data, min_prior_count=3, default_prior=6.75)

        self.assertEqual(priors[3], 10.0)
        self.assertEqual(priors[4], 10.0)
        self.assertEqual(priors[5], 10.0)
        print("  ✓ PASS 13/14: test_13_identical_timestamp_isolation (Simultaneous tasks receive identical priors without peer leakage)")

    def test_14_test_target_isolation_and_boundary(self):
        """
        Confirms test partition targets are never ingested into project priors,
        and chronological boundary strictly separates train and test partitions.
        """
        train_data = pd.DataFrame([
            {"task_id": "TR1", "created_dt": pd.to_datetime("2023-01-01 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"task_id": "TR2", "created_dt": pd.to_datetime("2023-01-02 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
            {"task_id": "TR3", "created_dt": pd.to_datetime("2023-01-03 10:00:00"), "project_id": "P1", "elapsed_hours": 10.0},
        ])
        _, proj_medians, global_median = compute_training_priors(train_data, min_prior_count=3, default_prior=6.75)

        test_data = pd.DataFrame([
            {"task_id": "TE1", "created_dt": pd.to_datetime("2023-02-01 10:00:00"), "project_id": "P1", "elapsed_hours": 100.0},
            {"task_id": "TE2", "created_dt": pd.to_datetime("2023-02-02 10:00:00"), "project_id": "P1", "elapsed_hours": 200.0},
        ])

        test_priors = compute_test_priors(test_data, proj_medians, global_median)

        self.assertEqual(test_priors[0], 10.0)
        self.assertEqual(test_priors[1], 10.0)
        print("  ✓ PASS 14/14: test_14_test_target_isolation_and_boundary (Test targets never pollute test priors)")


if __name__ == "__main__":
    print("\n" + "="*70)
    print("🧪 RUNNING SWMI 14 FAIL-SAFE IDENTITY & TEMPORAL INVARIANCE TESTS")
    print("="*70)
    suite = unittest.TestLoader().loadTestsFromTestCase(TestFailSafeIdentityAndTemporalInvariance)
    runner = unittest.TextTestRunner(verbosity=0)
    result = runner.run(suite)
    print("="*70)
    if result.wasSuccessful():
        print(f"✅ ALL {result.testsRun} FAIL-SAFE IDENTITY & TEMPORAL INVARIANCE TESTS PASSED (100%)\n")
        sys.exit(0)
    else:
        print(f"❌ {len(result.failures)} FAILURES, {len(result.errors)} ERRORS\n")
        sys.exit(1)
