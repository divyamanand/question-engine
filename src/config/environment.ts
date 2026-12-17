import { z } from 'zod';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z
    .string()
    .refine((value) => /^[1-9][0-9]{0,4}$/.test(value) && value === value.trim())
    .transform(Number)
    .pipe(z.number().int().min(1).max(65535)),
});

export type EnvironmentConfig = Readonly<{
  nodeEnv: z.infer<typeof environmentSchema>['NODE_ENV'];
  port: number;
}>;

export class EnvironmentConfigurationError extends Error {
  constructor(fields: readonly ('NODE_ENV' | 'PORT')[]) {
    super(`Invalid environment configuration: ${fields.join(', ')}`);
    this.name = 'EnvironmentConfigurationError';
  }
}

export function parseEnvironment(
  env: Readonly<Record<string, string | undefined>>,
): EnvironmentConfig {
  const result = environmentSchema.safeParse({ NODE_ENV: env.NODE_ENV, PORT: env.PORT });

  if (!result.success) {
    const fields = (['NODE_ENV', 'PORT'] as const).filter((field) =>
      result.error.issues.some((issue) => issue.path[0] === field),
    );
    throw new EnvironmentConfigurationError(fields);
  }

  return Object.freeze({ nodeEnv: result.data.NODE_ENV, port: result.data.PORT });
}
