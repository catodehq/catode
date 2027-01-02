import type {
  ChannelSurfaceProps,
  Host,
} from './types';

function ElectronSurface(props: ChannelSurfaceProps) {
  return (
    <webview
      ref={props.ref}
      class={props.class}
      src={props.src}
      preload={props.preload}
      partition={props.partition}
      useragent={props.useragent}
      httpreferrer={props.httpreferrer}
      disablewebsecurity={props.disablewebsecurity}
      allowpopups={props.allowpopups}
      nodeintegration={props.nodeintegration}
      plugins={props.plugins}
      webpreferences={props.webpreferences}
    />
  );
}

/** Inside Electron: the preload script has set `window.catode`, and a channel is a `<webview>`. */
export function createElectronHost(): Host {
  return {
    kind: 'electron',
    config: window.catode.config,
    channelsBelowPage: false,
    ChannelSurface: ElectronSurface,
  };
}
