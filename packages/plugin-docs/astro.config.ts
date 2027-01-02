import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

export default defineConfig({
  // The public address. Previews and `catode docs` name it as the original of each page.
  site: 'https://catode.cloudflare3438.workers.dev',
  // One build for both: the website, and what the catode plugin serves.
  outDir: 'dist/plugin/site',
  trailingSlash: 'always',
  integrations: [
    starlight({
      title: 'Catode',
      description: 'Self-hosted digital signage software for Linux.',
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/catodehq/catode',
        },
      ],
      editLink: { baseUrl: 'https://github.com/catodehq/catode/edit/main/packages/plugin-docs/' },
      components: { SiteTitle: './src/components/SiteTitle.astro' },
      customCss: [
        '@fontsource-variable/archivo/wdth.css',
        '@fontsource-variable/instrument-sans/wght.css',
        '@fontsource-variable/jetbrains-mono/wght.css',
        './src/styles/theme.css',
        './src/styles/diagram.css',
      ],
      sidebar: [
        {
          label: 'Getting started',
          items: [
            'getting-started/introduction',
            'getting-started/installation',
            'getting-started/quick-start',
          ],
        },
        {
          label: 'Concepts',
          items: [
            'concepts/channels-outputs-layouts',
            'concepts/customizing-channels',
            'concepts/glossary',
          ],
        },
        {
          label: 'Automation',
          items: [
            'automation/cron-jobs',
            'automation/webhooks',
            'automation/scripts',
            'automation/mqtt',
          ],
        },
        {
          label: 'Display',
          items: [
            'display/notifications',
            'display/lock-screen',
            'display/screenshots',
          ],
        },
        {
          label: 'Administration',
          items: [
            'administration/configuration',
            'administration/remote-access',
            'administration/maintenance',
          ],
        },
        {
          label: 'Plugin development',
          items: [
            'plugin-development/create-a-plugin',
            'plugin-development/plugin-structure',
            'plugin-development/state-and-commands',
            'plugin-development/queries-types-and-errors',
            'plugin-development/timers',
            'plugin-development/collections',
            'plugin-development/custom-collections',
            'plugin-development/use-other-plugins',
            'plugin-development/configuration-and-settings',
            'plugin-development/serve-files',
            'plugin-development/provide-channels',
            'plugin-development/extend-the-renderer',
            'plugin-development/api-cli-and-web-ui',
            'plugin-development/testing',
            'plugin-development/debugging',
            'plugin-development/publishing',
          ],
        },
        {
          label: 'Architecture',
          items: [
            'architecture/overview',
            'architecture/command-processing',
            'architecture/state-and-persistence',
            'architecture/startup-and-shutdown',
          ],
        },
        {
          label: 'Reference',
          items: [
            {
              label: 'Configuration options',
              link: '/reference/config/',
            },
            {
              label: 'Commands',
              link: '/reference/commands/',
            },
            {
              label: 'Queries',
              link: '/reference/queries/',
            },
            {
              label: 'Events',
              link: '/reference/events/',
            },
            {
              label: 'Built-in plugins',
              link: '/reference/plugins/',
            },
            'reference/durations',
          ],
        },
      ],
    }),
  ],
});
