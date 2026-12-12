import { defineConfig } from 'vitest/config';

// One Vitest run covers every TypeScript package. Studio component tests opt into
// a DOM with a `// @vitest-environment jsdom` comment at the top of the file.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['packages/**/*.test.ts', 'adapters/**/*.test.ts', 'apps/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
});
