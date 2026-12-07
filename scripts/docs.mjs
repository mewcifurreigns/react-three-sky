// Builds the docs site (docs/ -> out/) with the pmndrs/docs CLI.
//
// The CLI reads its site settings from environment variables. CI
// (.github/workflows/docs.yml) sets them for GitHub Pages; this script fills
// in local defaults for anything not already set, so `pnpm run docs` works on
// its own. Preview the result with `npx serve out`.
import { spawnSync } from 'node:child_process'

const repo = 'mewcifurreigns/react-three-sky'

const defaults = {
  NEXT_PUBLIC_LIBNAME: 'react-three-sky',
  NEXT_PUBLIC_LIBNAME_SHORT: 'sky',
  NEXT_PUBLIC_URL: 'http://localhost:3000',
  // Empty for a local preview at the server root. Pages serves under /react-three-sky.
  BASE_PATH: '',
  HOME_REDIRECT: '/getting-started/introduction',
  MDX_BASEURL: `https://github.com/${repo}/raw/main/docs`,
  SOURCECODE_BASEURL: `https://github.com/${repo}/tree/main`,
  EDIT_BASEURL: `https://github.com/${repo}/edit/main/docs`,
  ICON: '🌅',
  GITHUB: repo,
  DISCORD: 'https://discord.gg/poimandres',
}

const env = { ...defaults, ...process.env }

const result = spawnSync('npx', ['-y', '@pmndrs/docs@4', 'build', 'docs', 'out', '--format', 'website'], {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
})

process.exit(result.status ?? 1)
