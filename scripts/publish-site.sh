#!/usr/bin/env bash
# Builds Album Studio, or one book maker, and copies it into the website
# repository, where it is served at /lab/album-studio/ or /lab/<book>/. Commit the result there on a branch and open a
# pull request: merging it deploys the site (Cloudflare Workers Builds).
#
#   scripts/publish-site.sh [path-to-light-through-the-mirror]
#   BOOK=photobook scripts/publish-site.sh [path-to-light-through-the-mirror]
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
site="${1:-$here/../light-through-the-mirror}"
book="${BOOK:-}"
target="$site/public/lab/${book:-album-studio}"
if [ ! -d "$site/public/lab" ]; then
  echo "Website repository not found at $site (expected public/lab/ inside it)." >&2
  exit 1
fi
cd "$here"
if [ -n "$book" ]; then
  npm run "build:$book"
  built="dist-books/$book"
else
  npm run build
  built="dist"
fi
# Replace the folder: old fingerprinted files are removed, the service worker
# lists only what this build ships. The Apache-only .htaccess is not needed
# behind the Cloudflare Worker.
rm -rf "$target"
mkdir -p "$target"
cp -R "$built/." "$target/"
rm -f "$target/.htaccess"
echo "Copied $(find "$target" -type f | wc -l | tr -d ' ') files into $target"
