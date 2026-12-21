import { z } from 'zod';

const qosLevel = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
]);

export const mqttConfigSchema = z.object({
  enabled: z.boolean().default(false).meta({
    title: 'Enabled',
    description: 'Set to true to connect to the broker and start the MQTT bridge',
  }),
  broker: z.string().default('mqtt://127.0.0.1:1883').meta({
    title: 'Broker URL',
    description: 'MQTT broker URL (mqtt://, mqtts://, ws://, wss://)',
  }),
  username: z.string().optional().meta({
    title: 'Username',
    description: 'Broker username (optional)',
  }),
  password: z.string().optional().meta({
    title: 'Password',
    description: 'Broker password (optional)',
  }),
  clientId: z.string().optional().meta({
    title: 'Client ID',
    description: 'MQTT client id; defaults to `catode-<deviceName>` when unset',
  }),
  baseTopic: z.string().default('catode').meta({
    title: 'Base topic',
    description: 'Topic-tree root; the full root is `<baseTopic>/<deviceName>`',
  }),
  state: z.array(z.string()).default([]).meta({
    title: 'Published state slices',
    description:
      'Allowlist of store slice names to publish (retained) under '
      + '`<root>/state/<slice>` on change. Empty = publish nothing. This is the '
      + 'selective-publish knob — internal slices stay private unless listed.',
  }),
  qos: z
    .object({
      command: qosLevel.default(1).meta({
        title: 'Command QoS',
        description: 'QoS for the inbound command subscription and command/result publishes',
      }),
      state: qosLevel.default(1).meta({
        title: 'State QoS',
        description: 'QoS for state and status (online/offline) publishes',
      }),
    })
    .prefault({})
    .meta({
      title: 'QoS levels',
      description: 'MQTT QoS, configurable separately for the command and state channels',
    }),
  retain: z.boolean().default(true).meta({
    title: 'Retain state',
    description: 'Publish state topics with the retain flag so late subscribers get current state',
  }),
  tls: z
    .object({
      ca: z.string().optional().meta({
        title: 'CA certificate path',
        description: 'Path to a CA certificate PEM — needed for an mqtts:// broker using a private/self-signed CA',
      }),
      cert: z.string().optional().meta({
        title: 'Client certificate path',
        description: 'Path to the client certificate PEM (mutual TLS)',
      }),
      key: z.string().optional().meta({
        title: 'Client key path',
        description: 'Path to the client private key PEM (mutual TLS)',
      }),
      servername: z.string().optional().meta({
        title: 'SNI server name',
        description: 'Override the TLS SNI server name (when the broker hostname differs from the cert)',
      }),
      rejectUnauthorized: z.boolean().default(true).meta({
        title: 'Reject untrusted certs',
        description: 'Reject brokers presenting an untrusted certificate. Set false only to accept a self-signed broker without a CA (insecure).',
      }),
    })
    .prefault({})
    .meta({
      title: 'TLS',
      description: 'TLS options applied when the broker URL is mqtts:// or wss://; ignored otherwise',
    }),
  command: z
    .object({
      enabled: z.boolean().default(true).meta({
        title: 'Accept commands',
        description: 'Execute commands received on `<root>/command`',
      }),
      allow: z.array(z.string()).optional().meta({
        title: 'Command allowlist',
        description:
          'If set, only these command names may execute (defense-in-depth on top '
          + 'of broker ACLs). Unset = any registered command; `[]` = none.',
      }),
      // mirrors ROLES in @/core/auth — this file must stay alias-free
      role: z.enum([
        'viewer',
        'operator',
        'admin',
      ]).default('operator').meta({
        title: 'Command role',
        description:
          'Trust level inbound commands run at when gateway auth is enabled. The '
          + 'broker authenticates the publisher; catode authorizes each command '
          + 'against this role (admin needed for settings:set / auth:*). Ignored '
          + 'when auth is disabled.',
      }),
    })
    .prefault({})
    .meta({
      title: 'Inbound commands',
      description: 'Controls execution of commands received over MQTT',
    }),
});
