import { SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = new SecretsManagerClient({});
const send = vi.fn();

// Prevent all requests to AWS Secrets Manager.
client.send = send;

const secretArn =
  'arn:aws:secretsmanager:eu-central-1:123456789012:secret:test';

const secret = 'A'.repeat(64);
const rotatedSecret = 'B'.repeat(64);

let secrets: typeof import('../apiOriginSecret');
let signal: AbortSignal;

beforeEach(async () => {
  // Load a fresh module so each test starts with an empty cache.
  vi.resetModules();
  vi.stubEnv('API_ORIGIN_SECRET_ARN', secretArn);
  send.mockReset();

  signal = new AbortController().signal;
  secrets = await import('../apiOriginSecret');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('getApiOriginSecret', () => {
  it('retrieves the secret using the configured ARN and abort signal', async () => {
    send.mockResolvedValueOnce({ SecretString: secret });

    const value = await secrets.getApiOriginSecret(client, signal);

    expect(value).toBe(secret);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        input: { SecretId: secretArn },
      }),
      { abortSignal: signal },
    );
  });

  it('refreshes the cached secret after five minutes', async () => {
    vi.useFakeTimers();

    send
      .mockResolvedValueOnce({ SecretString: secret })
      .mockResolvedValueOnce({ SecretString: rotatedSecret });

    expect(await secrets.getApiOriginSecret(client)).toBe(secret);

    vi.advanceTimersByTime(4 * 60 * 1000);

    expect(await secrets.getApiOriginSecret(client)).toBe(secret);
    expect(send).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60 * 1000);

    expect(await secrets.getApiOriginSecret(client)).toBe(rotatedSecret);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('does not reuse an expired secret when refresh fails', async () => {
    vi.useFakeTimers();

    send
      .mockResolvedValueOnce({ SecretString: secret })
      .mockRejectedValueOnce(new Error('Service unavailable'));

    await secrets.getApiOriginSecret(client);

    vi.advanceTimersByTime(5 * 60 * 1000);

    await expect(secrets.getApiOriginSecret(client)).rejects.toThrow(
      'Service unavailable',
    );
  });

  it('does not reuse a cached secret for a different ARN', async () => {
    send
      .mockResolvedValueOnce({ SecretString: secret })
      .mockResolvedValueOnce({ SecretString: rotatedSecret });

    await secrets.getApiOriginSecret(client);

    vi.stubEnv('API_ORIGIN_SECRET_ARN', `${secretArn}-other`);

    expect(await secrets.getApiOriginSecret(client)).toBe(rotatedSecret);
  });

  it('rejects missing configuration without accessing Secrets Manager', async () => {
    vi.stubEnv('API_ORIGIN_SECRET_ARN', undefined);

    await expect(secrets.getApiOriginSecret(client)).rejects.toThrow(
      'Missing API_ORIGIN_SECRET_ARN.',
    );

    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', {}],
    ['incorrect length', { SecretString: 'A'.repeat(63) }],
    ['invalid characters', { SecretString: '!'.repeat(64) }],
  ])('rejects a secret with %s value', async (_, response) => {
    send.mockResolvedValueOnce(response);

    await expect(secrets.getApiOriginSecret(client)).rejects.toThrow(
      'Invalid API origin secret.',
    );
  });

  it('propagates Secrets Manager failures', async () => {
    send.mockRejectedValueOnce(new Error('Service unavailable'));

    await expect(secrets.getApiOriginSecret(client)).rejects.toThrow(
      'Service unavailable',
    );
  });
});
