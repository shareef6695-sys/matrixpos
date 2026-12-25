#!/bin/sh
# Calls the site's scheduled jobs: daily clean-up at 03:30 UTC, and every 5 minutes the ZATCA e-invoices that haven't
# been sent yet (ZATCA wants them within 24 hours). CRON_SECRET comes from app.env.
call() {
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 600 -H "Authorization: Bearer $CRON_SECRET" "http://app:3000$1")
  echo "$(date -u +%FT%TZ) $1 -> $code"
}
# On its own, so a slow ZATCA can't make the daily job miss its minute. One call at a time.
while true; do
  call /api/cron/zatca
  sleep 300
done &
while true; do
  case "$(date -u +%H%M)" in
    0330) call /api/cron/daily; sleep 61 ;;
  esac
  sleep 30
done
