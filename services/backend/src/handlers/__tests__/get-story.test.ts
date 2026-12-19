import { errorResponseSchema } from '@storyverse/contracts/api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDemoStoryItems } from '../../../../../scripts/buildDemoStoryItems.js';
import { getPublishedStory } from '../../repositories/stories.js';
import { handler } from '../get-story.js';

vi.mock('../../repositories/stories.js', () => ({
  getPublishedStory: vi.fn(),
}));

const getPublishedStoryMock = vi.mocked(getPublishedStory);

const [item] = buildDemoStoryItems();

const story = {
  storyId: item.storyId,
  authorId: item.authorId,
  rootChapterId: item.rootChapterId,
  title: item.title,
  imageUrl: item.imageUrl,
  publishedAt: item.publishedAt,
};

const event = {
  pathParameters: {
    storyId: story.storyId,
  },
};

function parseError(body: string) {
  return errorResponseSchema.parse(JSON.parse(body)).error;
}

describe('GET /stories/{storyId}', () => {
  afterEach(() => {
    getPublishedStoryMock.mockReset();
  });

  it('returns a published story', async () => {
    getPublishedStoryMock.mockResolvedValueOnce(story);

    const response = await handler(event);

    expect(getPublishedStoryMock).toHaveBeenCalledWith(story.storyId);
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('application/json');
    expect(JSON.parse(response.body)).toEqual(story);
  });

  it.each([
    { name: 'missing', event: {} },
    {
      name: 'invalid',
      event: { pathParameters: { storyId: 'invalid-uuid' } },
    },
  ])('returns 400 for a $name story ID', async ({ event }) => {
    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    expect(parseError(response.body).code).toBe('VALIDATION_ERROR');
    expect(getPublishedStoryMock).not.toHaveBeenCalled();
  });

  it('returns 404 when the story is unavailable', async () => {
    getPublishedStoryMock.mockResolvedValueOnce(null);

    const response = await handler(event);

    expect(response.statusCode).toBe(404);
    expect(parseError(response.body).code).toBe('NOT_FOUND');
  });

  it('returns 503 without exposing internal errors', async () => {
    const error = new Error('DynamoDB connection failed');

    getPublishedStoryMock.mockRejectedValueOnce(error);

    const response = await handler(event);

    expect(response.statusCode).toBe(503);
    expect(parseError(response.body).code).toBe('SERVICE_UNAVAILABLE');
    expect(response.body).not.toContain(error.message);
  });
});
