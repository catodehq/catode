# catode documentation

One build with two uses: Cloudflare Pages hosts it as the website, and the catode plugin serves it on a host with `catode docs`.

```sh
npm ci            # in the repository root: the reference is generated from the packages' source
cd docs
npm ci
npm run dev       # the pages at http://localhost:4321, with live reload
npm run build     # the pages and the plugin, and a check of every link
```

- `src/content/docs/` has the written pages.
- `src/pages/reference/` has the generated ones. They read `src/reference/generated.json`, which `npm run reference` writes by starting catode's plugins and recording what they register.
- `src/reference/pluginNotes.ts` describes each built-in plugin in a sentence. The build fails when a plugin is missing there.
- `plugin/` is the catode plugin.

Links between pages are relative (`../install/`).

## Hosting

Cloudflare Pages builds every push. `main` is the public site, and each pull request from this repository gets a preview at its own address. The project has these settings:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Build command | `npm ci && cd docs && npm ci && npm run build:plugin` |
| Output directory | `docs/dist/plugin/site` |
| `NODE_VERSION` | `24` |
| `ELECTRON_SKIP_BINARY_DOWNLOAD` | `1` |

## Colours

Red is for commands, green for events, blue for state, in text and in figures. Nothing else uses these colours.

## Try the plugin

```sh
npm run build:plugin && npm pack
catode plugins install ./catode-plugin-docs-*.tgz
catode docs
```
