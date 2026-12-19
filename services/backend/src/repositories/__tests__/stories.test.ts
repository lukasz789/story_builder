import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { buildDemoStoryItems } from '../../../../../scripts/buildDemoStoryItems.js';
import { getPublishedChapter, getPublishedStory } from '../stories.js';

type SendGetCommand = (
  command: GetCommand,
) => Promise<{ Item?: Record<string, unknown> }>;

const mocks = vi.hoisted(() => ({
  send: vi.fn<SendGetCommand>(),
}));

vi.mock('@aws-sdk/client-dynamodb', () => ({
  DynamoDBClient: class {},
}));

vi.mock('@aws-sdk/lib-dynamodb', async (importOriginal) => {
  const sdk = await importOriginal<typeof import('@aws-sdk/lib-dynamodb')>();

  return {
    ...sdk,
    DynamoDBDocumentClient: {
      from: () => ({ send: mocks.send }),
    },
  };
});

const tableName = 'DemoStoriesTable';
const [story, root, ...children] = buildDemoStoryItems();

function expectGetCommandInput(item: { pk: string; sk: string }) {
  /*
  Example of mocks.send.mock.calls (simplified UUID):

    [
      [
        GetCommand {
          input: {
            TableName: 'DemoStoriesTable',
            Key: {
              pk: 'STORY#S1',
              sk: 'META',
            },
          },
        },
      ],
    ]
  */
  const [command] = mocks.send.mock.calls[0];

  expect(command).toBeInstanceOf(GetCommand);
  expect(command.input).toEqual({
    TableName: tableName,
    Key: {
      pk: item.pk,
      sk: item.sk,
    },
  });
}

describe('stories repository', () => {
  beforeEach(() => {
    vi.stubEnv('STORIES_TABLE_NAME', tableName);
  });

  afterEach(() => {
    mocks.send.mockReset();
    vi.unstubAllEnvs();
  });

  it('returns only public story fields', async () => {
    mocks.send.mockResolvedValueOnce({
      Item: {
        ...story,
        dataSource: 'DEMO_STORY',
        prompt: 'Private story prompt',
      },
    });

    const result = await getPublishedStory(story.storyId);

    expectGetCommandInput(story);

    expect(result).toStrictEqual({
      storyId: story.storyId,
      authorId: story.authorId,
      rootChapterId: story.rootChapterId,
      title: story.title,
      imageUrl: story.imageUrl,
      publishedAt: story.publishedAt,
    });
  });

  it.each([root, ...children])(
    'returns only public chapter fields for "$title"',
    async (chapter) => {
      mocks.send.mockResolvedValueOnce({
        Item: {
          ...chapter,
          dataSource: 'DEMO_STORY',
          prompt: 'Private chapter prompt',
        },
      });

      const result = await getPublishedChapter(
        chapter.storyId,
        chapter.chapterId,
      );

      expectGetCommandInput(chapter);

      expect(result).toStrictEqual({
        storyId: chapter.storyId,
        chapterId: chapter.chapterId,
        parentChapterId: chapter.parentChapterId,
        authorId: chapter.authorId,
        title: chapter.title,
        content: chapter.content,
        imageUrl: chapter.imageUrl,
        publishedAt: chapter.publishedAt,
        depth: chapter.depth,
      });
    },
  );

  it('returns null when the item does not exist', async () => {
    mocks.send.mockResolvedValueOnce({});

    const result = await getPublishedStory(story.storyId);

    expect(result).toBeNull();
  });

  it('hides unpublished stories', async () => {
    mocks.send.mockResolvedValueOnce({
      Item: { ...story, status: 'DRAFT' },
    });

    const result = await getPublishedStory(story.storyId);

    expect(result).toBeNull();
  });

  it.each(['DRAFT', undefined])(
    'hides chapters with status %s',
    async (status) => {
      mocks.send.mockResolvedValueOnce({
        Item: { ...root, status },
      });

      const result = await getPublishedChapter(root.storyId, root.chapterId);

      expect(result).toBeNull();
    },
  );

  it('rejects invalid published data', async () => {
    mocks.send.mockResolvedValueOnce({
      Item: { ...story, title: '' },
    });

    await expect(getPublishedStory(story.storyId)).rejects.toThrow(ZodError);
  });

  it('propagates DynamoDB errors', async () => {
    const error = new Error('DynamoDB unavailable');

    mocks.send.mockRejectedValueOnce(error);

    await expect(getPublishedStory(story.storyId)).rejects.toBe(error);
  });

  it('prevents reads when the table name is missing', async () => {
    vi.stubEnv('STORIES_TABLE_NAME', undefined);

    await expect(getPublishedStory(story.storyId)).rejects.toThrow(
      'Missing STORIES_TABLE_NAME.',
    );

    expect(mocks.send).not.toHaveBeenCalled();
  });
});
