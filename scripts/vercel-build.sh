#!/usr/bin/env bash
# Vercel build: prepare the database, load demo data, then build the website.
set -euo pipefail

# Schema changes need a direct (unpooled) connection; Neon on Vercel provides one.
DIRECT_URL="${DATABASE_URL_UNPOOLED:-${POSTGRES_URL_NON_POOLING:-${DATABASE_URL:-}}}"
if [ -z "$DIRECT_URL" ]; then
  echo "No database is connected to this Vercel project."
  echo "In Vercel: Storage > Create Database > Neon (free) > connect it to this project, then Redeploy."
  exit 1
fi

cd backend
npx prisma generate
DATABASE_URL="$DIRECT_URL" npx prisma db push --skip-generate
DATABASE_URL="$DIRECT_URL" npx tsx prisma/seed.ts

cd ../frontend
VITE_DEMO_LOGIN=true npm run build
