# @catode/plugin-renderer

The catode renderer: an Electron window that connects to a gateway's
renderer-bridge and paints what it is told to: the layouts with their channels,
and above them the layers plugins provide, such as the lock screen. It decides
nothing itself.

## Install

It is a catode plugin. On a machine with catode installed and a desktop session
(X11 or Wayland):

```sh
catode plugins install @catode/plugin-renderer
catode renderer            # fullscreen on this machine's display
catode renderer install    # or as a systemd user service that starts at boot
```

`catode renderer status|logs|start|stop|restart|uninstall` manage that service.
It restarts every few seconds until the desktop is up, so it does not matter
which of the two starts first.

Installing the plugin downloads the Electron build for this machine, about
100 MB from GitHub (`ELECTRON_MIRROR` selects another source). Electron needs the
usual desktop libraries; a system with a graphical desktop has them.

## Settings

Under `renderer` in the catode config:

| Key | Default | |
|---|---|---|
| `bridge-url` | the renderer-bridge configured on this machine | WebSocket URL of the gateway, e.g. `ws://192.168.1.20:5100/` |
| `name` | `main` | identifies this renderer to the gateway; screenshots are stored per name |
| `token` | none | bearer secret when the gateway enforces auth and this is another machine |
| `fullscreen` | `true` | cover the primary display |
| `kiosk` | `false` | Electron kiosk mode |
| `width`, `height` | `1920`, `1080` | window size when not fullscreen |
| `devtools` | `false` | open Chromium DevTools |
| `reconnect-ms` | `1000` | pause between connection attempts |

A machine that only drives a display needs catode and this plugin, with
`bridge-url` pointing at the gateway. It does not need a gateway of its own.
Keep the gateway and its renderers on the same catode release line.

## Development

```sh
npm start --workspace=@catode/plugin-renderer -- --no-fullscreen --devtools
npm run dev --workspace=@catode/plugin-renderer    # browser mode, channels as iframes
```

`npm start` runs Electron on the built `dist/main.cjs` with command-line flags
(`--bridge-url`, `--renderer-name`, `--token`, `--no-fullscreen`, `--kiosk`,
`--devtools`); the plugin passes the same flags from the config.
