import { errorResponseSchema } from '@storyverse/contracts/api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDemoStoryItems } from '../../../../../scripts/buildDemoStoryItems.js';
import {
  getChildren,
  InvalidCursorError,
} from '../../repositories/storyLists.js';
import { handler } from '../get-children.js';

vi.mock(import('../../repositories/storyLists.js'), async (importOriginal) => ({
  ...(await importOriginal()),
  getChildren: vi.fn(),
}));

const getChildrenMock = vi.mocked(getChildren);

const [, rootChapter, firstChild] = buildDemoStoryItems();

const { storyId, chapterId } = rootChapter;

const publicChildChapter = {
  storyId: firstChild.storyId,
  chapterId: firstChild.chapterId,
  parentChapterId: firstChild.parentChapterId,
  authorId: firstChild.authorId,
  title: firstChild.title,
  content: firstChild.content,
  imageUrl: firstChild.imageUrl,
  publishedAt: firstChild.publishedAt,
  depth: firstChild.depth,
};

describe('GET /stories/{storyId}/chapters/{chapterId}/children', () => {
  afterEach(() => {
    getChildrenMock.mockReset();
  });

  it('returns 200 with the requested page of child chapters', async () => {
    const childrenPage = {
      items: [publicChildChapter],
      nextCursor: null,
    };

    getChildrenMock.mockResolvedValueOnce(childrenPage);

    const response = await handler({
      pathParameters: { storyId, chapterId },
      queryStringParameters: {
        cursor: 'second-page-cursor',
      },
    });

    expect(getChildrenMock).toHaveBeenCalledWith(
      storyId,
      chapterId,
      'second-page-cursor',
    );

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual(childrenPage);
  });

  it('forwards the story and chapter IDs without a cursor', async () => {
    getChildrenMock.mockResolvedValueOnce({
      items: [],
      nextCursor: null,
    });

    await handler({
      pathParameters: { storyId, chapterId },
    });

    expect(getChildrenMock).toHaveBeenCalledWith(storyId, chapterId, undefined);
  });

  it.each([
    {
      name: 'missing path parameters',
      pathParameters: undefined,
    },
    {
      name: 'a missing story ID',
      pathParameters: { chapterId },
    },
    {
      name: 'a missing chapter ID',
      pathParameters: { storyId },
    },
    {
      name: 'an invalid story ID',
      pathParameters: { storyId: 'invalid-uuid', chapterId },
    },
    {
      name: 'an invalid chapter ID',
      pathParameters: { storyId, chapterId: 'invalid-uuid' },
    },
  ])('returns 400 for $name', async ({ pathParameters }) => {
    const response = await handler({ pathParameters });

    const { error } = errorResponseSchema.parse(JSON.parse(response.body));

    expect(response.statusCode).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(getChildrenMock).not.toHaveBeenCalled();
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
  ])('$name', async ({ cursor, repositoryError, statusCode, errorCode }) => {
    getChildrenMock.mockRejectedValueOnce(repositoryError);

    const response = await handler({
      pathParameters: { storyId, chapterId },
      queryStringParameters: { cursor },
    });

    const { error } = errorResponseSchema.parse(JSON.parse(response.body));

    expect(response.statusCode).toBe(statusCode);
    expect(error.code).toBe(errorCode);
    expect(response.body).not.toContain(repositoryError.message);
  });
});
