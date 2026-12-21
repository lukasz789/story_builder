import { GetCommand } from '@aws-sdk/lib-dynamodb';
import type { PublicChapter, PublicStory } from '@storyverse/contracts/api';
import { getStoriesTableName } from '../config/environment.js';
import { documentClient } from '../dynamodb/client.js';
import { tableKeys } from '../dynamodb/keyBuilders.js';
import {
  mapPublishedChapter,
  mapPublishedStory,
} from '../mappers/storyMappers.js';

/*
Reads a single item from StoriesTable.

Example keys:
  { pk: 'STORY#S1', sk: 'META' }
  { pk: 'STORY#S1', sk: 'CHAPTER#A' }
*/
async function getItem(key: { pk: string; sk: string }) {
  const command = new GetCommand({
    TableName: getStoriesTableName(),
    Key: key,
  });

  const { Item } = await documentClient.send(command);

  return Item;
}

export async function getPublishedStory(
  storyId: string,
): Promise<PublicStory | null> {
  const storyRecord = await getItem(tableKeys.story(storyId));

  return mapPublishedStory(storyRecord);
}

export async function getPublishedChapter(
  storyId: string,
  chapterId: string,
): Promise<PublicChapter | null> {
  const chapterRecord = await getItem(tableKeys.chapter(storyId, chapterId));

  return mapPublishedChapter(chapterRecord);
}
