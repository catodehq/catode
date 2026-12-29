# catode

Managed digital signage. A service decides what every display shows, a renderer
paints it, and a REST API, CLI, web UI and MQTT bridge control it.

## Install

```sh
curl -fsSL https://github.com/catodehq/catode/releases/latest/download/install.sh | sh
```

This installs catode for the current user under `~/.catode`, together with its
own Node.js. Nothing is installed system-wide and nothing needs root. The machine
needs `curl` or `wget`, `tar` and `sha256sum`.

The `catode` command is linked as `~/.local/bin/catode`. If that directory did not
exist before, log out and back in once so it is on your `PATH`.

catode runs on Linux only: x64, arm64 and 32-bit ARM, with glibc. The renderer
needs x64 or arm64: Electron has no 32-bit build.

| Variable | Effect | Default |
|---|---|---|
| `CATODE_HOME` | where to install | `~/.catode` |
| `CATODE_NODE_MAJOR` | Node.js release line | `22` |
| `CATODE_PACKAGE` | what npm installs (any npm spec) | `@catode/catode` |

```sh
catode gateway      # run the service in the foreground
catode doctor       # validate the config, run the checks of every plugin, list the plugins
catode update       # newest catode and plugins, then restart what is running
catode --version    # which version is installed
catode --help       # everything else
```

`catode update` also updates every plugin that was installed by its package
name, brings the packages catode depends on to the newest version their ranges
allow, and restarts the services that are running. A plugin installed from a
specific version, a tarball or a directory is pinned: it is left as it is and
listed as skipped.

`~/.catode/config.json` is read automatically when it exists. State lives in
`~/.catode/data`. To remove catode, uninstall its services, then delete `~/.catode`
and the `~/.local/bin/catode` link.

## Run at boot

```sh
catode gateway install     # start at boot, restart on failure, start now
catode gateway status
catode gateway logs
catode gateway restart     # also: start, stop, uninstall
```

`install` writes a systemd user unit, `~/.config/systemd/user/catode-gateway.service`,
with the path of this installation in it. Run `install` again to rewrite it. The
service takes its settings from `~/.catode/config.json`.

A user service only runs without a login when lingering is on for the user. That
is the administrator's setting, catode does not change it: `sudo loginctl
enable-linger <user>`. `install` and `status` say whether it is on.

## Web UI

The admin interface is a plugin:

```sh
catode plugins install @catode/plugin-webui
catode webui            # http://127.0.0.1:5041, in the foreground
catode webui install    # or as a service, like the gateway
```

The browser talks to the gateway directly, so the web UI listens wherever the
gateway does. Both are local-only by default. To use the UI from another
machine, put this in `~/.catode/config.json` and restart both services:

```json
{
  "rest-api": { "host": "0.0.0.0" },
  "auth": { "enabled": true }
}
```

`catode access request --name laptop --role admin --approve`, run on the box,
prints the token the login screen asks for.

## Renderer

The renderer paints a display. It is a plugin too, an Electron window that
connects to a gateway and shows what it is told to:

```sh
catode plugins install @catode/plugin-renderer
catode renderer            # fullscreen on this machine's display
catode renderer install    # or as a service, like the gateway
```

Installing it downloads Electron for this machine (about 100 MB, from GitHub). It
needs a running desktop session, X11 or Wayland, and connects to the gateway on
the same machine unless `renderer.bridge-url` in `~/.catode/config.json` says
otherwise. A machine that only drives a display needs catode and this plugin,
not a running gateway.

## Documentation

The documentation is at https://catode.cloudflare3438.workers.dev/. It is also a
plugin, for a machine without internet:

```sh
catode plugins install @catode/plugin-docs
catode docs            # http://127.0.0.1:5042
```

## Development

```sh
npm ci
npm run build
npm run lint && npm run typecheck && npm test
npm start --workspace=@catode/catode -- gateway --logger.pretty --data-dir ./data
```

## License

[MIT](LICENSE)
