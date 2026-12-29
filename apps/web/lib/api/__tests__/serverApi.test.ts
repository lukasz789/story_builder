import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getApiOriginSecret } from '@storyverse/shared-utils/apiOriginSecret';
import { pendingJob } from '@/__tests__/fixtures/job';
import {
  AuthenticationRequiredError,
  requireAccessToken,
} from '../../auth/session';
import {
  createChapter,
  createStory,
  getChapter,
  getChildren,
  getFeed,
  getJob,
  getStory,
} from '../serverApi';

vi.mock('server-only', () => ({}));

vi.mock('../../auth/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../auth/session')>()),
  requireAccessToken: vi.fn(),
}));

vi.mock('@storyverse/shared-utils/apiOriginSecret', () => ({
  getApiOriginSecret: vi.fn(),
}));

const fetchMock = vi.fn<typeof fetch>();

const apiUrl = 'https://abc123def4.execute-api.eu-central-1.amazonaws.com';
const { storyId, chapterId, jobId } = pendingJob;
const idempotencyKey = '550e8400-e29b-41d4-a716-446655440004';
const prompt = 'A mysterious island in the Pacific Ocean';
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

describe('public API requests', () => {
  const publishedFields = {
    storyId,
    authorId: '550e8400-e29b-41d4-a716-446655440006',
    title: 'The Lost Compass',
    imageUrl: 'https://example.com/compass.webp',
    publishedAt: '2026-12-13T10:30:00.000Z',
  };

  it.each([
    {
      path: `/stories/${storyId}`,
      request: () => getStory(storyId),
      data: {
        ...publishedFields,
        rootChapterId: chapterId,
      },
    },
    {
      path: `/stories/${storyId}/chapters/${chapterId}`,
      request: () => getChapter(storyId, chapterId),
      data: {
        ...publishedFields,
        chapterId,
        parentChapterId: null,
        content: 'The compass pointed towards the mysterious island.',
        depth: 0,
      },
    },
  ])(
    'fetches $path and returns validated data',
    async ({ path, request, data }) => {
      fetchMock.mockResolvedValue(Response.json(data));

      const result = await request();

      const [url] = fetchMock.mock.calls[0];

      expect(url.toString()).toBe(`${apiUrl}${path}`);
      expect(result).toEqual({ ok: true, status: 200, data });
    },
  );

  it('fetches the feed without authentication or private headers', async () => {
    const data = { items: [], nextCursor: null };

    fetchMock.mockResolvedValue(Response.json(data));

    const result = await getFeed();

    expect(result).toEqual({ ok: true, status: 200, data });

    const [url, options] = fetchMock.mock.calls[0];
    const headers = new Headers(options?.headers);

    expect(url.toString()).toBe(`${apiUrl}/feed`);
    expect(options).toMatchObject({
      method: 'GET',
      cache: 'no-store',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });

    expect(headers.has('Authorization')).toBe(false);
    expect(headers.has('x-origin-secret')).toBe(false);

    expect(requireAccessToken).not.toHaveBeenCalled();
    expect(getApiOriginSecret).not.toHaveBeenCalled();
  });

  it('passes the cursor as a single encoded query parameter', async () => {
    const cursor = 'abc&extra=value';

    fetchMock.mockResolvedValue(Response.json({ items: [], nextCursor: null }));

    await getChildren(storyId, chapterId, cursor);

    const [url] = fetchMock.mock.calls[0];

    const requestUrl = new URL(url.toString());

    expect(requestUrl.origin).toBe(apiUrl);
    expect(requestUrl.pathname).toBe(
      `/stories/${storyId}/chapters/${chapterId}/children`,
    );
    expect([...requestUrl.searchParams]).toEqual([['cursor', cursor]]);
  });

  it.each([
    ['invalid story ID', () => getStory('invalid')],
    ['invalid chapter ID', () => getChapter(storyId, '../feed')],
    ['empty cursor', () => getFeed('')],
    ['oversized cursor', () => getFeed('a'.repeat(513))],
  ] as const)('rejects %s before sending a request', async (_, request) => {
    const result = await request();

    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('API configuration', () => {
  it.each([
    '',
    'http://abc123def4.execute-api.eu-central-1.amazonaws.com',
    'https://example.com',
    'https://abc123def4.execute-api.eu-central-1.amazonaws.com.example.com',
  ])('rejects an invalid API_URL "%s"', async (url) => {
    vi.stubEnv('API_URL', url);

    const result = await getFeed();

    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('private API requests', () => {
  beforeEach(() => {
    vi.mocked(requireAccessToken).mockResolvedValue(accessToken);
    vi.mocked(getApiOriginSecret).mockResolvedValue(originSecret);
  });

  it('fetches a private job with server-side credentials', async () => {
    fetchMock.mockResolvedValue(Response.json(pendingJob));

    const result = await getJob(jobId);

    expect(result).toEqual({ ok: true, status: 200, data: pendingJob });

    const [url, options] = fetchMock.mock.calls[0];
    const headers = new Headers(options?.headers);

    expect(url.toString()).toBe(`${apiUrl}/jobs/${jobId}`);
    expect(options).toMatchObject({
      method: 'GET',
      cache: 'no-store',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });

    expect(headers.get('Authorization')).toBe(`Bearer ${accessToken}`);
    expect(headers.get('x-origin-secret')).toBe(originSecret);
    expect(headers.has('Idempotency-Key')).toBe(false);
  });

  it('returns 401 without reading secrets when the session is missing', async () => {
    vi.mocked(requireAccessToken).mockRejectedValue(
      new AuthenticationRequiredError(),
    );

    const result = await getJob(jobId);

    expect(result).toMatchObject({ ok: false, status: 401 });
    expect(getApiOriginSecret).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 503 when session configuration is invalid', async () => {
    vi.mocked(requireAccessToken).mockRejectedValue(
      new Error('Missing NEXTAUTH_SECRET.'),
    );

    const result = await getJob(jobId);

    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 503 when the origin secret is unavailable', async () => {
    vi.mocked(getApiOriginSecret).mockRejectedValue(
      new Error('Secrets Manager unavailable'),
    );

    const result = await getJob(jobId);

    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates a story with a normalized prompt and idempotency key', async () => {
    const data = { jobId, storyId, chapterId };

    fetchMock.mockResolvedValue(Response.json(data, { status: 202 }));

    const result = await createStory(
      { prompt: `  ${prompt}  ` },
      idempotencyKey,
    );

    expect(result).toEqual({ ok: true, status: 202, data });

    const [url, options] = fetchMock.mock.calls[0];
    const headers = new Headers(options?.headers);

    expect(url.toString()).toBe(`${apiUrl}/stories`);
    expect(options?.method).toBe('POST');
    expect(JSON.parse(String(options?.body))).toEqual({ prompt });

    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Idempotency-Key')).toBe(idempotencyKey);
    expect(headers.get('Authorization')).toBe(`Bearer ${accessToken}`);
    expect(headers.get('x-origin-secret')).toBe(originSecret);
  });

  it('creates a chapter under the selected story and parent chapter', async () => {
    const body = { prompt, parentChapterId: chapterId };
    const data = {
      jobId,
      storyId,
      chapterId: '550e8400-e29b-41d4-a716-446655440005',
    };

    fetchMock.mockResolvedValue(Response.json(data, { status: 202 }));

    const result = await createChapter(storyId, body, idempotencyKey);

    expect(result).toEqual({ ok: true, status: 202, data });

    const [url, options] = fetchMock.mock.calls[0];

    expect(url.toString()).toBe(`${apiUrl}/stories/${storyId}/chapters`);
    expect(options?.method).toBe('POST');
    expect(JSON.parse(String(options?.body))).toEqual(body);
  });

  it.each([
    ['invalid prompt', () => createStory({ prompt: '' }, idempotencyKey)],
    ['invalid idempotency key', () => createStory({ prompt }, 'invalid')],
    [
      'invalid parent chapter ID',
      () =>
        createChapter(
          storyId,
          { prompt, parentChapterId: 'invalid' },
          idempotencyKey,
        ),
    ],
  ] as const)(
    'rejects %s before sending a POST request',
    async (_, request) => {
      const result = await request();

      expect(result).toMatchObject({ ok: false, status: 400 });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['network failure', new TypeError('Failed to fetch')],
    ['timeout', new DOMException('Request timed out', 'TimeoutError')],
  ] as const)('returns 503 without retrying POST on %s', async (_, error) => {
    fetchMock.mockRejectedValue(error);

    const result = await createStory({ prompt }, idempotencyKey);

    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
