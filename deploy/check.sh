#!/bin/sh
# Checks a running copy of the site: pages, redirects, 404, cache and headers.
# Usage: deploy/check.sh http://host:port
set -u
base=${1:?usage: deploy/check.sh http://host:port}
failed=0

# expect <path> <status> [header line that must be present, as a regex]
expect() {
  response=$(curl -s -o /dev/null -D - -H 'X-Forwarded-Proto: https' "$base$1" | tr -d '\r')
  status=$(printf '%s\n' "$response" | sed -n '1s/^[^ ]* \([0-9]*\).*/\1/p')
  if [ "$status" = "$2" ] && printf '%s\n' "$response" | grep -qiE "${3:-^}"; then
    echo "ok    $1 $2 ${3:-}"
  else
    echo "FAIL  $1: expected $2 ${3:-}, got:"
    printf '%s\n' "$response"
    failed=1
  fi
}

expect /healthz 200
for page in / /agendar; do
  expect "$page" 200 '^content-type: text/html'
  expect "$page" 200 '^cache-control: public, max-age=0, must-revalidate$'
done
expect /index.html 308 '^location: /$'
for page in /journey /journey/ /journey.html; do
  expect "$page" 308 '^location: /$'
done
expect '/journey?a=1' 308 '^location: /\?a=1$'
expect '/agendar.html?a=1' 308 '^location: /agendar\?a=1$'
expect /agendar/ 308 '^location: /agendar$'
expect /assets/ 308 '^cache-control: public, max-age=0, must-revalidate$'
for page in /does-not-exist /404 /404.html /assets /.env; do
  expect "$page" 404 '^content-type: text/html'
done
expect /robots.txt 200 '^content-type: text/plain'
expect /sitemap.xml 200 '^content-type: text/xml'
expect /site.webmanifest 200 '^content-type: application/manifest\+json'

for page in / /does-not-exist; do
  code=$([ "$page" = / ] && echo 200 || echo 404)
  expect "$page" "$code" '^x-content-type-options: nosniff$'
  expect "$page" "$code" '^x-frame-options: DENY$'
  expect "$page" "$code" '^referrer-policy: strict-origin-when-cross-origin$'
  expect "$page" "$code" '^permissions-policy: camera=\(\), microphone=\(\), geolocation=\(\)$'
  expect "$page" "$code" '^strict-transport-security: max-age=63072000$'
done

# Every file the pages point to exists and is cached for a year.
assets=$(for page in / /agendar; do curl -s "$base$page"; done | grep -oE '/assets/[A-Za-z0-9._-]+' | sort -u)
[ -n "$assets" ] || { echo "FAIL  no assets found in the pages"; failed=1; }
for asset in $assets; do
  expect "$asset" 200 '^cache-control: public, max-age=31536000, immutable$'
done

exit $failed
