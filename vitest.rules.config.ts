import { defineConfig } from 'vitest/config';

// Security rules tests run against the emulators, so they're separate from `npm test`.
export default defineConfig({
    test: {
        include: ['rules/**/*.test.ts'],
        environment: 'node',
        // Tests share one emulator and one test class, so run them in order.
        fileParallelism: false,
        testTimeout: 20000,
        hookTimeout: 30000,
    },
});
