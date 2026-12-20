// Firestore security-rules tests. They need the emulator, so they are not part of `npm test`:
// run `npm run test:rules` (starts the emulator with firebase-tools; needs Java 21+, no login).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.emulator-test.ts'],
    testTimeout: 20000,
    hookTimeout: 60000,
    fileParallelism: false,
  },
});
