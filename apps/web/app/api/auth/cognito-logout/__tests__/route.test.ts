import { redirect } from 'next/navigation';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Like Next.js, stop the handler as soon as it redirects.
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('Test redirect');
  }),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

async function getRedirectUrl(environment: string, origin?: string) {
  vi.stubEnv('NODE_ENV', environment);
  vi.stubEnv('NEXTAUTH_URL', origin);
  vi.stubEnv('COGNITO_DOMAIN_URL', 'https://login.example');
  vi.stubEnv('COGNITO_CLIENT_ID', 'test-client');

  // The route selects its URL validation rules when the module loads.
  vi.resetModules();
  const { GET } = await import('../route');

  expect(GET).toThrow('Test redirect');

  const [destination] = vi.mocked(redirect).mock.calls[0];
  return destination;
}

describe('GET /api/auth/cognito-logout', () => {
  it.each([
    ['production', 'https://storyverse.example'],
    ['development', 'http://localhost:3000'],
  ])('redirects to Cognito logout in %s', async (environment, origin) => {
    const url = new URL(await getRedirectUrl(environment, origin));

    expect(url.origin).toBe('https://login.example');
    expect(url.pathname).toBe('/logout');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'test-client',
      logout_uri: `${origin}/`,
    });
  });

  it('rejects HTTP localhost in production', async () => {
    const url = await getRedirectUrl('production', 'http://localhost:3000');

    expect(url).toBe('/');
  });

  it('returns home when NEXTAUTH_URL is missing', async () => {
    const url = await getRedirectUrl('production');

    expect(url).toBe('/');
  });
});
