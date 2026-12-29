import { createRequire } from 'node:module';

import { encode } from 'next-auth/jwt';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AuthenticationRequiredError,
  requireAccessToken,
} from '../../../lib/auth/session';

vi.mock('server-only', () => ({}));

// NextAuth v4 loads next/headers through CommonJS require().
const nextHeaders = createRequire(import.meta.url)('next/headers');

const origin = 'https://storyverse.example';
const sessionSecret = 'test-session-secret';
const cookieName = '__Secure-next-auth.session-token';

let request: NextRequest;

beforeEach(() => {
  vi.stubEnv('NEXTAUTH_URL', origin);
  vi.stubEnv('NEXTAUTH_SECRET', sessionSecret);

  vi.useFakeTimers({ toFake: ['Date'] });

  request = new NextRequest(origin);

  vi.spyOn(nextHeaders, 'headers').mockResolvedValue(request.headers);
  vi.spyOn(nextHeaders, 'cookies').mockResolvedValue(request.cookies);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

// Create an encrypted session cookie using NextAuth's own implementation.
async function setSessionCookie(accessTokenExpiresAt: number) {
  const value = await encode({
    secret: sessionSecret,
    token: {
      accessToken: 'test-access-token',
      accessTokenExpiresAt,
    },
  });

  request.cookies.set(cookieName, value);
}

describe('requireAccessToken', () => {
  it('returns the access token for an active session', async () => {
    await setSessionCookie(Date.now() + 60_000);

    await expect(requireAccessToken()).resolves.toBe('test-access-token');
  });

  it('rejects an expired access token', async () => {
    await setSessionCookie(Date.now());

    await expect(requireAccessToken()).rejects.toBeInstanceOf(
      AuthenticationRequiredError,
    );
  });

  it('rejects requests without a session cookie', async () => {
    await expect(requireAccessToken()).rejects.toBeInstanceOf(
      AuthenticationRequiredError,
    );
  });

  it.each([
    ['missing', undefined],
    ['blank', '   '],
  ])(
    'rejects a %s NEXTAUTH_SECRET as a configuration error',
    async (_, value) => {
      vi.stubEnv('NEXTAUTH_SECRET', value);

      const result = requireAccessToken();

      await expect(result).rejects.toThrow('Missing NEXTAUTH_SECRET.');
      await expect(result).rejects.not.toBeInstanceOf(
        AuthenticationRequiredError,
      );
    },
  );
});
