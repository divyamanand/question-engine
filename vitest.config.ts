import { defineConfig } from 'vitest/config';

const container = { testTimeout: 30_000, hookTimeout: 180_000 };

export default defineConfig({
  test: {
    allowOnly: false,
    fileParallelism: false,
    projects: [
      { test: { name: 'fixtures', include: ['fixtures/**/*.spec.ts'] } },
      { test: { name: 'unit', include: ['test/unit/**/*.spec.ts'] } },
      {
        test: {
          name: 'integration',
          include: ['test/integration/**/*.spec.ts'],
          fileParallelism: false,
          ...container,
        },
      },
      {
        test: {
          name: 'e2e',
          include: ['test/e2e/**/*.spec.ts'],
          globalSetup: ['test/support/build-dist.ts'],
          fileParallelism: false,
          ...container,
        },
      },
    ],
  },
});
