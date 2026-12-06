import { defineConfig, devices } from '@playwright/test';

// Browser tests of the full flow. Needs the emulators running (`npm run emulators`);
// starts its own Vite dev server on a port that doesn't clash with Herd.
export default defineConfig({
    testDir: 'e2e',
    timeout: 120_000,
    fullyParallel: false,
    workers: 1,
    reporter: 'list',
    use: {
        baseURL: 'http://127.0.0.1:5175',
        trace: 'retain-on-failure',
    },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
    webServer: {
        command: 'npx vite --port 5175 --strictPort --host 127.0.0.1',
        url: 'http://127.0.0.1:5175',
        reuseExistingServer: true,
        timeout: 60_000,
    },
});
