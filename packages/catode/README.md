# @catode/catode

The catode service: managed digital signage. It decides what every display
shows and exposes that over a REST API, a CLI, MQTT and a WebSocket bridge for
renderers.

## Install

The supported way is the installer, which brings its own Node.js and puts
everything under `~/.catode`:

```sh
curl -fsSL https://github.com/catodehq/catode/releases/latest/download/install.sh | sh
catode gateway
```

See the [repository](https://github.com/catodehq/catode#readme) for the
installer's settings, updating and plugins.

## Writing a plugin

This package is also the plugin API. A plugin package lists `@catode/catode` as
a peer dependency and exports its plugin object as `plugin`:

```ts
import type { Plugin } from '@catode/catode';

export const plugin: Plugin = {
  name: 'hello',
};
```

Install it into a running installation with `catode plugins install <npm spec>`.
`@catode/catode/testing` has the test harness; `@catode/catode/wire` has the
types that cross the REST API and the renderer bridge.

## License

MIT
