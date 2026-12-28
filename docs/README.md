# Catode documentation

One build with two uses: Cloudflare hosts it as the website at https://catode.cloudflare3438.workers.dev/, and the catode plugin serves it on a host with `catode docs`.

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

A Cloudflare Worker named `catode` serves the pages. `wrangler.jsonc` describes it. Cloudflare builds every push: `main` is the public site, and each pull request from this repository gets a preview at its own address. The project has these settings:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Build command | `npm ci && cd docs && npm ci && npm run build:plugin` |
| Deploy command | `npx wrangler deploy -c docs/wrangler.jsonc` |
| Preview command | `npx wrangler preview -c docs/wrangler.jsonc` |
| Path | `/` |
| Variable `ELECTRON_SKIP_BINARY_DOWNLOAD` | `1` |

## Writing

- Use standard terms and descriptive headings: "Authorization", not a question or a slogan.
- Start with what the reader wants to do. Internals belong in the Architecture section.
- Use short, neutral sentences without metaphors.

## Diagrams

Diagrams use red for commands, green for events and blue for state.

## Try the plugin

```sh
npm run build:plugin && npm pack
catode plugins install ./catode-plugin-docs-*.tgz
catode docs
```
