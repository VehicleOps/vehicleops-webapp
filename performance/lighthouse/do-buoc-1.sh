#!/usr/bin/env bash
# Đo bước 1 (CLS trang khách): dist-truoc, dist-m3 (banner dính đáy mọi cỡ), dist-m4 (bản cuối).
set -u
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"
echo "== banner"; node banner-check.mjs --dist results/dist-m4 --them | grep -vE "^seed|^ids"
for b in truoc m4; do
  node cls.mjs --label b1-$b --dist results/dist-$b --delay 600 --runs 3 > results/b1-$b.log 2>&1
  node cls.mjs --label b1-$b-banner --dist results/dist-$b --delay 600 --runs 3 --banner > results/b1-$b-banner.log 2>&1
  echo "xong $b"
done
node cls.mjs --label b1-m3 --dist results/dist-m3 --delay 600 --runs 3 --auth --devices desktop > results/b1-m3.log 2>&1
node cls.mjs --label b1-m3-banner --dist results/dist-m3 --delay 600 --runs 3 --banner --devices desktop > results/b1-m3-banner.log 2>&1
for b in m3 m4; do node cls.mjs --label b1-$b-tre --dist results/dist-$b --delay 1200 --late --banner --runs 3 --devices desktop > results/b1-$b-tre.log 2>&1; done
echo "xong tre"
for b in truoc m4; do
  node cls.mjs --label b4-$b-dn --dist results/dist-$b --delay 1200 --runs 5 --devices desktop --match /dang-nhap > results/b4-$b-dn.log 2>&1
  node cls.mjs --label b4-$b-don --dist results/dist-$b --delay 1200 --runs 5 --devices desktop --match "/don/{settled}" > results/b4-$b-don.log 2>&1
done
echo "xong muc 4"
for b in m3 m4; do
  rm -rf results/lh-$b results/lh-$b-banner
  node measure.mjs --label lh-$b --dist results/dist-$b --apps customer --devices desktop --auth --runs 3 --block-sse --no-verify > results/lh-$b.log 2>&1
  node measure.mjs --label lh-$b-banner --dist results/dist-$b --apps customer --devices desktop --banner --runs 3 --block-sse --no-verify > results/lh-$b-banner.log 2>&1
done
echo "xong lighthouse"
echo "== nhieu anh"; MATCH='^/don$|giay-to|xet-duyet' node so-anh.mjs results/dist-m3 results/dist-m3 2>&1 | grep "^ảnh"
echo XONG
