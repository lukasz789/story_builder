import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildDemoStoryItems } from '../../../../../scripts/buildDemoStoryItems.js';
import { cursors } from '../../dynamodb/cursor.js';
import { gsiKeys, tableKeys } from '../../dynamodb/keyBuilders.js';
import {
  getAuthorStories,
  getChildren,
  getFeed,
  InvalidCursorError,
} from '../storyLists.js';

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
}));

vi.mock('../../dynamodb/client.js', () => ({
  documentClient: { send: mocks.send },
}));

const tableName = 'DemoStoriesTable';

const [demoStory, rootChapter, firstChild, secondChild] = buildDemoStoryItems();

const feedIndexEntry = {
  pk: demoStory.pk,
  sk: demoStory.sk,
  feedPk: demoStory.feedPk,
  feedSk: demoStory.feedSk,
};

const authorIndexEntry = {
  pk: demoStory.pk,
  sk: demoStory.sk,
  authorPk: demoStory.authorPk,
  authorSk: demoStory.authorSk,
};

const parentIndexEntries = [secondChild, firstChild].map(
  ({ pk, sk, parentPk, parentSk }) => ({
    pk,
    sk,
    parentPk,
    parentSk,
  }),
);

const otherAuthorId = '20000000-0000-4000-8000-000000000002';
const otherStoryId = '10000000-0000-4000-8000-000000000002';

beforeEach(() => {
  vi.stubEnv('STORIES_TABLE_NAME', tableName);
  mocks.send.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Public story list queries', () => {
  it.each([
    {
      indexName: 'FeedIndex',
      partitionKeyName: 'feedPk',
      partitionKeyValue: demoStory.feedPk,
      readPage: () => getFeed(),
    },
    {
      indexName: 'AuthorIndex',
      partitionKeyName: 'authorPk',
      partitionKeyValue: demoStory.authorPk,
      readPage: () => getAuthorStories(demoStory.authorId),
    },
    {
      indexName: 'ParentIndex',
      partitionKeyName: 'parentPk',
      partitionKeyValue: firstChild.parentPk,
      readPage: () => getChildren(demoStory.storyId, rootChapter.chapterId),
    },
  ])(
    'queries $indexName for the first page in descending order',
    async ({ indexName, partitionKeyName, partitionKeyValue, readPage }) => {
      mocks.send.mockResolvedValueOnce({ Items: [] });

      const page = await readPage();
      const [queryCommand] = mocks.send.mock.calls[0];

      expect(queryCommand).toBeInstanceOf(QueryCommand);

      const { input } = queryCommand;

      expect(input).toMatchObject({
        TableName: tableName,
        IndexName: indexName,
        ScanIndexForward: false,
        Limit: 20,
      });

      expect(input.ExclusiveStartKey).toBeUndefined();

      /*
      Resolve the partition key and value independently
      of the aliases used in the query expression.
      */
      const [keyToken, valueToken] =
        input.KeyConditionExpression.trim().split(/\s*=\s*/);

      const keyName = input.ExpressionAttributeNames?.[keyToken] ?? keyToken;

      expect(keyName).toBe(partitionKeyName);
      expect(input.ExpressionAttributeValues[valueToken]).toBe(
        partitionKeyValue,
      );

      expect(page).toEqual({
        items: [],
        nextCursor: null,
      });

      expect(mocks.send).toHaveBeenCalledTimes(1);
    },
  );
});

