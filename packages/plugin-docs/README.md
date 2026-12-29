# @catode/plugin-docs

The documentation of [catode](https://github.com/catodehq/catode), as a plugin that serves it without an internet connection. It is also online at https://catode.cloudflare3438.workers.dev/.

## Install

On a machine with catode installed:

```sh
catode plugins install @catode/plugin-docs
catode docs            # http://127.0.0.1:5042, in the foreground
catode docs install    # or as a systemd user service that starts at boot
```

The server listens on the address in `rest-api.host` (`127.0.0.1` unless changed), so a gateway that other computers can reach also serves its documentation to them. `docs.host` and `docs.port` in `~/.catode/config.json` set another address. `catode addresses list` shows the URL.

## Development

One build with two uses: Cloudflare hosts it as the website, and the plugin contains it.

```sh
npm ci                                            # in the repository root
npm run dev --workspace=@catode/plugin-docs       # the pages at http://localhost:4321, with live reload
npm run build --workspace=@catode/plugin-docs     # the pages and the plugin, and a check of every link
```

- `src/content/docs/` has the written pages.
- `src/pages/reference/` has the generated ones. They read `src/reference/generated.json`, which `npm run reference` writes by starting catode's plugins and recording what they register.
- `src/reference/pluginNotes.ts` describes each built-in plugin in a sentence. The build fails when a plugin is missing there.
- `plugin/` is the catode plugin.

Links between pages are relative (`../install/`).

### Hosting

A Cloudflare Worker named `catode` serves the pages. `wrangler.jsonc` describes it. Cloudflare builds every push: `main` is the public site, and each pull request from this repository gets a preview at its own address. The project has these settings:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Build command | `npm ci && npm run build --workspace=@catode/plugin-docs` |
| Deploy command | `npx wrangler deploy -c packages/plugin-docs/wrangler.jsonc` |
| Preview command | `npx wrangler preview -c packages/plugin-docs/wrangler.jsonc` |
| Path | `/` |
| Variable `ELECTRON_SKIP_BINARY_DOWNLOAD` | `1` |

After changing a command, check the log of the next preview build. It shows which commands Cloudflare ran.

### Writing

- Use standard terms and descriptive headings: "Authorization", not a question or a slogan.
- Start with what the reader wants to do. Internals belong in the Architecture section.
- Use short, neutral sentences without metaphors.

### Diagrams

Diagrams use red for commands, green for events and blue for state.

### Try the plugin

```sh
npm run build --workspace=@catode/plugin-docs
npm pack --workspace=@catode/plugin-docs
catode plugins install ./catode-plugin-docs-*.tgz
catode docs
```
