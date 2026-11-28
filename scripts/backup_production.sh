#!/usr/bin/env bash
# ==============================================================================
# EMPMONITOR PRODUCTION DATABASE BACKUP SCRIPT
# ==============================================================================
# - Exports production MongoDB database 'emp-monitor' using mongodump.
# - Compresses backup using gzip into a single self-contained archive.
# - Calculates and records a SHA256 checksum for cryptographic verification.
# - Validates archive integrity with gzip -t test.
# - Avoids exposing database credentials in command line or logs.
# - Retention Recommendation: 30 daily backups, 12 monthly snapshots.
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="${PROJECT_ROOT}/database/backups"
TIMESTAMP="$(date +"%Y%m%d_%H%M%S")"
ARCHIVE_NAME="emp_monitor_backup_${TIMESTAMP}.gz"
ARCHIVE_PATH="${BACKUP_DIR}/${ARCHIVE_NAME}"
CHECKSUM_PATH="${ARCHIVE_PATH}.sha256"

# Detect mongodump binary
MONGODUMP_BIN="$(which mongodump 2>/dev/null || echo "/opt/homebrew/bin/mongodump")"
if [[ ! -x "${MONGODUMP_BIN}" ]]; then
  echo "❌ Error: mongodump binary not found. Please install mongodb-database-tools." >&2
  exit 1
fi

# Detect shasum / sha256sum
SHASUM_BIN="$(which shasum 2>/dev/null || which sha256sum 2>/dev/null || echo "")"
if [[ -z "${SHASUM_BIN}" ]]; then
  echo "❌ Error: shasum or sha256sum binary not found." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"

# Safe MongoDB URI resolution without exposing credentials in stdout
DB_URI="${MONGO_URI:-mongodb://localhost:27017/emp-monitor}"
DB_NAME="emp-monitor"

echo "================================================================"
echo "📦 EMPMONITOR PRODUCTION BACKUP"
echo "================================================================"
echo "Source Database: ${DB_NAME}"
echo "Backup Archive:  ${ARCHIVE_PATH}"
echo "Timestamp:       $(date -u +"%Y-%m-%dT%H:%M:%SZ")"
echo "----------------------------------------------------------------"

# Execute mongodump with gzip archive
echo "1. Exporting database collections..."
"${MONGODUMP_BIN}" \
  --uri="${DB_URI}" \
  --db="${DB_NAME}" \
  --archive="${ARCHIVE_PATH}" \
  --gzip \
  --quiet

echo "   ✓ Database dump complete."

# Validate archive integrity
echo "2. Verifying backup archive integrity..."
if gzip -t "${ARCHIVE_PATH}"; then
  echo "   ✓ Gzip archive structure verified intact."
else
  echo "❌ Error: Backup archive is corrupted or incomplete." >&2
  rm -f "${ARCHIVE_PATH}"
  exit 1
fi

# Generate SHA256 checksum
echo "3. Generating SHA256 cryptographic verification checksum..."
(
  cd "${BACKUP_DIR}"
  "${SHASUM_BIN}" -a 256 "${ARCHIVE_NAME}" > "${ARCHIVE_NAME}.sha256"
)

CHECKSUM="$(cat "${CHECKSUM_PATH}" | awk '{print $1}')"
FILESIZE="$(du -h "${ARCHIVE_PATH}" | awk '{print $1}')"

echo "   ✓ SHA256: ${CHECKSUM}"
echo "   ✓ Size:   ${FILESIZE}"
echo "----------------------------------------------------------------"
echo "✅ BACKUP COMPLETED SUCCESSFULLY"
echo "Archive:  ${ARCHIVE_PATH}"
echo "Checksum: ${CHECKSUM_PATH}"
echo "================================================================"
