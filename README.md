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

catode runs on Linux only: x64, arm64 and 32-bit ARM, with glibc.

| Variable | Effect | Default |
|---|---|---|
| `CATODE_HOME` | where to install | `~/.catode` |
| `CATODE_NODE_MAJOR` | Node.js release line | `22` |
| `CATODE_PACKAGE` | what npm installs (any npm spec) | `@catode/catode` |

```sh
catode gateway      # run the service in the foreground
catode doctor       # validate the config and list the plugins
catode update       # move to the newest version
catode --help       # everything else
```

`~/.catode/config.json` is read automatically when it exists. State lives in
`~/.catode/data`. To remove catode, delete `~/.catode` and the
`~/.local/bin/catode` link.

## Web UI

The admin interface is a plugin:

```sh
catode plugins install @catode/plugin-webui
catode webui        # http://127.0.0.1:5041
```

## Renderer

The Electron renderer that drives a display is not part of the installer yet.
Run it from a checkout:

```sh
npm start --workspace=@catode/renderer -- --bridge-url ws://<gateway>:5100/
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
