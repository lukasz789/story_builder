import { createRequire } from 'node:module';

import { encode } from 'next-auth/jwt';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GET, POST } from '../../../app/api/auth/[...nextauth]/route';
import { requireAccessToken } from '../../../lib/auth/session';

vi.mock('server-only', () => ({}));

vi.mock('../../../lib/auth/internal/cognitoClientSecret', () => ({
  getCognitoClientSecret: async () => 'test-client-secret',
}));

// Load the same CommonJS dependencies that NextAuth v4 uses internally.
const requireFromWeb = createRequire(import.meta.url);
const requireFromNextAuth = createRequire(requireFromWeb.resolve('next-auth'));

const nextHeaders = requireFromWeb('next/headers');
const { Issuer } = requireFromNextAuth('openid-client');

const issuerUrl = 'https://identity.example/test-pool';

function mockCognito(expiresAt: number) {
  const issuer = new Issuer({
    issuer: issuerUrl,
    authorization_endpoint: 'https://login.example/oauth2/authorize',
    token_endpoint: 'https://login.example/oauth2/token',
  });

  // Replace external discovery and token exchange with local responses.
  vi.spyOn(Issuer, 'discover').mockResolvedValue(issuer);

  vi.spyOn(issuer.Client.prototype, 'callback').mockResolvedValue({
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    expires_at: expiresAt,
    claims: () => ({
      sub: 'test-user',
      email: 'alice@example.com',
    }),
  });
}

// Preserve cookies between requests, as a browser would.
function createAuthClient(origin: string) {
  const cookies = new Map<string, string>();

  return async function sendRequest(
    path: string,
    form?: Record<string, string>,
  ): Promise<Response> {
    const request = new NextRequest(`${origin}/api/auth/${path}`, {
      method: form ? 'POST' : 'GET',
      headers: { cookie: [...cookies.values()].join('; ') },
      body: form ? new URLSearchParams(form) : undefined,
    });

    vi.spyOn(nextHeaders, 'headers').mockResolvedValue(request.headers);
    vi.spyOn(nextHeaders, 'cookies').mockResolvedValue(request.cookies);

    const handler = form ? POST : GET;
    const nextauth = path.split('?')[0].split('/');

    const response: Response = await handler(request, {
      params: Promise.resolve({ nextauth }),
    });

    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const [name] = pair.split('=');

      cookies.set(name, pair);
    }

    return response;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('Cognito OAuth', () => {
  it.each(['http://localhost:3000', 'https://storyverse.example'])(
    'handles sign-in and sign-out at %s',
    async (origin) => {
      vi.stubEnv('NEXTAUTH_URL', origin);
      vi.stubEnv('NEXTAUTH_SECRET', 'test-session-secret');
      vi.stubEnv('COGNITO_ISSUER', issuerUrl);
      vi.stubEnv('COGNITO_CLIENT_ID', 'test-client');
      vi.stubEnv('COGNITO_CLIENT_SECRET_ARN', 'test-secret-arn');

      const expiresAt = Math.floor(Date.now() / 1000) + 3600;

      mockCognito(expiresAt);

      const sendRequest = createAuthClient(origin);

      const providersResponse = await sendRequest('providers');
      const providers = await providersResponse.json();

      expect(Object.keys(providers)).toEqual(['cognito']);

      const csrfResponse = await sendRequest('csrf');
      const { csrfToken } = await csrfResponse.json();

      const signInResponse = await sendRequest('signin/cognito', {
        csrfToken,
        callbackUrl: '/',
      });

      const authorizationUrl = new URL(signInResponse.headers.get('location')!);
      const params = authorizationUrl.searchParams;

      expect(params.get('identity_provider')).toBe('Google');
      expect(params.get('response_type')).toBe('code');
      expect(params.get('scope')?.split(' ').toSorted()).toEqual([
        'email',
        'openid',
        'storyverse/generate',
      ]);
      expect(params.get('code_challenge_method')).toBe('S256');
      expect(params.get('code_challenge')).toBeTruthy();
      expect(params.get('state')).toBeTruthy();
      expect(params.get('redirect_uri')).toBe(
        `${origin}/api/auth/callback/cognito`,
      );

      const callbackParams = new URLSearchParams({
        code: 'test-authorization-code',
        state: params.get('state')!,
      });

      const callbackResponse = await sendRequest(
        `callback/cognito?${callbackParams}`,
      );

      expect(callbackResponse.headers.get('location')).toBe(`${origin}/`);

      const sessionResponse = await sendRequest('session');

      expect(await sessionResponse.json()).toStrictEqual({
        user: { email: 'alice@example.com' },
        expires: new Date(expiresAt * 1000).toISOString(),
      });

      await expect(requireAccessToken()).resolves.toBe('test-access-token');

      const signOutResponse = await sendRequest('signout', {
        csrfToken,
        callbackUrl: '/api/auth/cognito-logout',
      });

      expect(signOutResponse.headers.get('location')).toBe(
        `${origin}/api/auth/cognito-logout`,
      );

      const signedOutSession = await sendRequest('session');

      expect(await signedOutSession.json()).toStrictEqual({});
    },
  );
});

describe('GET /api/auth/session', () => {
  it('returns an empty session when the access token expires', async () => {
    const origin = 'https://storyverse.example';
    const sessionSecret = 'test-session-secret';
    const cookieName = '__Secure-next-auth.session-token';

    vi.stubEnv('NEXTAUTH_URL', origin);
    vi.stubEnv('NEXTAUTH_SECRET', sessionSecret);

    const request = new NextRequest(`${origin}/api/auth/session`);

    // Read the same cookie before and at the access token's expiration.
    vi.useFakeTimers({ toFake: ['Date'] });
    const expiresAt = Date.now() + 60_000;

    const cookie = await encode({
      secret: sessionSecret,
      token: {
        email: 'alice@example.com',
        accessToken: 'test-access-token',
        accessTokenExpiresAt: expiresAt,
      },
    });

    request.cookies.set(cookieName, cookie);

    vi.spyOn(nextHeaders, 'headers').mockResolvedValue(request.headers);
    vi.spyOn(nextHeaders, 'cookies').mockResolvedValue(request.cookies);

    function readSession(): Promise<Response> {
      return GET(request, {
        params: Promise.resolve({ nextauth: ['session'] }),
      });
    }

    const activeSession = await readSession();
    expect(await activeSession.json()).toMatchObject({
      user: { email: 'alice@example.com' },
    });

    vi.setSystemTime(expiresAt);

    const expiredSession = await readSession();
    expect(await expiredSession.json()).toStrictEqual({});
  });
});
