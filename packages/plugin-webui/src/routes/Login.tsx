import { useNavigate } from '@solidjs/router';
import { createSignal } from 'solid-js';
import type { JSX } from 'solid-js';
import { servedGatewayUrl } from '@/api/runtimeConfig';
import { GatewayNotice } from '@/components/GatewayNotice';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Form } from '@/components/ui/flow';
import { Muted } from '@/components/ui/text';
import { useSession } from '@/stores/session';
import { twc } from '@/styles/twc';

const Screen = twc(
  'div',
  'grid h-screen w-screen place-items-center bg-slate-950 p-6',
);

const Panel = twc(
  'div',
  'flex w-full max-w-sm flex-col gap-4 rounded-lg border border-slate-800 bg-slate-900/50 p-6',
);

const Title = twc(
  'h1',
  'text-lg font-semibold',
);

export function Login(): JSX.Element {
  const navigate = useNavigate();
  const session = useSession();
  const [
    tokenInput,
    setTokenInput,
  ] = createSignal(session.token() ?? '');
  const [
    urlInput,
    setUrlInput,
  ] = createSignal(session.apiUrl() ?? '');

  const submit = (event: Event): void => {
    event.preventDefault();
    const tok = tokenInput().trim();
    const url = urlInput().trim();
    session.setToken(tok === '' ? null : tok);
    session.setApiUrl(url === '' ? null : url);
    navigate(
      '/',
      { replace: true },
    );
  };

  return (
    <Screen>
      <Panel>
        <div>
          <Title>Connect to catode</Title>
          <Muted>
            Leave the token blank if the gateway has auth disabled or you're on
            the box (loopback is trusted).
          </Muted>
        </div>
        <GatewayNotice isBoxed />
        <Form onSubmit={submit}>
          <Field
            label="API token"
            type="password"
            placeholder="bearer secret (optional)"
            autocomplete="off"
            value={tokenInput()}
            onInput={(e) => setTokenInput(e.currentTarget.value)}
          />
          <Field
            label="Gateway URL"
            type="url"
            placeholder={servedGatewayUrl() ?? 'http://127.0.0.1:5040'}
            value={urlInput()}
            onInput={(e) => setUrlInput(e.currentTarget.value)}
          />
          <Button
            renderAs="button"
            type="submit"
            layout="primary"
            label="Continue"
            size="md"
            onClick={() => {}}
          />
        </Form>
      </Panel>
    </Screen>
  );
}
