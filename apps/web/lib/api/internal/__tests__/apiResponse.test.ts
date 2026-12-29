import { describe, expect, it } from 'vitest';
import {
  apiErrors,
  generationAcceptedResponseSchema,
  publicStoryListSchema,
} from '@storyverse/contracts/api';
import { parseApiResponse } from '../apiResponse';

const correlationId = '550e8400-e29b-41d4-a716-446655440000';

describe('parseApiResponse', () => {
  it('returns a validated public story list', async () => {
    const data = {
      items: [],
      nextCursor: 'next-page',
    };

    const response = Response.json(data);

    const result = await parseApiResponse(response, 200, publicStoryListSchema);

    expect(result).toEqual({ ok: true, status: 200, data });
  });

  it('returns a validated generation acceptance response', async () => {
    const data = {
      jobId: '550e8400-e29b-41d4-a716-446655440001',
      storyId: '550e8400-e29b-41d4-a716-446655440002',
      chapterId: '550e8400-e29b-41d4-a716-446655440003',
    };

    const response = Response.json(data, { status: 202 });

    const result = await parseApiResponse(
      response,
      202,
      generationAcceptedResponseSchema,
    );

    expect(result).toEqual({ ok: true, status: 202, data });
  });

  it.each([
    ['invalid JSON', new Response('invalid JSON')],
    ['invalid response body', Response.json({ items: [] })],
    ['unexpected HTTP status', new Response(null, { status: 502 })],
    [
      'unexpected success status',
      Response.json({ items: [], nextCursor: null }, { status: 202 }),
    ],
    [
      'API Gateway throttling',
      Response.json({ message: 'Too Many Requests' }, { status: 429 }),
    ],
    [
      'mismatched error code',
      Response.json({ error: apiErrors[400], correlationId }, { status: 404 }),
    ],
  ] as const)('returns 503 for %s', async (_, response) => {
    const result = await parseApiResponse(response, 200, publicStoryListSchema);

    expect(result).toEqual({
      ok: false,
      status: 503,
      error: {
        error: apiErrors[503],
        correlationId: expect.any(String),
      },
    });
  });

  it('preserves the backend status and correlationId but replaces its message', async () => {
    const response = Response.json(
      {
        error: {
          code: 'QUOTA_EXCEEDED',
          message: 'Internal backend details',
        },
        correlationId,
      },
      { status: 429 },
    );

    const result = await parseApiResponse(response, 200, publicStoryListSchema);

    expect(result).toEqual({
      ok: false,
      status: 429,
      error: {
        error: apiErrors[429],
        correlationId,
      },
    });
  });

  it.each([401, 403] as const)(
    'normalizes an API Gateway %i response',
    async (status) => {
      const response = Response.json({ message: 'Access denied' }, { status });

      const result = await parseApiResponse(
        response,
        200,
        publicStoryListSchema,
      );

      expect(result).toEqual({
        ok: false,
        status,
        error: {
          error: apiErrors[status],
          correlationId: expect.any(String),
        },
      });
    },
  );
});
