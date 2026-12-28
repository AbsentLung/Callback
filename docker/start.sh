#!/bin/sh
# Starts Core or Fetch in its container: `start.sh src/core/main.ts`.
# Containers run in UTC, so without SCHEDULE_TZ the 6-hourly fetch and 5 AM pick would follow UTC.
if [ -z "$SCHEDULE_TZ" ]; then
  echo "SCHEDULE_TZ is not set. Add it to .env as an IANA time zone, e.g. SCHEDULE_TZ=America/New_York." >&2
  echo "Containers run in UTC, so the 6-hourly fetch and the 5 AM pick need it." >&2
  exit 1
fi
exec /app/node_modules/.bin/tsx "$@"
