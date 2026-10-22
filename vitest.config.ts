import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));

// Tests import package *source* (not build output) so `npm test` works without a prior build.
// `npm run smoke` deliberately exercises the built `dist/` entry points instead.
const packageEntry = (name: string) => `${root}packages/${name}/src/index.ts`;

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@nexora\/shared-types$/, replacement: packageEntry('shared-types') },
      { find: /^@nexora\/config$/, replacement: packageEntry('config') },
      { find: /^@nexora\/auth$/, replacement: packageEntry('auth') },
      { find: /^@nexora\/blockchain-crypto$/, replacement: packageEntry('blockchain-crypto') },
      { find: /^@nexora\/blockchain-core$/, replacement: packageEntry('blockchain-core') },
      { find: /^@nexora\/blockchain-storage$/, replacement: packageEntry('blockchain-storage') },
      { find: /^@nexora\/transaction-engine$/, replacement: packageEntry('transaction-engine') },
      { find: /^@nexora\/blockchain-network$/, replacement: packageEntry('blockchain-network') }
    ]
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    globals: false,
    restoreMocks: true
  }
});
