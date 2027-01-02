#!/bin/sh
# catode installer.
#
# Installs catode for the current user, with its own Node.js, under one directory:
#
#   $CATODE_HOME/runtime/node   Node.js (with npm), used only by catode
#   $CATODE_HOME/app            the catode service package
#   $CATODE_HOME/bin/catode     the command
#   $CATODE_HOME/plugins        installed plugins   (created by `catode plugins install`)
#   $CATODE_HOME/data           state, screenshots  (created by the service)
#   $CATODE_HOME/config.json    optional config, read automatically when present
#   $CATODE_HOME/npmrc          optional npm settings (a private registry and its token);
#                               catode's npm reads this file and never ~/.npmrc
#
#   curl -fsSL https://github.com/catodehq/catode/releases/latest/download/install.sh | sh
#
# Run it again to update Node.js and catode. It never touches plugins, data, config or npmrc.
# To remove catode: delete $CATODE_HOME and the ~/.local/bin/catode link.
#
# Settings (environment variables):
#   CATODE_HOME         where to install            (default: ~/.catode)
#   CATODE_NODE_MAJOR   Node.js release line        (default: 22)
#   CATODE_PACKAGE      what npm installs           (default: @catode/catode)
#   CATODE_NODE_MIRROR  where Node.js is downloaded (default: https://nodejs.org/dist)
# npm's own variables apply too and win over the npmrc, e.g. NPM_CONFIG_REGISTRY.
# The one exception is NPM_CONFIG_USERCONFIG: the settings file is always $CATODE_HOME/npmrc.

set -eu

CATODE_HOME="${CATODE_HOME:-$HOME/.catode}"
NODE_MAJOR="${CATODE_NODE_MAJOR:-22}"
PACKAGE="${CATODE_PACKAGE:-@catode/catode}"
NODE_MIRROR="${CATODE_NODE_MIRROR:-https://nodejs.org/dist}"

say() {
  printf '%s\n' "$*"
}

die() {
  printf 'catode installer: %s\n' "$*" >&2
  exit 1
}

have() {
  command -v "$1" >/dev/null 2>&1
}

fetch() {
  if have curl; then
    curl -fsSL "$1" -o "$2"
  elif have wget; then
    wget -q "$1" -O "$2"
  else
    die "needs curl or wget"
  fi
}

sha256_of() {
  sha256sum "$1" | cut -d ' ' -f 1
}

