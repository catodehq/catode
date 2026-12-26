const SECURE_SCHEME = /^(mqtts|wss|tls|ssl):/i;

export function usesTls(broker: string): boolean {
  return SECURE_SCHEME.test(broker);
}
