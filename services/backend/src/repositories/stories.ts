import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
import {
  publicChapterSchema,
  publicStorySchema,
  type PublicChapter,
  type PublicStory,
} from '@storyverse/contracts/api';
import { tableKeys } from '../dynamodb/keyBuilders.js';

const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));

/*
Reads a single item from StoriesTable.

Example keys:
  { pk: 'STORY#S1', sk: 'META' }
  { pk: 'STORY#S1', sk: 'CHAPTER#A' }

Missing and unpublished items are treated equally.
*/
async function getPublishedItem(key: { pk: string; sk: string }) {
  const tableName = process.env.STORIES_TABLE_NAME?.trim();

  if (!tableName) {
    throw new Error('Missing STORIES_TABLE_NAME.');
  }

  const command = new GetCommand({
    TableName: tableName,
    Key: key,
  });

  const { Item } = await documentClient.send(command);

  if (Item?.status !== 'PUBLISHED') {
    return null;
  }

  return Item;
}

/*
Stories and chapters share the same five public fields.
We copy them into a new object to avoid repeating the same
mapping in getPublishedStory() and getPublishedChapter().

Each function then adds its own specific fields:
  - Story: rootChapterId
  - Chapter: chapterId, parentChapterId, content, depth

Internal DynamoDB fields such as pk, sk and status are skipped.
*/
function getSharedPublicFields(item: Record<string, unknown>) {
  return {
    storyId: item.storyId,
    authorId: item.authorId,
    title: item.title,
    imageUrl: item.imageUrl,
    publishedAt: item.publishedAt,
  };
}

export async function getPublishedStory(
  storyId: string,
): Promise<PublicStory | null> {
  const item = await getPublishedItem(tableKeys.story(storyId));

  if (!item) {
    return null;
  }

  return publicStorySchema.parse({
    ...getSharedPublicFields(item),
    rootChapterId: item.rootChapterId,
  });
}

export async function getPublishedChapter(
  storyId: string,
  chapterId: string,
): Promise<PublicChapter | null> {
  const item = await getPublishedItem(tableKeys.chapter(storyId, chapterId));

  if (!item) {
    return null;
  }

  return publicChapterSchema.parse({
    ...getSharedPublicFields(item),
    chapterId: item.chapterId,
    parentChapterId: item.parentChapterId,
    content: item.content,
    depth: item.depth,
  });
}
