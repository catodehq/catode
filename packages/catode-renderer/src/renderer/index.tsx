import { render } from 'solid-js/web';
import {
  setup,
  shouldForwardProp,
} from 'solid-styled-components';
import { App } from './App';

setup(
  null,
  shouldForwardProp((prop) => !prop.startsWith('$')),
);

const root = document.getElementById('root');
if (root === null) {
  throw new Error('renderer root element missing');
}
render(
  () => <App />,
  root,
);
