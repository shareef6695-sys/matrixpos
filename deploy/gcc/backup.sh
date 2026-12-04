#!/bin/sh
# Runs inside the backup container: dumps the GCC database at 02:30 Riyadh time and keeps 14 days.
while true; do
  if [ "$(date +%H%M)" = "0230" ]; then
    f="/backups/matrixpos-gcc-$(date +%Y%m%d-%H%M).dump"
    if pg_dump -h db -U matrixpos -Fc matrixpos > "$f.part"; then mv "$f.part" "$f" && echo "backup written: $f"; else rm -f "$f.part"; echo "backup FAILED"; fi
    find /backups -name 'matrixpos-gcc-*.dump' -mtime +14 -exec rm -f {} \;
    sleep 61
  fi
  sleep 30
done
