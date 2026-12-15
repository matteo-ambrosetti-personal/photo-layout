#!/usr/bin/env bash
# Builds Album Studio and copies it into the website repository, where it is
# served at /lab/album-studio/. Commit the result there on a branch and open a
# pull request: merging it deploys the site (Cloudflare Workers Builds).
#
#   scripts/publish-site.sh [path-to-light-through-the-mirror]
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
site="${1:-$here/../light-through-the-mirror}"
target="$site/public/lab/album-studio"
if [ ! -d "$site/public/lab" ]; then
  echo "Website repository not found at $site (expected public/lab/ inside it)." >&2
  exit 1
fi
cd "$here"
npm run build
# Replace the folder: old fingerprinted files are removed, the service worker
# lists only what this build ships. The Apache-only .htaccess is not needed
# behind the Cloudflare Worker.
rm -rf "$target"
mkdir -p "$target"
cp -R dist/. "$target/"
rm -f "$target/.htaccess"
echo "Copied $(find "$target" -type f | wc -l | tr -d ' ') files into $target"
