import { errorResponseSchema } from '@storyverse/contracts/api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDemoStoryItems } from '../../../../../scripts/buildDemoStoryItems.js';
import {
  getAuthorStories,
  InvalidCursorError,
} from '../../repositories/storyLists.js';
import { handler } from '../get-author-stories.js';

vi.mock(import('../../repositories/storyLists.js'), async (importOriginal) => ({
  ...(await importOriginal()),
  getAuthorStories: vi.fn(),
}));

const getAuthorStoriesMock = vi.mocked(getAuthorStories);

const [demoStory] = buildDemoStoryItems();

const userId = demoStory.authorId;

const publicStory = {
  storyId: demoStory.storyId,
  authorId: demoStory.authorId,
  rootChapterId: demoStory.rootChapterId,
  title: demoStory.title,
  imageUrl: demoStory.imageUrl,
  publishedAt: demoStory.publishedAt,
};

describe('GET /users/{userId}/stories', () => {
  afterEach(() => {
    getAuthorStoriesMock.mockReset();
  });

  it('returns 200 with the requested page of author stories', async () => {
    const authorStoriesPage = {
      items: [publicStory],
      nextCursor: null,
    };

    getAuthorStoriesMock.mockResolvedValueOnce(authorStoriesPage);

    const response = await handler({
      pathParameters: { userId },
      queryStringParameters: {
        cursor: 'second-page-cursor',
      },
    });

    expect(getAuthorStoriesMock).toHaveBeenCalledWith(
      userId,
      'second-page-cursor',
    );

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(authorStoriesPage);
  });

  it('forwards the user ID without a cursor', async () => {
    getAuthorStoriesMock.mockResolvedValueOnce({
      items: [],
      nextCursor: null,
    });

    await handler({
      pathParameters: { userId },
    });

    expect(getAuthorStoriesMock).toHaveBeenCalledWith(userId, undefined);
  });

  it.each([
    {
      name: 'a missing user ID',
      pathParameters: undefined,
    },
    {
      name: 'an invalid user ID',
      pathParameters: { userId: 'invalid-uuid' },
    },
  ])('returns 400 for $name', async ({ pathParameters }) => {
    const response = await handler({ pathParameters });

    const { error } = errorResponseSchema.parse(JSON.parse(response.body));

    expect(response.statusCode).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(getAuthorStoriesMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: 'returns 400 for an invalid cursor',
      cursor: 'invalid-cursor',
      repositoryError: new InvalidCursorError('Invalid cursor.'),
      statusCode: 400,
      errorCode: 'VALIDATION_ERROR',
    },
    {
      name: 'returns 503 without exposing internal errors',
      cursor: 'second-page-cursor',
      repositoryError: new Error('DynamoDB connection failed.'),
      statusCode: 503,
      errorCode: 'SERVICE_UNAVAILABLE',
    },
  ])(
    '$name',
    async ({ cursor, repositoryError, statusCode, errorCode }) => {
      getAuthorStoriesMock.mockRejectedValueOnce(repositoryError);

      const response = await handler({
        pathParameters: { userId },
        queryStringParameters: { cursor },
      });

      const { error } = errorResponseSchema.parse(JSON.parse(response.body));

      expect(response.statusCode).toBe(statusCode);
      expect(error.code).toBe(errorCode);
      expect(response.body).not.toContain(repositoryError.message);
    },
  );
});
