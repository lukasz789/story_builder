import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import {
  publicChapterListSchema,
  publicStoryListSchema,
  uuidSchema,
  type PublicChapterList,
  type PublicStoryList,
} from '@storyverse/contracts/api';
import { getStoriesTableName } from '../config/environment.js';
import { readItemsInQueryOrder } from '../dynamodb/batchGet.js';
import { documentClient } from '../dynamodb/client.js';
import { cursors } from '../dynamodb/cursor.js';
import type { createCursor } from '../dynamodb/cursorCodec.js';
import { gsiPartitionKeys, tableKeys } from '../dynamodb/keyBuilders.js';
import {
  mapPublishedChapter,
  mapPublishedStory,
} from '../mappers/storyMappers.js';

const partitionKeyNames = {
  FeedIndex: 'feedPk',
  AuthorIndex: 'authorPk',
  ParentIndex: 'parentPk',
} as const;

export class InvalidCursorError extends Error {}

function decodeCursor(
  cursor: ReturnType<typeof createCursor>,
  encodedCursor?: string,
) {
  try {
    return cursor.decode(encodedCursor);
  } catch {
    throw new InvalidCursorError('Invalid cursor.');
  }
}

/*
The first query omits ExclusiveStartKey.
For subsequent pages, the decoded cursor restores
the previous LastEvaluatedKey as ExclusiveStartKey.

  [S5, S4] → resume after S4 → [S3, S2]

All three indexes use KEYS_ONLY, so full records
must be fetched separately from StoriesTable.
*/
async function queryIndex(
  indexName: keyof typeof partitionKeyNames,
  partitionKeyValue: string,
  exclusiveStartKey?: Record<string, string>,
) {
  const command = new QueryCommand({
    TableName: getStoriesTableName(),
    IndexName: indexName,
    KeyConditionExpression: '#pk = :pk',
    ExpressionAttributeNames: {
      '#pk': partitionKeyNames[indexName],
    },
    ExpressionAttributeValues: {
      ':pk': partitionKeyValue,
    },
    // Sort by publication date in descending order (newest first)
    ScanIndexForward: false,
    Limit: 20,
    ExclusiveStartKey: exclusiveStartKey,
  });

  return documentClient.send(command);
}

/*
Extracts and validates the UUID from a table key.
  STORY#S1  → S1
  CHAPTER#B → B
*/
function getKeyId(value: unknown) {
  if (typeof value !== 'string') {
    throw new Error('Invalid DynamoDB key.');
  }

  const [, id] = value.split('#');

  return uuidSchema.parse(id);
}

function getIndexedStoryId(key: Record<string, unknown>) {
  const storyId = getKeyId(key.pk);
  const expectedKey = tableKeys.story(storyId);

  // A story and its chapters share the same partition key.
  // Make sure the index points to the story META item.
  if (key.pk !== expectedKey.pk || key.sk !== expectedKey.sk) {
    throw new Error('Invalid story index key.');
  }

  return storyId;
}

async function readIndexedStories(
  storyIndexEntries: Record<string, unknown>[],
) {
  const storyIds = storyIndexEntries.map(getIndexedStoryId);
  const storyRecords = await readItemsInQueryOrder(storyIndexEntries);

  const stories = storyRecords.map((storyRecord, index) => {
    const story = mapPublishedStory(storyRecord);

    // Check for inconsistent data in DynamoDB.
    // Example of an invalid item: { pk: 'STORY#S1', storyId: 'S2' }
    if (story && story.storyId !== storyIds[index]) {
      throw new Error('Story ID does not match the index key.');
    }

    return story;
  });

  return stories.filter((story) => story !== null);
}

/*
Always build the next cursor from LastEvaluatedKey,
even when all items have been filtered out.
*/
export async function getFeed(
  encodedCursor?: string,
): Promise<PublicStoryList> {
  const cursor = cursors.feed();
  const startKey = decodeCursor(cursor, encodedCursor);

  const feedIndexResult = await queryIndex(
    'FeedIndex',
    gsiPartitionKeys.feed,
    startKey,
  );

  const nextCursor = cursor.encode(feedIndexResult.LastEvaluatedKey);
  const feedStories = await readIndexedStories(feedIndexResult.Items ?? []);

  return publicStoryListSchema.parse({
    items: feedStories,
    nextCursor,
  });
}

export async function getAuthorStories(
  authorId: string,
  encodedCursor?: string,
): Promise<PublicStoryList> {
  const cursor = cursors.author(authorId);
  const startKey = decodeCursor(cursor, encodedCursor);

  const authorIndexResult = await queryIndex(
    'AuthorIndex',
    gsiPartitionKeys.author(authorId),
    startKey,
  );

  const nextCursor = cursor.encode(authorIndexResult.LastEvaluatedKey);

  const publishedStories = await readIndexedStories(
    authorIndexResult.Items ?? [],
  );

  // Verify the author against the actual story record
  // because the GSI may contain an outdated entry.
  const authorStories = publishedStories.filter(
    (story) => story.authorId === authorId,
  );

  return publicStoryListSchema.parse({
    items: authorStories,
    nextCursor,
  });
}

async function readIndexedChildren(
  parentIndexEntries: Record<string, unknown>[],
  storyId: string,
  parentChapterId: string,
) {
  const storyPk = tableKeys.story(storyId).pk;

  // Only fetch records belonging to the requested story.
  const chapterKeys = parentIndexEntries.filter(
    (entry) => entry.pk === storyPk,
  );

  const chapterIds = chapterKeys.map(({ sk }) => {
    const chapterId = getKeyId(sk);

    if (sk !== tableKeys.chapter(storyId, chapterId).sk) {
      throw new Error('Invalid chapter index key.');
    }

    return chapterId;
  });

  const chapterRecords = await readItemsInQueryOrder(chapterKeys);

  const chapters = chapterRecords.map((chapterRecord, index) => {
    const chapter = mapPublishedChapter(chapterRecord);

    // Check for inconsistent data in DynamoDB.
    // Example of an invalid item: { sk: 'CHAPTER#B', chapterId: 'C' }
    if (chapter && chapter.chapterId !== chapterIds[index]) {
      throw new Error('Chapter ID does not match the index key.');
    }

    return chapter;
  });

  // Verify the actual relationship even if the GSI entry is outdated.
  return chapters.filter(
    (chapter) =>
      chapter !== null &&
      chapter.storyId === storyId &&
      chapter.parentChapterId === parentChapterId,
  );
}

export async function getChildren(
  storyId: string,
  parentChapterId: string,
  encodedCursor?: string,
): Promise<PublicChapterList> {
  const cursor = cursors.children(storyId, parentChapterId);
  const startKey = decodeCursor(cursor, encodedCursor);

  const parentIndexResult = await queryIndex(
    'ParentIndex',
    gsiPartitionKeys.parent(storyId, parentChapterId),
    startKey,
  );

  const nextCursor = cursor.encode(parentIndexResult.LastEvaluatedKey);

  const childChapters = await readIndexedChildren(
    parentIndexResult.Items ?? [],
    storyId,
    parentChapterId,
  );

  return publicChapterListSchema.parse({
    items: childChapters,
    nextCursor,
  });
}
