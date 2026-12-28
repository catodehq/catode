# catode documentation

One set of pages, built twice: as the website at https://catodehq.github.io/catode/, and as a catode plugin that serves the same pages on the host with `catode docs`.

```sh
npm ci            # in the repository root: the reference is generated from the packages' source
cd docs
npm ci
npm run dev       # the website, with live reload
npm run build     # both builds, and a check of every link
```

- `src/content/docs/` has the written pages.
- `src/pages/reference/` has the generated ones. They read `src/reference/generated.json`, which `npm run reference` writes by starting catode's plugins and recording what they register.
- `src/reference/pluginNotes.ts` describes each built-in plugin in a sentence. The build fails when a plugin is missing there.
- `plugin/` is the catode plugin.

Links between pages are relative (`../install/`), because the website lives under `/catode/` and the plugin at `/`.

Red is for commands, green for events, blue for state, in text and in figures. Nothing else uses these colours.

To try the plugin:

```sh
npm run build:plugin && npm pack
catode plugins install ./catode-plugin-docs-*.tgz
catode docs
```
