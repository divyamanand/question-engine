import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['experiments/e/**/*.spec.mjs'] } });
