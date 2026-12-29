import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authorizePrivateRequest } from '../authorizePrivateRequest.js';
import { isValidApiOriginSecret } from '../internal/apiOriginSecret.js';

vi.mock('../internal/apiOriginSecret.js', () => ({
  isValidApiOriginSecret: vi.fn(),
}));

const validateSecret = vi.mocked(isValidApiOriginSecret);

const claims = {
  sub: 'user-123',
  token_use: 'access',
  scope: 'openid email storyverse/generate',
};

function createEvent(method: string, tokenClaims: Record<string, unknown>) {
  return {
    headers: {
      'x-origin-secret': 'test-secret',
    },
    requestContext: {
      http: { method },
      authorizer: {
        jwt: { claims: tokenClaims },
      },
    },
  };
}

describe('authorizePrivateRequest', () => {
  beforeEach(() => {
    validateSecret.mockReset();
    validateSecret.mockResolvedValue(true);
  });

  it('allows GET without generation permission', async () => {
    const event = createEvent('GET', {
      ...claims,
      scope: 'openid email',
    });

    expect(await authorizePrivateRequest(event)).toEqual({
      authorized: true,
      ownerId: claims.sub,
    });
  });

  it('allows POST with generation permission', async () => {
    const event = createEvent('POST', claims);

    expect(await authorizePrivateRequest(event)).toEqual({
      authorized: true,
      ownerId: claims.sub,
    });
  });

  it.each([
    ['missing claims', {}],
    ['ID token', { ...claims, token_use: 'id' }],
    ['missing subject', { ...claims, sub: undefined }],
  ])('returns 401 for %s', async (_, tokenClaims) => {
    const event = createEvent('GET', tokenClaims);

    expect(await authorizePrivateRequest(event)).toEqual({
      authorized: false,
      statusCode: 401,
    });
  });

  it.each(['openid email', 'openid email storyverse/generate-extra'])(
    'rejects POST with insufficient scope: %s',
    async (scope) => {
      const event = createEvent('POST', { ...claims, scope });

      expect(await authorizePrivateRequest(event)).toEqual({
        authorized: false,
        statusCode: 403,
      });
    },
  );

  it('rejects unsupported HTTP methods', async () => {
    const event = createEvent('DELETE', claims);

    expect(await authorizePrivateRequest(event)).toEqual({
      authorized: false,
      statusCode: 403,
    });
  });

  it('rejects an invalid origin secret', async () => {
    validateSecret.mockResolvedValueOnce(false);

    const event = createEvent('GET', claims);

    expect(await authorizePrivateRequest(event)).toEqual({
      authorized: false,
      statusCode: 403,
    });
  });

  it('returns 503 when secret retrieval fails', async () => {
    validateSecret.mockRejectedValueOnce(new Error('Service unavailable'));

    const event = createEvent('GET', claims);

    expect(await authorizePrivateRequest(event)).toEqual({
      authorized: false,
      statusCode: 503,
    });
  });
});
