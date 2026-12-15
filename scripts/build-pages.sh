#!/bin/sh
set -eu

npm ci --ignore-scripts --no-audit --no-fund

# Run the same gate as CI first, so Pages never publishes a commit the checks reject.
sh scripts/check.sh

if [ -n "${CF_PAGES_URL:-}" ] && [ "${CF_PAGES_BRANCH:-}" != "main" ]; then
  exec hugo --panicOnWarning --baseURL "${CF_PAGES_URL%/}/"
fi

exec hugo --panicOnWarning
