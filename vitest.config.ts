import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const mock = (file: string) => fileURLToPath(new URL(`./test/mocks/${file}`, import.meta.url))

export default defineConfig({
  resolve: {
    // R3F's renderer and the TSL pipeline hook need a WebGPU canvas. The
    // components are tested against small stand-ins that run the same hooks
    // (`useThree`, `useFrame`, `useRenderPipeline`) and expose what they got.
    alias: {
      '@react-three/fiber': mock('fiber.ts'),
      '@react-three/tsl': mock('tsl.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
    restoreMocks: true,
  },
})
