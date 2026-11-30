#!/usr/bin/env bash
# Sobe o Radar (site + coletor). Ctrl+C para parar os dois.
set -e
cd "$(dirname "$0")"

if [ ! -f .env.local ]; then
  cp .env.exemplo .env.local
  echo "Criei o .env.local. Confira o DATABASE_URL dentro dele e rode de novo."
  exit 1
fi
[ -d node_modules ] || npm install
npm run db:migrar
npm run build

npm run coletor -- --loop 15 &
COLETOR=$!
trap 'kill $COLETOR 2>/dev/null' EXIT

echo "Abra http://localhost:3000"
npm start -- -p 3000
