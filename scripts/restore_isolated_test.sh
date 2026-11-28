#!/usr/bin/env bash
# ==============================================================================
# EMPMONITOR ISOLATED TEST RESTORATION SCRIPT
# ==============================================================================
# - Restores a verified backup archive EXCLUSIVELY into 'emp-monitor-audit-test'.
# - HARD SAFETY GUARD: Strictly blocks and aborts if targeted at 'emp-monitor'.
# - Verifies SHA256 checksum and gzip archive integrity prior to restoring.
# - Remaps namespace: emp-monitor.* -> emp-monitor-audit-test.*
# - Never mutates production database.
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <path_to_backup_archive.gz>" >&2
  exit 1
fi

ARCHIVE_PATH="$1"

if [[ ! -f "${ARCHIVE_PATH}" ]]; then
  echo "❌ Error: Backup archive file not found: ${ARCHIVE_PATH}" >&2
  exit 1
fi

# Detect mongorestore binary
MONGORESTORE_BIN="$(which mongorestore 2>/dev/null || echo "/opt/homebrew/bin/mongorestore")"
if [[ ! -x "${MONGORESTORE_BIN}" ]]; then
  echo "❌ Error: mongorestore binary not found. Please install mongodb-database-tools." >&2
  exit 1
fi

SHASUM_BIN="$(which shasum 2>/dev/null || which sha256sum 2>/dev/null || echo "")"

TARGET_DB="emp-monitor-audit-test"

# HARD SAFETY GUARD
if [[ "${TARGET_DB}" == "emp-monitor" ]]; then
  echo "❌ CRITICAL SAFETY ABORT: Restoration directly to production 'emp-monitor' is prohibited." >&2
  exit 1
fi

echo "================================================================"
echo "🔄 EMPMONITOR ISOLATED RESTORATION"
echo "================================================================"
echo "Archive File:     ${ARCHIVE_PATH}"
echo "Target Database:  ${TARGET_DB} (ISOLATED TEST ONLY)"
echo "----------------------------------------------------------------"

# 1. Validate Checksum if available
CHECKSUM_FILE="${ARCHIVE_PATH}.sha256"
if [[ -f "${CHECKSUM_FILE}" && -n "${SHASUM_BIN}" ]]; then
  echo "1. Validating SHA256 checksum..."
  (
    cd "$(dirname "${ARCHIVE_PATH}")"
    "${SHASUM_BIN}" -a 256 -c "$(basename "${CHECKSUM_FILE}")"
  )
  echo "   ✓ Checksum validated successfully."
else
  echo "1. Notice: No .sha256 checksum file found. Skipping checksum verification."
fi

# 2. Validate Gzip structure
echo "2. Verifying gzip archive integrity..."
gzip -t "${ARCHIVE_PATH}"
echo "   ✓ Gzip archive structure verified."

# 3. Execute mongorestore into isolated test namespace only
echo "3. Restoring into ${TARGET_DB}..."
DB_URI="${TEST_MONGO_URI:-mongodb://localhost:27017/${TARGET_DB}}"

"${MONGORESTORE_BIN}" \
  --uri="${DB_URI}" \
  --archive="${ARCHIVE_PATH}" \
  --gzip \
  --drop \
  --nsInclude="emp-monitor.*" \
  --nsFrom="emp-monitor.*" \
  --nsTo="${TARGET_DB}.*" \
  --quiet

echo "   ✓ Restoration completed."
echo "----------------------------------------------------------------"
echo "✅ RESTORATION TO ISOLATED TEST DATABASE COMPLETE"
echo "Target DB: ${TARGET_DB}"
echo "Production database remained 100% untouched."
echo "================================================================"