describe('getFeed', () => {
  it('returns only public fields of a published story', async () => {
    /*
    Query returns the index entry.
    BatchGetItem returns the full story record.
    */
    mocks.send
      .mockResolvedValueOnce({
        Items: [feedIndexEntry],
      })
      .mockResolvedValueOnce({
        Responses: {
          [tableName]: [demoStory],
        },
      });

    const page = await getFeed();

    expect(page).toEqual({
      items: [
        {
          storyId: demoStory.storyId,
          authorId: demoStory.authorId,
          title: demoStory.title,
          rootChapterId: demoStory.rootChapterId,
          imageUrl: demoStory.imageUrl,
          publishedAt: demoStory.publishedAt,
        },
      ],
      nextCursor: null,
    });
  });

  it.each([
    {
      reason: 'unpublished',
      storyRecords: [{ ...demoStory, status: 'DRAFT' }],
    },
    {
      reason: 'missing',
      storyRecords: [],
    },
  ])(
    'preserves the next cursor when the indexed story is $reason',
    async ({ storyRecords }) => {
      /*
      The GSI still contains an outdated entry,
      but the story is no longer publicly available.
      */
      mocks.send
        .mockResolvedValueOnce({
          Items: [feedIndexEntry],
          LastEvaluatedKey: feedIndexEntry,
        })
        .mockResolvedValueOnce({
          Responses: {
            [tableName]: storyRecords,
          },
        });

      const page = await getFeed();

      expect(page.items).toEqual([]);
      expect(cursors.feed().decode(page.nextCursor ?? undefined)).toEqual(
        feedIndexEntry,
      );
    },
  );

  it('rejects a feed entry pointing to a chapter', async () => {
    mocks.send.mockResolvedValueOnce({
      Items: [{ ...feedIndexEntry, sk: rootChapter.sk }],
    });

    await expect(getFeed()).rejects.toThrow(/story index key/i);

    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it('rejects a story whose ID does not match its table key', async () => {
    const inconsistentStory = {
      ...demoStory,
      storyId: otherStoryId,
    };

    mocks.send
      .mockResolvedValueOnce({
        Items: [feedIndexEntry],
      })
      .mockResolvedValueOnce({
        Responses: {
          [tableName]: [inconsistentStory],
        },
      });

    await expect(getFeed()).rejects.toThrow(/story ID/i);
  });

  it('returns all 41 stories across three pages in query order', async () => {
    const storyRecords = Array.from({ length: 41 }, (_, index) => {
      const suffix = String(index + 1).padStart(12, '0');
      const storyId = `10000000-0000-4000-8000-${suffix}`;
      const rootChapterId = `30000000-0000-4000-8000-${suffix}`;

      const publishedAt = new Date(
        Date.parse(demoStory.publishedAt) - index * 1000,
      );

      return {
        ...demoStory,
        storyId,
        rootChapterId,
        title: `Story ${index + 1}`,
        publishedAt: publishedAt.toISOString(),
        ...tableKeys.story(storyId),
        ...gsiKeys.feed(storyId, publishedAt),
        ...gsiKeys.author(demoStory.authorId, storyId, publishedAt),
      };
    });

    const feedIndexEntries = storyRecords.map(({ pk, sk, feedPk, feedSk }) => ({
      pk,
      sk,
      feedPk,
      feedSk,
    }));

    /*
    Page 1: S01–S20 → LastEvaluatedKey = S20
    Page 2: S21–S40 → LastEvaluatedKey = S40
    Page 3: S41     → LastEvaluatedKey = undefined
    */
    for (const offset of [0, 20, 40]) {
      const end = offset + 20;
      const indexPage = feedIndexEntries.slice(offset, end);
      const storyPage = storyRecords.slice(offset, end);

      const lastEvaluatedKey =
        end < storyRecords.length ? indexPage.at(-1) : undefined;

      mocks.send
        .mockResolvedValueOnce({
          Items: indexPage,
          LastEvaluatedKey: lastEvaluatedKey,
        })
        .mockResolvedValueOnce({
          Responses: {
            [tableName]: storyPage.reverse(),
          },
        });
    }

    const firstPage = await getFeed();
    const secondPage = await getFeed(firstPage.nextCursor ?? undefined);
    const thirdPage = await getFeed(secondPage.nextCursor ?? undefined);

    const pages = [firstPage, secondPage, thirdPage];

    const returnedStoryIds = pages.flatMap((page) =>
      page.items.map((story) => story.storyId),
    );

    const expectedStoryIds = storyRecords.map((story) => story.storyId);

    const queryStartKeys = mocks.send.mock.calls
      .map(([command]) => command)
      .filter((command) => command instanceof QueryCommand)
      .map((command) => command.input.ExclusiveStartKey);

    expect(pages.map((page) => page.items.length)).toEqual([20, 20, 1]);
    expect(returnedStoryIds).toEqual(expectedStoryIds);
    expect(thirdPage.nextCursor).toBeNull();

    expect(queryStartKeys).toEqual([
      undefined,
      feedIndexEntries[19],
      feedIndexEntries[39],
    ]);
  });
});

describe('getAuthorStories', () => {
  it.each([
    {
      description: 'returns a story belonging to the requested author',
      storyRecord: demoStory,
      expectedStoryIds: [demoStory.storyId],
    },
    {
      description: 'excludes a story that changed authors',
      storyRecord: { ...demoStory, authorId: otherAuthorId },
      expectedStoryIds: [],
    },
  ])('$description', async ({ storyRecord, expectedStoryIds }) => {
    mocks.send
      .mockResolvedValueOnce({
        Items: [authorIndexEntry],
      })
      .mockResolvedValueOnce({
        Responses: {
          [tableName]: [storyRecord],
        },
      });

    const page = await getAuthorStories(demoStory.authorId);

    expect(page.items.map((story) => story.storyId)).toEqual(expectedStoryIds);
  });
});

describe('getChildren', () => {
  it('returns all published children in query order', async () => {
    /*
    ParentIndex:  [secondChild, firstChild]
    BatchGetItem: [firstChild, secondChild]
    */
    mocks.send
      .mockResolvedValueOnce({
        Items: parentIndexEntries,
      })
      .mockResolvedValueOnce({
        Responses: {
          [tableName]: [firstChild, secondChild],
        },
      });

    const page = await getChildren(demoStory.storyId, rootChapter.chapterId);

    expect(page.items.map((chapter) => chapter.chapterId)).toEqual([
      secondChild.chapterId,
      firstChild.chapterId,
    ]);
  });

  it.each([
    {
      reason: 'it belongs to another parent',
      changes: { parentChapterId: secondChild.chapterId },
    },
    {
      reason: 'it belongs to another story',
      changes: { storyId: otherStoryId },
    },
    {
      reason: 'it is unpublished',
      changes: { status: 'DRAFT' },
    },
  ])('excludes a chapter when $reason', async ({ changes }) => {
    const changedChapter = { ...firstChild, ...changes };

    /*
    ParentIndex still references both chapters.
    Only secondChild remains eligible for the response.
    */
    mocks.send
      .mockResolvedValueOnce({
        Items: parentIndexEntries,
      })
      .mockResolvedValueOnce({
        Responses: {
          [tableName]: [changedChapter, secondChild],
        },
      });

    const page = await getChildren(demoStory.storyId, rootChapter.chapterId);

    expect(page.items.map((chapter) => chapter.chapterId)).toEqual([
      secondChild.chapterId,
    ]);
  });

  it('skips index entries from another story before fetching records', async () => {
    const unrelatedIndexEntry = {
      ...parentIndexEntries[0],
      pk: `STORY#${otherStoryId}`,
    };

    mocks.send.mockResolvedValueOnce({
      Items: [unrelatedIndexEntry],
    });

    const page = await getChildren(demoStory.storyId, rootChapter.chapterId);

    expect(page.items).toEqual([]);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
});

describe('List cursors', () => {
  const feedCursor = cursors.feed().encode(feedIndexEntry) ?? undefined;

  const authorCursor =
    cursors.author(demoStory.authorId).encode(authorIndexEntry) ?? undefined;

  const childrenCursor =
    cursors
      .children(demoStory.storyId, rootChapter.chapterId)
      .encode(parentIndexEntries[0]) ?? undefined;

  it.each([
    {
      reason: 'a malformed cursor',
      readPage: () => getFeed('invalid-cursor'),
    },
    {
      reason: 'a feed cursor used for author stories',
      readPage: () => getAuthorStories(demoStory.authorId, feedCursor),
    },
    {
      reason: 'a cursor belonging to another author',
      readPage: () => getAuthorStories(otherAuthorId, authorCursor),
    },
    {
      reason: 'a cursor belonging to another parent',
      readPage: () =>
        getChildren(demoStory.storyId, secondChild.chapterId, childrenCursor),
    },
    {
      reason: 'a cursor belonging to another story',
      readPage: () =>
        getChildren(otherStoryId, rootChapter.chapterId, childrenCursor),
    },
  ])('rejects $reason before querying DynamoDB', async ({ readPage }) => {
    await expect(readPage()).rejects.toBeInstanceOf(InvalidCursorError);

    expect(mocks.send).not.toHaveBeenCalled();
  });

  it.each([
    {
      indexName: 'AuthorIndex',
      indexEntry: authorIndexEntry,
      tableRecord: demoStory,
      readPage: (cursor?: string) =>
        getAuthorStories(demoStory.authorId, cursor),
    },
    {
      indexName: 'ParentIndex',
      indexEntry: parentIndexEntries[0],
      tableRecord: secondChild,
      readPage: (cursor?: string) =>
        getChildren(demoStory.storyId, rootChapter.chapterId, cursor),
    },
  ])(
    'continues pagination using the cursor returned by $indexName',
    async ({ indexEntry, tableRecord, readPage }) => {
      /*
      First page returns a record and LastEvaluatedKey.
      The next query resumes after that key.
      */
      mocks.send
        .mockResolvedValueOnce({
          Items: [indexEntry],
          LastEvaluatedKey: indexEntry,
        })
        .mockResolvedValueOnce({
          Responses: {
            [tableName]: [tableRecord],
          },
        })
        .mockResolvedValueOnce({
          Items: [],
        });

      const firstPage = await readPage();

      expect(firstPage.nextCursor).not.toBeNull();

      const lastPage = await readPage(firstPage.nextCursor ?? undefined);
      const nextQuery = mocks.send.mock.lastCall?.[0];

      expect(nextQuery).toBeInstanceOf(QueryCommand);
      expect(nextQuery.input.ExclusiveStartKey).toEqual(indexEntry);
      expect(lastPage.nextCursor).toBeNull();
    },
  );

  it('does not treat an invalid LastEvaluatedKey as a client error', async () => {
    mocks.send.mockResolvedValueOnce({
      Items: [],
      LastEvaluatedKey: {
        pk: demoStory.pk,
        sk: demoStory.sk,
      },
    });

    const feedRequest = getFeed();

    await expect(feedRequest).rejects.toThrow(/LastEvaluatedKey/);
    await expect(feedRequest).rejects.not.toBeInstanceOf(InvalidCursorError);
  });
});
