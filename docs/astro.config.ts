import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

// The same pages twice: as the website, and as what the catode plugin serves at the root of its port.
const isForPlugin = process.env['DOCS_FOR'] === 'plugin';

export default defineConfig({
  ...(isForPlugin
    ? { outDir: 'dist/plugin/site' }
    : {
        site: 'https://catodehq.github.io',
        base: '/catode',
        outDir: 'dist/website',
      }),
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
