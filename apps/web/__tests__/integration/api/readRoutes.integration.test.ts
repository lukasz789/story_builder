import { createRequire } from 'node:module';

import { getApiOriginSecret } from '@storyverse/shared-utils/apiOriginSecret';
import { encode } from 'next-auth/jwt';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pendingJob } from '@/__tests__/fixtures/job';
import { GET as getJob } from '@/app/api/jobs/[jobId]/route';
import { GET as getFeed } from '@/app/api/read/feed/route';
import { GET as getChildren } from '@/app/api/read/stories/[storyId]/chapters/[chapterId]/children/route';

vi.mock('server-only', () => ({}));

vi.mock('@storyverse/shared-utils/apiOriginSecret', () => ({
  getApiOriginSecret: vi.fn(),
}));

const fetchMock = vi.fn<typeof fetch>();

// NextAuth v4 loads next/headers through CommonJS require().
const nextHeaders = createRequire(import.meta.url)('next/headers');

const origin = 'https://storyverse.example';
const apiUrl = 'https://abc123def4.execute-api.eu-central-1.amazonaws.com';

const { storyId, chapterId, jobId } = pendingJob;
const sessionSecret = 'test-session-secret';
const accessToken = 'test-access-token';
const originSecret = 'a'.repeat(64);

beforeEach(() => {
  vi.stubEnv('API_URL', apiUrl);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('public read routes', () => {
  it('returns the public feed without a session', async () => {
    const data = { items: [], nextCursor: null };

    fetchMock.mockResolvedValue(Response.json(data));

    const request = new Request(`${origin}/api/read/feed`);
    const response = await getFeed(request);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual(data);
  });

  it('forwards story ID, chapter ID and cursor to the API', async () => {
    const path = `/stories/${storyId}/chapters/${chapterId}/children`;
    const data = { items: [], nextCursor: 'next-page' };

    fetchMock.mockResolvedValue(Response.json(data));

    const request = new Request(`${origin}/api/read${path}?cursor=page-2`);

    const response = await getChildren(request, {
      params: Promise.resolve({ storyId, chapterId }),
    });

    const [url] = fetchMock.mock.calls[0];

    expect(url.toString()).toBe(`${apiUrl}${path}?cursor=page-2`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual(data);
  });

  it.each([
    ['unknown URL parameter', 'url=https://example.com'],
    ['repeated cursor', 'cursor=first&cursor=second'],
  ])('rejects a request with an %s', async (_, query) => {
    const request = new Request(`${origin}/api/read/feed?${query}`);

    const response = await getFeed(request);

    expect(response.status).toBe(400);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('private job route', () => {
  let request: NextRequest;

  beforeEach(() => {
    vi.stubEnv('NEXTAUTH_URL', origin);
    vi.stubEnv('NEXTAUTH_SECRET', sessionSecret);

    request = new NextRequest(`${origin}/api/jobs/${jobId}`);

    vi.spyOn(nextHeaders, 'headers').mockResolvedValue(request.headers);
    vi.spyOn(nextHeaders, 'cookies').mockResolvedValue(request.cookies);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 401 without a session cookie', async () => {
    const response = await getJob(request, {
      params: Promise.resolve({ jobId }),
    });

    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('no-store');

    expect(await response.json()).toMatchObject({
      error: { code: 'UNAUTHORIZED' },
      correlationId: expect.any(String),
    });

    expect(getApiOriginSecret).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses server credentials and returns only the job DTO', async () => {
    const sessionCookie = await encode({
      secret: sessionSecret,
      token: {
        accessToken,
        accessTokenExpiresAt: Date.now() + 60_000,
      },
    });

    request.cookies.set('__Secure-next-auth.session-token', sessionCookie);

    // Browser-supplied credentials must never override server credentials.
    request.headers.set('Authorization', 'Bearer untrusted-token');
    request.headers.set('x-origin-secret', 'untrusted-secret');

    vi.mocked(getApiOriginSecret).mockResolvedValue(originSecret);

    fetchMock.mockResolvedValue(Response.json(pendingJob));

    const response = await getJob(request, {
      params: Promise.resolve({ jobId }),
    });

    const [, options] = fetchMock.mock.calls[0];
    const headers = new Headers(options?.headers);

    expect(headers.get('Authorization')).toBe(`Bearer ${accessToken}`);
    expect(headers.get('x-origin-secret')).toBe(originSecret);
    expect(headers.has('Cookie')).toBe(false);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.has('Authorization')).toBe(false);
    expect(response.headers.has('x-origin-secret')).toBe(false);
    expect(await response.json()).toEqual(pendingJob);
  });
});
