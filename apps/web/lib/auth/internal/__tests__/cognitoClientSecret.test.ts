import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));

vi.mock('../../../aws/secretsManagerClient', () => ({
  secretsManagerClient: { send },
}));

const client = {
  secretArn: 'arn:aws:secretsmanager:eu-central-1:123456789012:secret:test',
  clientId: 'test-client',
  userPoolId: 'eu-central-1_TEST',
};

const secret = {
  userPoolId: client.userPoolId,
  userPoolClientId: client.clientId,
  clientSecretValue: 'test-secret',
};

// Build a Secrets Manager response, overriding only the fields needed by a test.
function secretResponse(overrides: Partial<typeof secret> = {}) {
  return {
    SecretString: JSON.stringify({ ...secret, ...overrides }),
  };
}

let secrets: typeof import('../cognitoClientSecret');

beforeEach(async () => {
  // Load a fresh module so each test starts with an empty cache.
  vi.resetModules();
  send.mockReset();
  secrets = await import('../cognitoClientSecret');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getCognitoClientSecret', () => {
  it('retrieves the secret using the configured ARN', async () => {
    send.mockResolvedValueOnce(secretResponse());

    const value = await secrets.getCognitoClientSecret(client);

    expect(value).toBe('test-secret');
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        input: { SecretId: client.secretArn },
      }),
    );
  });

  it('reuses the cached secret until it expires', async () => {
    vi.useFakeTimers();

    send.mockResolvedValueOnce(secretResponse()).mockResolvedValueOnce(
      secretResponse({
        clientSecretValue: 'rotated-secret',
      }),
    );

    expect(await secrets.getCognitoClientSecret(client)).toBe('test-secret');

    // The cached secret is still valid after four minutes.
    vi.advanceTimersByTime(4 * 60 * 1000);

    expect(await secrets.getCognitoClientSecret(client)).toBe('test-secret');
    expect(send).toHaveBeenCalledTimes(1);

    // After five minutes, retrieve the current secret from AWS.
    vi.advanceTimersByTime(60 * 1000);

    expect(await secrets.getCognitoClientSecret(client)).toBe('rotated-secret');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('does not reuse a cached secret for another client', async () => {
    const otherClient = { ...client, clientId: 'another-client' };

    send.mockResolvedValueOnce(secretResponse()).mockResolvedValueOnce(
      secretResponse({
        userPoolClientId: otherClient.clientId,
        clientSecretValue: 'another-secret',
      }),
    );

    await secrets.getCognitoClientSecret(client);

    expect(await secrets.getCognitoClientSecret(otherClient)).toBe(
      'another-secret',
    );
  });

  it.each([
    ['missing SecretString', {}],
    ['missing fields', { SecretString: '{}' }],
    ['blank secret', secretResponse({ clientSecretValue: '   ' })],
  ])('rejects %s', async (_, response) => {
    send.mockResolvedValueOnce(response);

    await expect(secrets.getCognitoClientSecret(client)).rejects.toThrow(
      'Invalid Cognito client secret',
    );
  });

  it.each([
    ['invalid JSON', { SecretString: secret.clientSecretValue }],
    [
      'incorrect user pool',
      secretResponse({ userPoolId: 'eu-central-1_OTHER' }),
    ],
    [
      'incorrect client ID',
      secretResponse({ userPoolClientId: 'incorrect-client' }),
    ],
  ])('rejects %s without exposing the secret', async (_, response) => {
    send.mockResolvedValueOnce(response);

    const result = secrets.getCognitoClientSecret(client);

    await expect(result).rejects.toThrow('Invalid Cognito client secret');
    await expect(result).rejects.not.toThrow(secret.clientSecretValue);
  });
});
