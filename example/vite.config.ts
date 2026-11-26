import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const src = fileURLToPath(new URL('../src', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Run the example against the library source.
    alias: [
      { find: /^react-three-sky\/effects$/, replacement: `${src}/effects/index.ts` },
      { find: /^react-three-sky\/editor$/, replacement: `${src}/editor/index.ts` },
      { find: /^react-three-sky$/, replacement: `${src}/index.ts` },
    ],
    // One copy of each, shared by the library source and the example.
    dedupe: ['three', 'react', 'react-dom', '@react-three/fiber', '@react-three/tsl', '@pmndrs/sky'],
  },
  build: { target: 'es2022' },
})
