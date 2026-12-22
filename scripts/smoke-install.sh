#!/bin/sh
# Installs the given package tarballs with install.sh into a throwaway home and checks the result runs.
set -eu

[ "$#" -eq 2 ] || { echo "usage: smoke-install.sh <catode.tgz> <plugin-webui.tgz>" >&2; exit 2; }
catode_package="$1"
webui_package="$2"
repo="$(cd "$(dirname "$0")/.." && pwd)"

home="$(mktemp -d)"
trap 'rm -rf "$home"' EXIT
export HOME="$home"
export CATODE_HOME="$home/catode"

CATODE_PACKAGE="$catode_package" sh "$repo/install.sh"
catode="$CATODE_HOME/bin/catode"

"$catode" --version
"$catode" doctor
"$catode" plugins install "$webui_package"
"$catode" plugins list
"$catode" webui --help >/dev/null
"$catode" gateway status
"$catode" webui status
"$catode" doctor
