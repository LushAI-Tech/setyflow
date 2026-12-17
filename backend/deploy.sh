#!/bin/sh
set -e
cd "$(dirname "$0")"

git fetch --depth 1 --single-branch origin master
git reset --hard origin/master
# The build needs devDependencies (nest, typescript), even when NODE_ENV=production.
yarn install --frozen-lockfile --production=false
yarn run build

if pm2 describe setyflow-backend > /dev/null 2>&1; then
  yarn run reload
else
  yarn run prod
fi