# Everything runs from main, called on the last line: a download cut short runs nothing.
main() {
  # Files end up owned by root in a user's home and the next unprivileged run fails.
  if [ "$(id -u)" -eq 0 ] && [ "${CATODE_ALLOW_ROOT:-}" != "1" ]; then
    die "run this as the user that will run catode, not as root (set CATODE_ALLOW_ROOT=1 to override)"
  fi

  [ "$(uname -s)" = Linux ] || die "catode runs on Linux only, this is $(uname -s)"
  have tar || die "needs tar"
  have sha256sum || die "needs sha256sum to verify the Node.js download"

  case "$(uname -m)" in
    x86_64 | amd64) arch=x64 ;;
    aarch64 | arm64) arch=arm64 ;;
    armv7l) arch=armv7l ;;
    *) die "unsupported CPU architecture: $(uname -m)" ;;
  esac

  # A 64-bit kernel under a 32-bit system (common on Raspberry Pi OS) reports
  # aarch64, but only 32-bit programs run there.
  if [ "$arch" = arm64 ] && [ "$(getconf LONG_BIT 2>/dev/null || echo 64)" = 32 ]; then
    arch=armv7l
  fi

  if ldd --version 2>&1 | grep -qi musl; then
    die "this system uses musl libc; Node.js publishes no official build for it"
  fi

  case "$CATODE_HOME" in
    /*) ;;
    *) die "CATODE_HOME must be an absolute path, got: $CATODE_HOME" ;;
  esac

  runtime_dir="$CATODE_HOME/runtime"
  node_dir="$runtime_dir/node"
  app_dir="$CATODE_HOME/app"
  bin_dir="$CATODE_HOME/bin"
  mkdir -p "$runtime_dir" "$app_dir" "$bin_dir"

  # Staged inside CATODE_HOME so the final moves are renames on one filesystem.
  stage="$runtime_dir/.stage.$$"
  cleanup() {
    rm -rf "$stage"
  }
  trap cleanup EXIT
  trap 'exit 130' INT TERM
  mkdir -p "$stage"

  release_url="$NODE_MIRROR/latest-v$NODE_MAJOR.x"
  fetch "$release_url/SHASUMS256.txt" "$stage/SHASUMS256.txt" \
    || die "could not read the Node.js $NODE_MAJOR release list from $release_url"

  suffix="-linux-$arch.tar.gz"
  entry="$(grep -- "$suffix\$" "$stage/SHASUMS256.txt" | head -n 1 || true)"
  if [ -z "$entry" ]; then
    die "Node.js $NODE_MAJOR has no build for linux-$arch. 32-bit ARM builds end with Node.js 22; set CATODE_NODE_MAJOR to a line that supports this machine."
  fi
  expected_sha="$(printf '%s' "$entry" | cut -d ' ' -f 1)"
  tarball="$(printf '%s' "$entry" | awk '{ print $2 }')"
  node_version="${tarball#node-}"
  node_version="${node_version%"$suffix"}"

  if [ -x "$node_dir/bin/node" ] && [ "$("$node_dir/bin/node" --version 2>/dev/null || true)" = "$node_version" ]; then
    say "Node.js $node_version already installed"
  else
    say "Downloading Node.js $node_version (linux-$arch)"
    fetch "$release_url/$tarball" "$stage/$tarball" || die "download failed: $release_url/$tarball"
    actual_sha="$(sha256_of "$stage/$tarball")"
    if [ "$actual_sha" != "$expected_sha" ]; then
      die "checksum mismatch for $tarball (expected $expected_sha, got $actual_sha)"
    fi
    mkdir "$stage/node"
    tar -xzf "$stage/$tarball" -C "$stage/node" --strip-components=1
    "$stage/node/bin/node" --version >/dev/null 2>&1 \
      || die "the downloaded Node.js does not run on this machine (linux-$arch)"

    # A service still running on the old runtime keeps its already-open binary.
    rm -rf "$node_dir.old"
    if [ -e "$node_dir" ]; then
      mv "$node_dir" "$node_dir.old"
    fi
    mv "$stage/node" "$node_dir"
    rm -rf "$node_dir.old"
  fi

  node="$node_dir/bin/node"
  npm_cli="$node_dir/lib/node_modules/npm/bin/npm-cli.js"
  [ -f "$npm_cli" ] || die "the Node.js runtime at $node_dir has no npm"

  # npm resolves a relative path against its prefix, not against where this was run.
  if [ -e "$PACKAGE" ]; then
    PACKAGE="$(cd "$(dirname "$PACKAGE")" && pwd)/$(basename "$PACKAGE")"
  fi

  # npm sets this variable to ~/.npmrc for every script it runs, and reads it in upper, lower and mixed case.
  for name in $(env | sed -n 's/^\([A-Za-z_]*\)=.*/\1/p' | grep -i '^npm_config_userconfig$'); do
    unset "$name"
  done
  export NPM_CONFIG_USERCONFIG="$CATODE_HOME/npmrc"

  say "Installing $PACKAGE"
  # sharp compiles from source when the system has libvips; keep it on its prebuilt binary.
  SHARP_IGNORE_GLOBAL_LIBVIPS="${SHARP_IGNORE_GLOBAL_LIBVIPS:-1}" PATH="$node_dir/bin:$PATH" "$node" "$npm_cli" install "$PACKAGE" \
    --prefix "$app_dir" --omit=dev --save-exact --no-audit --no-fund \
    || die "npm could not install $PACKAGE"

  app_main="$app_dir/node_modules/@catode/catode/dist/main.js"
  [ -f "$app_main" ] || die "$PACKAGE did not provide @catode/catode"

  quoted_home="$(printf '%s' "$CATODE_HOME" | sed "s/'/'\\\\''/g")"
  cat >"$stage/catode" <<WRAPPER
#!/bin/sh
# Written by the catode installer. This command always uses the installation it belongs to.
CATODE_HOME='$quoted_home'
export CATODE_HOME
exec "\$CATODE_HOME/runtime/node/bin/node" "\$CATODE_HOME/app/node_modules/@catode/catode/dist/main.js" "\$@"
WRAPPER
  chmod 755 "$stage/catode"
  mv "$stage/catode" "$bin_dir/catode"

  version="$("$node" -p 'require(process.argv[1]).version' "$app_dir/node_modules/@catode/catode/package.json")"
  say ""
  say "catode $version is installed in $CATODE_HOME"

  local_bin="$HOME/.local/bin"
  link="$local_bin/catode"
  linked=no
  if [ ! -e "$link" ] || [ "$(readlink "$link" 2>/dev/null)" = "$bin_dir/catode" ]; then
    if mkdir -p "$local_bin" 2>/dev/null && ln -sf "$bin_dir/catode" "$link" 2>/dev/null; then
      linked=yes
    fi
  fi

  case ":$PATH:" in
    *":$bin_dir:"*) runnable=yes ;;
    *":$local_bin:"*) runnable=$linked ;;
    *) runnable=no ;;
  esac

  if [ "$runnable" = yes ]; then
    say "Run: catode gateway"
  elif [ "$linked" = yes ]; then
    say "Linked as $link, but $local_bin is not on your PATH in this shell."
    say "Log out and back in (Debian, Ubuntu and Raspberry Pi OS add it at login once it exists), or:"
    say "  export PATH=\"$local_bin:\$PATH\""
    say "or run it directly: $bin_dir/catode gateway"
  else
    if [ -e "$link" ]; then
      say "$link belongs to something else and was left unchanged."
    fi
    say "Add it to your PATH:"
    say "  export PATH=\"$bin_dir:\$PATH\""
    say "or run it directly: $bin_dir/catode gateway"
  fi
  say "A gateway that is already running keeps the old version until it is restarted."
}

main "$@"
