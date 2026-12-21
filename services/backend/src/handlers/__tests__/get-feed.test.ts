import { errorResponseSchema } from '@storyverse/contracts/api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDemoStoryItems } from '../../../../../scripts/buildDemoStoryItems.js';
import { getFeed, InvalidCursorError } from '../../repositories/storyLists.js';
import { handler } from '../get-feed.js';

vi.mock(import('../../repositories/storyLists.js'), async (importOriginal) => ({
  ...(await importOriginal()),
  getFeed: vi.fn(),
}));

const getFeedMock = vi.mocked(getFeed);

const [demoStory] = buildDemoStoryItems();

const publicStory = {
  storyId: demoStory.storyId,
  authorId: demoStory.authorId,
  rootChapterId: demoStory.rootChapterId,
  title: demoStory.title,
  imageUrl: demoStory.imageUrl,
  publishedAt: demoStory.publishedAt,
};

function parseError(body: string) {
  return errorResponseSchema.parse(JSON.parse(body)).error;
}

describe('GET /feed', () => {
  afterEach(() => {
    getFeedMock.mockReset();
  });

  it('returns 200 with stories when no cursor is provided', async () => {
    const feedPage = {
      items: [publicStory],
      nextCursor: 'second-page-cursor',
    };

    getFeedMock.mockResolvedValueOnce(feedPage);

    const response = await handler({});

    expect(getFeedMock).toHaveBeenCalledWith(undefined);
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('application/json');
    expect(JSON.parse(response.body)).toEqual(feedPage);
  });

  it('preserves nextCursor when the returned page is empty', async () => {
    const feedPage = {
      items: [],
      nextCursor: 'third-page-cursor',
    };

    getFeedMock.mockResolvedValueOnce(feedPage);

    const response = await handler({
      queryStringParameters: {
        cursor: 'second-page-cursor',
      },
    });

    expect(getFeedMock).toHaveBeenCalledWith('second-page-cursor');
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(feedPage);
  });

  it('returns 400 for an invalid cursor', async () => {
    getFeedMock.mockRejectedValueOnce(
      new InvalidCursorError('Invalid cursor.'),
    );

    const response = await handler({
      queryStringParameters: {
        cursor: 'invalid-cursor',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(parseError(response.body).code).toBe('VALIDATION_ERROR');
  });

  it('returns 503 without exposing internal errors', async () => {
    const error = new Error('DynamoDB did not process all requested keys.');

    getFeedMock.mockRejectedValueOnce(error);

    const response = await handler({});

    expect(response.statusCode).toBe(503);
    expect(parseError(response.body).code).toBe('SERVICE_UNAVAILABLE');
    expect(response.body).not.toContain(error.message);
  });
});
