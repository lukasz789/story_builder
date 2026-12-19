import {
  publicChapterSchema,
  publicStorySchema,
} from '@storyverse/contracts/api';
import {
  gsiKeys,
  tableKeys,
} from '../services/backend/src/dynamodb/keyBuilders.js';
import fixture from '../tests/fixtures/stories.json';

/*
Validates and transforms the demo data from stories.json into
DynamoDB items ready to be written to StoriesTable.

Adds the appropriate table keys, GSI keys and publication status.
*/
export function buildDemoStoryItems(mediaBaseUrl = 'http://localhost:3000/') {
  const { storyId, authorId, title, root, children } = fixture;

  function buildChapter(chapter: typeof root, parentChapterId: string | null) {
    const { imagePath, ...fields } = chapter;

    const data = publicChapterSchema.parse({
      ...fields,
      storyId,
      authorId,
      parentChapterId,
      depth: parentChapterId === null ? 0 : 1,
      imageUrl: new URL(imagePath, mediaBaseUrl).href,
    });

    return {
      ...tableKeys.chapter(storyId, data.chapterId),
      ...data,
      status: 'PUBLISHED',
    };
  }

  // create root chapter item of the story
  const rootItem = buildChapter(root, null);

  // create main object, representing whole story
  // -> data structure used on the FE
  const story = publicStorySchema.parse({
    storyId,
    authorId,
    title,
    rootChapterId: rootItem.chapterId,
    imageUrl: rootItem.imageUrl,
    publishedAt: rootItem.publishedAt,
  });

  const publishedAt = new Date(story.publishedAt);

  // create main object, representing whole story
  // -> data structure used in the DynamoDB
  const storyItem = {
    ...tableKeys.story(storyId),
    ...story,
    status: 'PUBLISHED',
    ...gsiKeys.author(authorId, storyId, publishedAt),
    ...gsiKeys.feed(storyId, publishedAt),
  };

  const childItems = children.map((child) => ({
    ...buildChapter(child, rootItem.chapterId),
    ...gsiKeys.parent(
      storyId,
      rootItem.chapterId,
      child.chapterId,
      new Date(child.publishedAt),
    ),
  }));

  return [storyItem, rootItem, ...childItems] as const;
}
