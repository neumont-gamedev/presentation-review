/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    plugins: [react()],
    server: { host: true },
    // The Firestore SDK is most of the phone bundle (~250 kB gzipped); the console is split out.
    build: { chunkSizeWarningLimit: 1100 },
    // rules/ and e2e/ need the emulators: see `npm run test:rules` and `npm run test:e2e`.
    test: { environment: 'node', exclude: ['**/node_modules/**', 'rules/**', 'e2e/**'] },
});
