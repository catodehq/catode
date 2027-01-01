import { z } from 'zod';

const qosLevel = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
]);

export const mqttConfigSchema = z.object({
  enabled: z.boolean().default(false).meta({
    title: 'Enabled',
    description: 'Connect to the MQTT broker',
  }),
  broker: z.string().default('mqtt://127.0.0.1:1883').meta({
    title: 'Broker URL',
    description: 'URL of the MQTT broker. Supports `mqtt://`, `mqtts://`, `ws://` and `wss://`.',
  }),
  username: z.string().optional().meta({
    title: 'Username',
    description: 'Username for the broker',
  }),
  password: z.string().optional().meta({
    title: 'Password',
    description: 'Password for the broker',
  }),
  clientId: z.string().optional().meta({
    title: 'Client ID',
    description: 'MQTT client ID. The default is `catode-<name>`, with the `name` of the gateway.',
  }),
  baseTopic: z.string().default('catode').meta({
    title: 'Base topic',
    description: 'Prefix of all topics. Topics start with `<baseTopic>/<name>`, with the `name` of the gateway.',
  }),
  state: z.array(z.string()).default([]).meta({
    title: 'Published state slices',
    description:
      'State slices to publish, for example `outputs`. Each slice is published to `<baseTopic>/<name>/state/<slice>` when it changes. By default, no state is published.',
  }),
  qos: z
    .object({
      command: qosLevel.default(1).meta({
        title: 'Command QoS',
        description: 'QoS level for receiving commands and publishing their results',
      }),
      state: qosLevel.default(1).meta({
        title: 'State QoS',
        description: 'QoS level for publishing the state and the online status',
      }),
    })
    .prefault({})
    .meta({
      title: 'QoS levels',
      description: 'MQTT quality of service (QoS) levels',
    }),
  retain: z.boolean().default(true).meta({
    title: 'Retain state',
    description: 'Publish the state as retained messages, so that new subscribers receive the current state immediately',
  }),
  tls: z
    .object({
      ca: z.string().optional().meta({
        title: 'CA certificate path',
        description: 'Path to a CA certificate in PEM format. Required if the certificate of the broker is not signed by a public CA.',
      }),
      cert: z.string().optional().meta({
        title: 'Client certificate path',
        description: 'Path to the client certificate in PEM format, for mutual TLS',
      }),
      key: z.string().optional().meta({
        title: 'Client key path',
        description: 'Path to the private key of the client certificate in PEM format, for mutual TLS',
      }),
      servername: z.string().optional().meta({
        title: 'SNI server name',
        description: 'Server name for TLS (SNI). Set this if the hostname of the broker doesn\'t match its certificate.',
      }),
      rejectUnauthorized: z.boolean().default(true).meta({
        title: 'Reject untrusted certs',
        description: 'Reject brokers with an untrusted certificate. Disabling this is insecure. To use a self-signed certificate, set `ca` instead.',
      }),
    })
    .prefault({})
    .meta({
      title: 'TLS',
      description: 'TLS options for `mqtts://` and `wss://` URLs',
    }),
  command: z
    .object({
      enabled: z.boolean().default(true).meta({
        title: 'Accept commands',
        description: 'Run commands that are received on the topic `<baseTopic>/<name>/command`, and on `<baseTopic>/command` when they select this gateway',
      }),
      allow: z.array(z.string()).optional().meta({
        title: 'Command allowlist',
        description:
          'Names of the allowed commands. By default, all commands are allowed. An empty list allows none.',
      }),
      // mirrors ROLES in @/core/auth — this file must stay alias-free
      role: z.enum([
        'viewer',
        'operator',
        'admin',
      ]).default('operator').meta({
        title: 'Command role',
        description:
          'Role of commands that are received over MQTT. Some commands require `admin`, for example `settings:set`. This only applies if authentication is enabled. The gateway doesn\'t authenticate MQTT clients, so restrict access in the broker.',
      }),
    })
    .prefault({})
    .meta({
      title: 'Inbound commands',
      description: 'Options for commands that are received over MQTT',
    }),
});
