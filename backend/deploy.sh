#!/bin/sh
set -e
cd "$(dirname "$0")"

git fetch --depth 1 origin master
git reset --hard FETCH_HEAD
# The build needs devDependencies (nest, typescript), even when NODE_ENV=production.
yarn install --frozen-lockfile --production=false
yarn run build
# The old version keeps serving until the reload, so migrations must not break it.
# If one fails, the script stops here and the old version stays up.
yarn run db:migrate

if pm2 describe setyflow-backend > /dev/null 2>&1; then
  yarn run reload
else
  yarn run prod
fi

# Health check: the new version must answer within about 30 seconds.
# Same port as the app: PORT from the environment, then .env, then 3000.
if [ -z "$PORT" ] && [ -f .env ]; then
  PORT=$(sed -n 's/^PORT=//p' .env | tail -n 1 | tr -d "\"' \r")
fi
url="http://localhost:${PORT:-3000}/"

tries=0
until curl -fsS --max-time 5 "$url" > /dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -ge 15 ]; then
    echo "Deploy FAILED: no healthy response from $url" >&2
    pm2 logs setyflow-backend --lines 50 --nostream || true
    exit 1
  fi
  sleep 2
done
echo "Deploy OK: $url is responding"
