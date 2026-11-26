import type { StorybookConfig } from '@storybook/react-vite'
import { fileURLToPath } from 'node:url'
import { mergeConfig } from 'vite'

const src = fileURLToPath(new URL('../src', import.meta.url))

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../stories/**/*.mdx', '../stories/**/*.stories.tsx'],
  core: { disableTelemetry: true },
  viteFinal: (config) =>
    mergeConfig(config, {
      resolve: {
        // Stories import the package by name and run against its source.
        alias: [
          { find: /^react-three-sky\/effects$/, replacement: `${src}/effects/index.ts` },
          { find: /^react-three-sky\/editor$/, replacement: `${src}/editor/index.ts` },
          { find: /^react-three-sky$/, replacement: `${src}/index.ts` },
        ],
        dedupe: ['three', 'react', 'react-dom', '@react-three/fiber', '@react-three/tsl', '@pmndrs/sky'],
      },
      build: { target: 'es2022' },
    }),
}

export default config
