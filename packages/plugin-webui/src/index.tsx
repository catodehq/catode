import { render } from 'solid-js/web';
// TODO: ships the full rounded set (~5.3 MB woff2). Good enough for now; subset
// to the icons actually used before production (e.g. glyphhanger / subset-font).
import 'material-symbols/rounded.css';
import { loadRuntimeConfig } from '@/api/runtimeConfig';
import { App } from '@/App';
import '@/index.css';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('webui root element missing');
}
void loadRuntimeConfig().then(() => render(
  () => <App />,
  root,
));
