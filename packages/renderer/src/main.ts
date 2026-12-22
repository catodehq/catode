import { join } from 'node:path';
import {
  app,
  BrowserWindow,
} from 'electron';
import { loadConfig } from './config';
import { connectMainBridge } from './mainBridge';

const config = loadConfig(process.argv);

const bridge = connectMainBridge(config);

// Non-matching certs fall through to Chromium's default verifier — CA-signed certs still work.
app.on(
  'certificate-error',
  (
    event,
    _webContents,
    _url,
    _error,
    certificate,
    callback,
  ) => {
    if (bridge.isCertTrusted(certificate.fingerprint)) {
      event.preventDefault();
      callback(true);
      return;
    }
    callback(false);
  },
);

void app.whenReady().then(() => {
  const preloadPath = join(
    __dirname,
    'preload.cjs',
  );

  const window = new BrowserWindow({
    width: config.width,
    height: config.height,
    fullscreen: config.fullscreen,
    kiosk: config.kiosk,
    frame: false,
    show: true,
    backgroundColor: '#000000',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      // sandbox: false required for <webview> attachment
      sandbox: false,
      additionalArguments: [`--catode-config=${JSON.stringify(config)}`],
    },
  });

  if (config.devtools) {
    window.webContents.openDevTools({ mode: 'detach' });
  }

  void window.loadFile(join(
    __dirname,
    'renderer/index.html',
  ));
});

// `certificate-error` can fire before `whenReady` — bridge must be ready at module-eval time.
app.on(
  'before-quit',
  () => {
    bridge.stop();
  },
);

app.on(
  'window-all-closed',
  () => {
    app.quit();
  },
);
