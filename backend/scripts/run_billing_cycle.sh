#!/bin/bash
# CustBill billing cycle runner — called by cron on the 25th and 6th.

set -euo pipefail

BACKEND_DIR="/Users/user/venv/custbill/backend"
LOG_FILE="$BACKEND_DIR/logs/billing-cycle.log"
API_BASE="http://127.0.0.1:5000"

cd "$BACKEND_DIR"

# Read only INTERNAL_JOB_SECRET out of .env — avoids sourcing the whole file
# (which chokes on unquoted values containing spaces, e.g. COMPANY_NAME=SKD Internet Services)
if [ ! -f "$BACKEND_DIR/.env" ]; then
    mkdir -p "$(dirname "$LOG_FILE")"
    echo "[$(date)] ERROR: .env not found at $BACKEND_DIR/.env" >> "$LOG_FILE"
    exit 1
fi

SECRET=$(grep -E '^INTERNAL_JOB_SECRET=' "$BACKEND_DIR/.env" | head -1 | cut -d= -f2-)

# Strip optional surrounding quotes if present
SECRET="${SECRET%\"}"
SECRET="${SECRET#\"}"
SECRET="${SECRET%\'}"
SECRET="${SECRET#\'}"

if [ -z "$SECRET" ]; then
    mkdir -p "$(dirname "$LOG_FILE")"
    echo "[$(date)] ERROR: INTERNAL_JOB_SECRET not found in .env" >> "$LOG_FILE"
    exit 1
fi

mkdir -p "$(dirname "$LOG_FILE")"

RESPONSE=$(curl -sS -m 120 -X POST "$API_BASE/api/router/internal/run-billing-cycle" \
    -H "X-Internal-Secret: $SECRET" \
    -H "Content-Type: application/json" \
    -w "\nHTTP_STATUS:%{http_code}\n" || true)

{
    echo "[$(date)] --- billing cycle ---"
    echo "$RESPONSE"
} >> "$LOG_FILE"

STATUS=$(echo "$RESPONSE" | awk -F: '/HTTP_STATUS/{print $2}' | tr -d '[:space:]')
if [ "$STATUS" != "200" ]; then
    echo "[$(date)] ERROR: HTTP $STATUS" >> "$LOG_FILE"
    exit 1
fi