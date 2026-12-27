#!/bin/sh
# Installs the given package tarballs with install.sh into a throwaway home and checks the result runs.
set -eu

[ "$#" -eq 3 ] || { echo "usage: smoke-install.sh <catode.tgz> <plugin-webui.tgz> <plugin-renderer.tgz>" >&2; exit 2; }
catode_package="$1"
webui_package="$2"
renderer_package="$3"
repo="$(cd "$(dirname "$0")/.." && pwd)"

home="$(mktemp -d)"
trap 'rm -rf "$home"' EXIT
export HOME="$home"
export CATODE_HOME="$home/catode"

CATODE_PACKAGE="$catode_package" sh "$repo/install.sh"
catode="$CATODE_HOME/bin/catode"

"$catode" --version
test -f "$CATODE_HOME/app/node_modules/@catode/catode/dist/pages/notifications/index.html"
"$catode" doctor
"$catode" plugins install "$webui_package"
"$catode" plugins list
"$catode" webui --help >/dev/null
"$catode" gateway status
"$catode" webui status
# Installs the plugin without Electron's binary: nothing here opens a window.
ELECTRON_SKIP_BINARY_DOWNLOAD=1 "$catode" plugins install "$renderer_package"
"$catode" renderer --help >/dev/null
"$catode" renderer status
"$catode" plugins list
"$catode" doctor
