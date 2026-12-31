# @catode/plugin-webui

Web admin/operator interface for catode. A standalone Vite + SolidJS single-page
app that drives the gateway entirely through its REST API (`/api/v1`).

## Install

It is a catode plugin. On a machine with catode installed:

```sh
catode plugins install @catode/plugin-webui
catode webui            # http://127.0.0.1:5041, in the foreground
catode webui install    # or as a systemd user service that starts at boot
```

`catode webui status|logs|start|stop|restart|uninstall` manage that service.
Disabling or removing the plugin removes it.

The server only serves files: the browser calls the gateway's REST API directly,
on the hostname the UI was loaded from. The two therefore have to be reachable
together, and `webui.host` follows `rest-api.host` unless you set it. To use the
UI from another machine, expose the gateway and turn on auth:

```json
{
  "rest-api": { "host": "0.0.0.0" },
  "auth": { "enabled": true }
}
```

Restart both (`catode gateway restart`, `catode webui restart`) and mint a token
on the box (see [Auth](#auth)). `webui.port` (default 5041) changes the port. A
UI loaded from another machine while the gateway listens on loopback only says
so, with the setting to change.

## What it does

Build tooling, routing, a typed REST client, browser auth (token +
loopback-tokenless), the styling foundation (`twc` + Tailwind v4), a layout shell,
and one page per operator-facing resource:

| Section   | Backing REST surface                                              | What you can do                                                                 |
|-----------|-------------------------------------------------------------------|---------------------------------------------------------------------------------|
| Dashboard | `GET /`, `/host-info`, `/outputs`, `/layouts`, `/lock`, `/cron`, `/webhooks`, `/screenshots/:id`, `POST /queries`, `POST /commands` | Live overview (pushed over `GET /changes`): latest renderer screenshot + capture, per-output channel switcher with refresh/clear/cancel-flash, layout visibility toggles, lock/unlock, send a notification, fire crons / trigger webhooks |
| Channels  | `/channels` reads, `/managed-channels` writes                     | Create / edit / delete your own (script, CSS, variables as YAML); channels a plugin provides are listed under its name, read-only |
| Outputs   | `/outputs` reads, `PUT /outputs/:name/channel`, `POST /commands`  | See what an output shows (channel, each variable marked as override or channel default); display or flash a channel on it with override variables, clear, reload the page, cancel flash |
| Layouts   | `/layouts` CRUD, `GET /outputs`                                   | Create / edit / delete; area cards beside a live preview (above them when the pane is narrow); an area's output is typed or picked from the known outputs; show/hide |
| Scripts   | `/scripts` CRUD, `POST /scripts/:name/run` and `/stop`            | Create / edit / delete; run; stop                                               |
| Cron      | `/cron` CRUD, `POST /commands` → `cron:fire`                      | Create / edit / delete; enable/disable; fire now                                |
| Webhooks  | `/webhooks` CRUD, `POST /webhooks/:name/trigger`                  | Create / edit / delete; enable/disable; trigger; shows the trigger URL          |
| Settings  | `GET /settings`, `PATCH /settings`                                | Per-plugin form generated from the settings JSON Schema (see below)            |

Every list section is the same 3-column shape (nav | list | detail) built on
[ResourceListLayout](src/components/listEditor/ResourceListLayout.tsx) +
[createResourceContext](src/lib/resourceContext.ts): the list column owns a
live resource and exposes `{ list }` through context; detail/create
routes render into the third column. Channels, Scripts, Cron and Webhooks
share the generic routes in [src/routes/resource](src/routes/resource/): the
gateway lists every resource whose plugin declares a `page`, and the list, the
form and the action buttons are built from its description. An installed plugin
gets a page in the same way. Commands are edited as YAML single-key mappings
(`scripts:run: { name: … }`).

Settings forms are generated at runtime by
[SchemaForm](src/components/schemaForm/SchemaForm.tsx) from the JSON Schema the
gateway returns (Zod's `toJSONSchema` output): strings, numbers/integers
(min/max/step), booleans, enums → native inputs; nested objects → fieldsets;
records, arrays, and anything untyped → a YAML editor. Optional fields render an
"unset" state; a field you unset is sent as `null`, the `settings:set` delete
sentinel, so the merge-based patch actually drops it. `title` / `description`
/ `default` from `.meta(...)` become label, help text, and label hint.

## Stack

- **Vite** + **vite-plugin-solid** — build + dev server (HMR).
- **SolidJS** + **@solidjs/router** — UI + routing.
- **Tailwind CSS v4** via `@tailwindcss/vite` — CSS-first, no `tailwind.config.js`.
- **twc** ([src/styles/twc.tsx](src/styles/twc.tsx)) — `cva` + `tailwind-merge`
  component factory; the primary styling path (see [src/components/ui/](src/components/ui/)).
- **Colours** are the semantic tokens in [src/index.css](src/index.css) (`ground`,
  `surface`, `bar`, `raised`, `line`, `fg`, `accent`, `ok`, `warn`, `danger`).
  Tailwind's own palette is switched off there, so `bg-zinc-800` produces no CSS;
  a test fails on any palette class in the source. Dark only.
- **Layout**: a sidebar from `md` up, a bottom tab bar below it. List sections show
  list and detail side by side from `md` up and one at a time on a phone.

## Develop

The UI talks to the REST API cross-origin (CORS is on by default), so run the
gateway separately:

```bash
# Terminal A — the gateway (REST API on :5040)
npm start --workspace=@catode/catode -- gateway --logger.pretty --data-dir ./data

# Terminal B — the UI dev server (http://localhost:5173)
npm run dev --workspace=@catode/plugin-webui
```

Point the UI at a different gateway with `VITE_CATODE_API_URL` (for example
`VITE_CATODE_API_URL=http://127.0.0.1:5040`) or from the in-app login screen
(persisted to `localStorage`).

## Build

```bash
npm run build --workspace=@catode/plugin-webui     # → dist/app (the UI) + dist/plugin.js (the catode plugin)
npm run preview --workspace=@catode/plugin-webui   # serve the built bundle
```

## Serving it from the repo

Install the built package into a gateway's data dir:

```bash
npm start --workspace=@catode/catode -- plugins install packages/plugin-webui --data-dir ./data
npm start --workspace=@catode/catode -- webui --data-dir ./data     # http://127.0.0.1:5041
```

Rebuild, then run `plugins install` again to update the installed copy (or
install with `--link` once).

## Auth

With `auth.enabled` off (default) or from loopback, requests succeed without a
token. When the gateway enforces auth and the UI is remote, requests 401 and the
app routes to `/login` — paste a bearer token there. Mint one on the box:

```bash
npm start --workspace=@catode/catode -- access request --name webui --role operator --approve
```

It prints the secret once; that secret is the bearer token.

## Known limitations

- **Icon font is the full set.** `material-symbols` is self-hosted (offline-capable)
  via `import 'material-symbols/rounded.css'` in [src/index.tsx](src/index.tsx), but
  that ships the entire rounded set (~5.3 MB woff2). Subset to the icons actually
  used before production (glyphhanger / subset-font), or switch that route to the
  CDN's auto-subsetting.

## License

MIT
