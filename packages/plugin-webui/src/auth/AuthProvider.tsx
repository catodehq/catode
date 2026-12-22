import { useNavigate } from '@solidjs/router';
import {
  createEffect,
  on,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { unauthorizedCount } from '@/stores/session';

export function AuthProvider(props: { children?: JSX.Element }): JSX.Element {
  const navigate = useNavigate();
  createEffect(on(
    unauthorizedCount,
    () => {
      navigate(
        '/login',
        { replace: true },
      );
    },
    { defer: true },
  ));
  return <>{props.children}</>;
}
