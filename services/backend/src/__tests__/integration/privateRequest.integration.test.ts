import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authorizePrivateRequest } from '../../auth/authorizePrivateRequest.js';
import { errorResponse } from '../../http/responses.js';

const originSecret = 'A'.repeat(64);

vi.mock('@aws-sdk/client-secrets-manager', async (importOriginal) => {
  const sdk =
    await importOriginal<typeof import('@aws-sdk/client-secrets-manager')>();

  return {
    GetSecretValueCommand: sdk.GetSecretValueCommand,
    SecretsManagerClient: class {
      async send() {
        return { SecretString: originSecret };
      }
    },
  };
});

function createEvent() {
  return {
    headers: {
      'x-origin-secret': originSecret,
    },
    requestContext: {
      http: {
        method: 'POST',
      },
      authorizer: {
        jwt: {
          claims: {
            sub: 'authenticated-user',
            token_use: 'access',
            scope: 'openid email storyverse/generate',
          },
        },
      },
    },
    body: JSON.stringify({ ownerId: 'another-user' }),
  };
}

// Simulates a protected Lambda before the actual handlers are implemented.
async function handler(event: ReturnType<typeof createEvent>) {
  const authorization = await authorizePrivateRequest(event);

  if (!authorization.authorized) {
    return errorResponse(authorization.statusCode);
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ ownerId: authorization.ownerId }),
  };
}

beforeEach(() => {
  vi.stubEnv(
    'API_ORIGIN_SECRET_ARN',
    'arn:aws:secretsmanager:eu-central-1:123456789012:secret:test',
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Private API authorization', () => {
  it('uses the authenticated user instead of the ownerId from the body', async () => {
    const response = await handler(createEvent());

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({
      ownerId: 'authenticated-user',
    });
  });

  it('rejects an ID token', async () => {
    const event = createEvent();
    event.requestContext.authorizer.jwt.claims.token_use = 'id';

    const response = await handler(event);

    expect(response.statusCode).toBe(401);
    expect(JSON.parse(response.body)).toMatchObject({
      error: { code: 'UNAUTHORIZED' },
      correlationId: expect.any(String),
    });
  });

  it('rejects an invalid origin secret', async () => {
    const event = createEvent();
    event.headers['x-origin-secret'] = 'B'.repeat(64);

    const response = await handler(event);

    expect(response.statusCode).toBe(403);
    expect(JSON.parse(response.body)).toMatchObject({
      error: { code: 'FORBIDDEN' },
      correlationId: expect.any(String),
    });
  });

});
