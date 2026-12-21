import {
  publicChapterSchema,
  publicStorySchema,
  type PublicChapter,
  type PublicStory,
} from '@storyverse/contracts/api';

/*
Stories and chapters share the same five public fields.
We copy them into a new object to avoid repeating the same
mapping in mapPublishedStory() and mapPublishedChapter().

Each function then adds its own specific fields:
  - Story: rootChapterId
  - Chapter: chapterId, parentChapterId, content, depth

Internal DynamoDB fields such as pk, sk and status are skipped.
*/
function getSharedPublicFields(publishedRecord: Record<string, unknown>) {
  return {
    storyId: publishedRecord.storyId,
    authorId: publishedRecord.authorId,
    title: publishedRecord.title,
    imageUrl: publishedRecord.imageUrl,
    publishedAt: publishedRecord.publishedAt,
  };
}

/*
Missing and unpublished items are treated equally.
*/
export function mapPublishedStory(
  storyRecord: Record<string, unknown> | undefined,
): PublicStory | null {
  if (storyRecord?.status !== 'PUBLISHED') {
    return null;
  }

  return publicStorySchema.parse({
    ...getSharedPublicFields(storyRecord),
    rootChapterId: storyRecord.rootChapterId,
  });
}

export function mapPublishedChapter(
  chapterRecord: Record<string, unknown> | undefined,
): PublicChapter | null {
  if (chapterRecord?.status !== 'PUBLISHED') {
    return null;
  }

  return publicChapterSchema.parse({
    ...getSharedPublicFields(chapterRecord),
    chapterId: chapterRecord.chapterId,
    parentChapterId: chapterRecord.parentChapterId,
    content: chapterRecord.content,
    depth: chapterRecord.depth,
  });
}
