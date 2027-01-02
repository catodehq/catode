# catode renderer for Android

A prototype. The same page as [`@catode/plugin-renderer`](../plugin-renderer),
in an Android app instead of Electron: it connects to a gateway's
renderer-bridge and paints what it is told to. It is an APK, not a catode
plugin: the device needs nothing else of catode.

The page runs in a transparent WebView over the whole screen. Each channel is a
WebView of its own below it, placed and stacked as the page says; the page and
the app talk in the messages of
[`protocol.ts`](../plugin-renderer/src/renderer/host/android/protocol.ts).

## Build

With the Android SDK (`ANDROID_HOME`), platform 35, and a JDK 17 or newer:

```sh
npm run build --workspace=@catode/plugin-renderer    # the page, which the APK contains
cd packages/renderer-android
./gradlew assembleDebug testDebugUnitTest
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

## Set up

The first start asks for the gateway's bridge URL, such as
`ws://192.168.1.20:5100/`, the renderer's name, and a token if the gateway
wants one. The icon "catode settings" opens the same form later. Without
touching the device, for the first start only:

```sh
adb shell am start -n dev.catode.renderer/.MainActivity \
  --es bridge-url ws://192.168.1.20:5100/ --es name lobby
```

It needs Android 10 and an Android System WebView of version 130 or newer, and
says so on the screen when the WebView is older. A debug build can be inspected
from `chrome://inspect` on a computer connected with adb.

## Not like the Electron renderer

- A `privileged` channel has no access to Node.js. It is shown as any other channel.
- Channels take no touches, whatever `interactive` says.
- What the page draws is above every channel. An indicator or the page of a
  layer is therefore also above a channel that should cover it: a flash, or the
  channel of a layer above.
- A layer that shows a channel has no `background`.
- The CSS of a channel is added as a sheet of the page, so a rule of the page
  with `!important` wins over it.
- All channels share one process: when it crashes, everything is loaded again.
- It does not start at boot, and the system bars come back with a swipe.
