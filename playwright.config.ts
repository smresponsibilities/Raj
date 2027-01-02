import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 600_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'artifacts/e2e-report.json' }]],
  outputDir: 'artifacts/e2e-results',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      args: ['--use-gl=angle', process.env.RAJ_MESA === '1' ? '--use-angle=gl-egl' : '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  projects: [
    {
      name: 'desktop-chromium',
      testMatch: [
        '**/viewer.spec.ts',
        '**/game-modes.spec.ts',
        '**/game-heroes.spec.ts',
        '**/game-mobile.spec.ts',
        '**/v2-features.spec.ts',
        '**/v3-features.spec.ts',
        '**/audit-mode.spec.ts',
      ],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'mobile-chromium',
      testMatch: ['**/viewer.spec.ts', '**/game-modes.spec.ts', '**/game-mobile.spec.ts', '**/v2-mobile.spec.ts', '**/v3-mobile.spec.ts'],
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
  ],
  webServer: {
    command: 'npm run preview',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
