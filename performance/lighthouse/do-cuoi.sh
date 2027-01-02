#!/usr/bin/env bash
# Đo lần cuối: commit mốc và commit sau, cùng script, 5 lượt. Chạy: bash do-cuoi.sh <thư mục tạm> <commit mốc> <commit sau>
# Đo dở thì chạy lại với TIEP=1: giữ bản build và các lượt đã xong, chỉ đo phần còn thiếu.
# Hai bản được build từ `git archive` (đúng nội dung commit), đo xen kẽ theo từng app để điều kiện máy gần nhau.
set -euo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"
TMP="$1"; ROOT="$(cd ../.. && pwd -W)"
if [ -z "${TIEP:-}" ]; then
for pair in "moc:$2" "cuoi:$3"; do
  name=${pair%%:*}; commit=${pair#*:}
  rm -rf "$TMP/$name" "results/dist-$name"; mkdir -p "$TMP/$name" "results/dist-$name"
  git -C "$ROOT" archive "$commit" frontend | tar -x -C "$TMP/$name"
  (cd "$TMP/$name/frontend" && pnpm install --prefer-offline --reporter=silent && pnpm build > "$TMP/build-$name.log" 2>&1)
  for app in customer ops admin policy system; do cp -r "$TMP/$name/frontend/apps/$app/dist" "results/dist-$name/$app"; done
  echo "build xong $name $commit"
done
rm -rf results/cuoi-moc results/cuoi-sau
fi
for app in customer ops admin policy system; do
  for pair in moc:moc sau:cuoi; do
    node measure.mjs --label "cuoi-${pair%%:*}" --dist "results/dist-${pair#*:}" --apps $app --runs 5 --block-sse >> "results/do-cuoi-${pair%%:*}.log" 2>&1
    echo "xong $app ${pair%%:*} $(date +%H:%M)"
  done
done
echo XONG
