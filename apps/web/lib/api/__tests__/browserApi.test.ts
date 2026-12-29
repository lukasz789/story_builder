import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrors } from '@storyverse/contracts/api';
import { pendingJob } from '@/__tests__/fixtures/job';
import {
  ApiError,
  fetchChildren,
  fetchFeed,
  fetchPrivateJob,
} from '../browserApi';

const fetchMock = vi.fn<typeof fetch>();

const { storyId, chapterId, jobId } = pendingJob;

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('browser API requests', () => {
  it('fetches the public feed without cookies', async () => {
    const data = { items: [], nextCursor: null };

    fetchMock.mockResolvedValue(Response.json(data));

    const result = await fetchFeed();

    expect(result).toEqual(data);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/read/feed',
      expect.objectContaining({
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
      }),
    );
  });

  it('fetches children with a single cursor parameter', async () => {
    const cursor = 'abc&extra=value';

    fetchMock.mockResolvedValue(Response.json({ items: [], nextCursor: null }));

    await fetchChildren(storyId, chapterId, cursor);

    const [path] = fetchMock.mock.calls[0];
    const url = new URL(path.toString(), 'https://storyverse.example');

    expect(url.pathname).toBe(
      `/api/read/stories/${storyId}/chapters/${chapterId}/children`,
    );
    expect([...url.searchParams]).toEqual([['cursor', cursor]]);
  });

  it('fetches a private job without providing authentication headers', async () => {
    fetchMock.mockResolvedValue(Response.json(pendingJob));

    const result = await fetchPrivateJob(jobId);

    expect(result).toEqual(pendingJob);

    const [path, options] = fetchMock.mock.calls[0];
    const headers = new Headers(options?.headers);

    expect(path).toBe(`/api/jobs/${jobId}`);
    expect(options).toMatchObject({
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    });

    expect(headers.has('Authorization')).toBe(false);
    expect(headers.has('x-origin-secret')).toBe(false);
  });

  it.each([
    ['invalid job ID', () => fetchPrivateJob('../feed')],
    ['invalid cursor', () => fetchFeed('')],
  ] as const)('rejects %s before sending a request', async (_, request) => {
    await expect(request()).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('preserves the error code and correlation ID from the BFF', async () => {
    const correlationId = '550e8400-e29b-41d4-a716-446655440004';

    fetchMock.mockResolvedValue(
      Response.json(
        {
          error: apiErrors[401],
          correlationId,
        },
        { status: 401 },
      ),
    );

    const request = fetchPrivateJob(jobId);

    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
      correlationId,
    });
  });

  it('converts network failures into a service unavailable error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(fetchFeed()).rejects.toMatchObject({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('preserves cancellation instead of reporting a service failure', async () => {
    const controller = new AbortController();
    controller.abort();

    fetchMock.mockRejectedValue(controller.signal.reason);

    await expect(fetchPrivateJob(jobId, controller.signal)).rejects.toBe(
      controller.signal.reason,
    );

    const [, options] = fetchMock.mock.calls[0];

    expect(options?.signal).toBe(controller.signal);
  });
});
