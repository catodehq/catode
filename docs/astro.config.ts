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
      title: 'catode',
      description: 'Managed digital signage: one service decides what every display shows.',
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/catodehq/catode',
        },
      ],
      editLink: { baseUrl: 'https://github.com/catodehq/catode/edit/main/docs/' },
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
          label: 'Get started',
          items: [
            'start/install',
            'start/first-display',
          ],
        },
        {
          label: 'Concepts',
          items: [
            'concepts/what-is-on-a-display',
            'concepts/glossary',
          ],
        },
        {
          label: 'Architecture',
          items: [
            'architecture/overview',
            'architecture/life-of-a-command',
            'architecture/config-settings-state',
            'architecture/start-and-stop',
          ],
        },
        {
          label: 'Reference',
          items: [
            {
              label: 'Built-in plugins',
              link: '/reference/plugins/',
            },
            {
              label: 'Config',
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
          ],
        },
      ],
    }),
  ],
});
