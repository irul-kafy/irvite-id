import { defineConfig, devices } from '@playwright/test';

const PORT = 3002;

const viewports = [
  { name: 'w360', width: 360, height: 640 },
  { name: 'w390', width: 390, height: 844 },
  { name: 'w430', width: 430, height: 932 },
] as const;

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  snapshotPathTemplate: '{testDir}/visual/__snapshots__/{arg}-{projectName}{ext}',
  fullyParallel: true,
  reporter: [['list']],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002 } },
  use: {
    baseURL: `http://localhost:${PORT}`,
    browserName: 'chromium',
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
  },
  projects: viewports.map((v) => ({
    name: v.name,
    use: { ...devices['Desktop Chrome'], viewport: { width: v.width, height: v.height }, deviceScaleFactor: 1, reducedMotion: 'reduce' as const },
  })),
  webServer: {
    command: 'npm run dev -w web-invitation',
    port: PORT,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
