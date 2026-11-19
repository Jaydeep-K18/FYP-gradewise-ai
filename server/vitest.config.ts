import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/global-setup.ts'],
    // Integration tests share one in-memory MongoDB; run files one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 180_000,
    env: {
      NODE_ENV: 'test',
      GRADEWISE_SKIP_ENV_FILE: '1',
      AI_PROVIDER: 'mock',
      JWT_SECRET: 'test-secret-test-secret-test-secret-1234',
      GRADING_RUNS: '2',
      SECOND_READ: 'true',
      // Grading-workflow tests inject fake AI providers; the HTR path has its own tests with a stub service.
      TRANSCRIPTION_ENGINE: 'gemini-vision',
      HTR_SERVICE_URL: 'http://127.0.0.1:18100',
    },
  },
});
