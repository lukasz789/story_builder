import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendMock = vi.hoisted(() => vi.fn());

vi.mock('@aws-sdk/client-secrets-manager', async (importOriginal) => {
  const sdk =
    await importOriginal<typeof import('@aws-sdk/client-secrets-manager')>();

  return {
    GetSecretValueCommand: sdk.GetSecretValueCommand,
    SecretsManagerClient: class {
      send = sendMock;
    },
  };
});

const secretArn =
  'arn:aws:secretsmanager:eu-central-1:123456789012:secret:test';

const secret = 'A'.repeat(64);
const rotatedSecret = 'B'.repeat(64);

let secrets: typeof import('../apiOriginSecret.js');

beforeEach(async () => {
  // Load a fresh module so each test starts with an empty cache.
  vi.resetModules();
  vi.stubEnv('API_ORIGIN_SECRET_ARN', secretArn);
  sendMock.mockReset();

  secrets = await import('../apiOriginSecret.js');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('isValidApiOriginSecret', () => {
  it('accepts the secret stored under the configured ARN', async () => {
    sendMock.mockResolvedValueOnce({ SecretString: secret });

    expect(await secrets.isValidApiOriginSecret(secret)).toBe(true);

    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        input: { SecretId: secretArn },
      }),
    );
  });

  it('rejects an incorrect secret of the same length', async () => {
    sendMock.mockResolvedValueOnce({ SecretString: secret });

    expect(await secrets.isValidApiOriginSecret(rotatedSecret)).toBe(false);
  });

  it.each([
    ['missing', undefined],
    ['invalid format', 'invalid'],
    ['duplicate headers', `${secret},${secret}`],
  ])('rejects %s input without accessing Secrets Manager', async (_, value) => {
    expect(await secrets.isValidApiOriginSecret(value)).toBe(false);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('refreshes the cached secret after five minutes', async () => {
    vi.useFakeTimers();

    sendMock
      .mockResolvedValueOnce({ SecretString: secret })
      .mockResolvedValueOnce({ SecretString: rotatedSecret });

    expect(await secrets.isValidApiOriginSecret(secret)).toBe(true);

    vi.advanceTimersByTime(4 * 60 * 1000);

    expect(await secrets.isValidApiOriginSecret(secret)).toBe(true);
    expect(sendMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60 * 1000);

    expect(await secrets.isValidApiOriginSecret(rotatedSecret)).toBe(true);
    expect(await secrets.isValidApiOriginSecret(secret)).toBe(false);
    expect(sendMock).toHaveBeenCalledTimes(2);
  });

  it('rejects missing secret configuration', async () => {
    vi.stubEnv('API_ORIGIN_SECRET_ARN', undefined);

    await expect(secrets.isValidApiOriginSecret(secret)).rejects.toThrow();

    expect(sendMock).not.toHaveBeenCalled();
  });

  it.each([
    ['missing SecretString', {}],
    ['invalid secret format', { SecretString: 'invalid' }],
  ])('rejects %s in Secrets Manager', async (_, response) => {
    sendMock.mockResolvedValueOnce(response);

    await expect(secrets.isValidApiOriginSecret(secret)).rejects.toThrow();
  });

  it('propagates Secrets Manager failures', async () => {
    sendMock.mockRejectedValueOnce(new Error('Service unavailable'));

    await expect(secrets.isValidApiOriginSecret(secret)).rejects.toThrow();
  });
});
