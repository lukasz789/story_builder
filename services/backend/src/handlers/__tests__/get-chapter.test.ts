import { errorResponseSchema } from '@storyverse/contracts/api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDemoStoryItems } from '../../../../../scripts/buildDemoStoryItems.js';
import { getPublishedChapter } from '../../repositories/stories.js';
import { handler } from '../get-chapter.js';

vi.mock('../../repositories/stories.js', () => ({
  getPublishedChapter: vi.fn(),
}));

const getPublishedChapterMock = vi.mocked(getPublishedChapter);

// [story, root, firstChild, secondChild]
const [, , firstChild] = buildDemoStoryItems();

const { storyId, chapterId } = firstChild;

const chapter = {
  storyId,
  chapterId,
  parentChapterId: firstChild.parentChapterId,
  authorId: firstChild.authorId,
  title: firstChild.title,
  content: firstChild.content,
  imageUrl: firstChild.imageUrl,
  publishedAt: firstChild.publishedAt,
  depth: firstChild.depth,
};

const event = {
  pathParameters: {
    storyId,
    chapterId,
  },
};

function parseError(body: string) {
  return errorResponseSchema.parse(JSON.parse(body)).error;
}

describe('GET /stories/{storyId}/chapters/{chapterId}', () => {
  afterEach(() => {
    getPublishedChapterMock.mockReset();
  });

  it('returns a published chapter', async () => {
    getPublishedChapterMock.mockResolvedValueOnce(chapter);

    const response = await handler(event);

    expect(getPublishedChapterMock).toHaveBeenCalledWith(storyId, chapterId);
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('application/json');
    expect(JSON.parse(response.body)).toEqual(chapter);
  });

  it.each([
    {
      name: 'missing path parameters',
      pathParameters: undefined,
    },
    {
      name: 'a missing storyId',
      pathParameters: { chapterId },
    },
    {
      name: 'a missing chapterId',
      pathParameters: { storyId },
    },
    {
      name: 'an invalid storyId',
      pathParameters: { storyId: 'invalid-uuid', chapterId },
    },
    {
      name: 'an invalid chapterId',
      pathParameters: { storyId, chapterId: 'invalid-uuid' },
    },
  ])('returns 400 for $name', async ({ pathParameters }) => {
    const response = await handler({ pathParameters });

    expect(response.statusCode).toBe(400);
    expect(parseError(response.body).code).toBe('VALIDATION_ERROR');
    expect(getPublishedChapterMock).not.toHaveBeenCalled();
  });

  it('returns 404 when the chapter is unavailable', async () => {
    getPublishedChapterMock.mockResolvedValueOnce(null);

    const response = await handler(event);

    expect(response.statusCode).toBe(404);
    expect(parseError(response.body).code).toBe('NOT_FOUND');
  });

  it('returns 503 without exposing internal errors', async () => {
    const error = new Error('DynamoDB connection failed');

    getPublishedChapterMock.mockRejectedValueOnce(error);

    const response = await handler(event);

    expect(response.statusCode).toBe(503);
    expect(parseError(response.body).code).toBe('SERVICE_UNAVAILABLE');
    expect(response.body).not.toContain(error.message);
  });
});
