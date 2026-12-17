import { describe, expect, it } from 'vitest';

const valid = { NODE_ENV: 'development', PORT: '3000' } as const;

describe('environment configuration contract', () => {
  it.each(['development', 'test', 'production'])('accepts NODE_ENV=%s', async (mode) => {
    const { parseEnvironment } = await import('../../src/config/environment.js');
    expect(parseEnvironment({ ...valid, NODE_ENV: mode })).toEqual({
      nodeEnv: mode,
      port: 3000,
    });
  });

  it.each(['1', '65535'])('accepts port boundary %s', async (port) => {
    const { parseEnvironment } = await import('../../src/config/environment.js');
    expect(parseEnvironment({ ...valid, PORT: port }).port).toBe(Number(port));
  });

  it('returns immutable config and ignores unrelated variables without mutating input', async () => {
    const { parseEnvironment } = await import('../../src/config/environment.js');
    const input = Object.freeze({ ...valid, SECRET: 'not-for-config' });
    const config = parseEnvironment(input);
    expect(config).toEqual({ nodeEnv: 'development', port: 3000 });
    expect(Object.isFrozen(config)).toBe(true);
    expect(input.SECRET).toBe('not-for-config');
  });

  it.each(['NODE_ENV', 'PORT'] as const)('rejects missing %s', async (key) => {
    const { parseEnvironment } = await import('../../src/config/environment.js');
    expect(() => parseEnvironment({ ...valid, [key]: undefined })).toThrow(key);
  });

  it.each(['', 'staging', 'Production', 'SECRET_MODE_VALUE'])(
    'rejects invalid NODE_ENV %j',
    async (mode) => {
      const { parseEnvironment } = await import('../../src/config/environment.js');
      expect(() => parseEnvironment({ ...valid, NODE_ENV: mode })).toThrow('NODE_ENV');
    },
  );

  it.each(['', '0', '65536', '-1', '1.5', ' 3000', '3000 ', '1e3', '0x10', '03000', 'abc'])(
    'rejects invalid PORT %j',
    async (port) => {
      const { parseEnvironment } = await import('../../src/config/environment.js');
      expect(() => parseEnvironment({ ...valid, PORT: port })).toThrow('PORT');
    },
  );

  it('aggregates field names without leaking supplied values', async () => {
    const { parseEnvironment } = await import('../../src/config/environment.js');
    expect(() =>
      parseEnvironment({
        NODE_ENV: 'SECRET_MODE_VALUE',
        PORT: 'SECRET_PORT_VALUE',
        DATABASE_URL: 'SECRET_DATABASE_VALUE',
      }),
    ).toThrow(/^Invalid environment configuration: NODE_ENV, PORT$/);
  });
});
