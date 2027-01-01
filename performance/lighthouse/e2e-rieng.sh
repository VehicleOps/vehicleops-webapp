#!/usr/bin/env bash
# Chạy e2e trên bản sao với cổng riêng (mock 3100, app 5271-5275), dùng khi 3000/517x đang có môi trường khác.
# Cách dùng: bash performance/lighthouse/e2e-rieng.sh <thư-mục-tạm> [e2e|e2e:pwa]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ISO="${1:?cần thư mục tạm}"
mkdir -p "$ISO"
(cd "$ROOT" && tar --exclude=node_modules --exclude=dist --exclude=test-results -cf - frontend demo-api) | (cd "$ISO" && tar -xf -)
cd "$ISO"
grep -rlE "3000|517[1-5]|5182" --include=*.ts --include=*.js --include=*.mjs frontend demo-api | grep -v node_modules |
  xargs sed -i -E 's/\b3000\b/3100/g; s/\b517([1-5])\b/527\1/g; s/\b5182\b/5282/g'
cd frontend
pnpm install --prefer-offline --frozen-lockfile --reporter=silent
pnpm "${2:-e2e}"
