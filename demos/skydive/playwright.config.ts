import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir:'./e2e', timeout:45000, workers:1, reporter:'list',
  use:{ ...devices['Desktop Chrome'],baseURL:process.env.SKYDIVE_TEST_URL || 'http://localhost:3000',
    launchOptions:process.env.SKYDIVE_CHROMIUM ? {executablePath:process.env.SKYDIVE_CHROMIUM} : {} },
});
