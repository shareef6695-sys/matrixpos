#!/bin/sh
# Calls the site's scheduled jobs, the same times as vercel.json (UTC): daily clean-up 03:30, ZATCA 21:00.
# CRON_SECRET comes from app.env.
call() {
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 600 -H "Authorization: Bearer $CRON_SECRET" "http://app:3000$1")
  echo "$(date -u +%FT%TZ) $1 -> $code"
}
while true; do
  case "$(date -u +%H%M)" in
    0330) call /api/cron/daily; sleep 61 ;;
    2100) call /api/cron/zatca; sleep 61 ;;
  esac
  sleep 30
done
