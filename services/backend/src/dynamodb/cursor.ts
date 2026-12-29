import { z } from 'zod';
import { createCursor } from './internal/cursorCodec.js';
import { gsiKeys, tableKeys } from './keyBuilders.js';

export type Cursor = ReturnType<typeof createCursor>;

/*
------------------------------------------------------------------------------
Shared schemas
------------------------------------------------------------------------------
*/

// 550e8400-e29b-41d4-a716-446655440000 -> OK
const uuidSchema = z.uuid();
// 2026-12-16T19:57:30.123Z -> OK
const utcTimestampSchema = z.iso.datetime({ precision: 3 });

const storyPositionSchema = z.strictObject({
  storyId: uuidSchema,
  publishedAt: utcTimestampSchema,
});

const chapterPositionSchema = z.strictObject({
  chapterId: uuidSchema,
  publishedAt: utcTimestampSchema,
});

const jobPositionSchema = z.strictObject({
  jobId: uuidSchema,
  createdAt: utcTimestampSchema,
});

/*
------------------------------------------------------------------------------
Helper function to parse the sort key from DynamoDB's LastEvaluatedKey
------------------------------------------------------------------------------
*/

// Each index sort key contains a UTC timestamp and an ID separated by #.
const sortKeyPartsSchema = z.tuple([z.string(), z.string()]);

function parseSortKey(value: unknown) {
  if (typeof value !== 'string') {
    throw new Error('Invalid LastEvaluatedKey.');
  }

  return sortKeyPartsSchema.parse(value.split('#'));
}

/*
------------------------------------------------------------------------------
DynamoDB pagination cursors
------------------------------------------------------------------------------

createCursor uses the configuration below to generate and return
two methods for each query: encode() and decode().

scope   – defines which list the cursor belongs to (e.g. feed, user's jobs)
schema  – checks if the ID and timestamp have the correct format
fromKey – extracts the ID and timestamp from DynamoDB's sort key
toKey   – uses them to rebuild the full DynamoDB key for the next page
*/

export const cursors = {
  feed() {
    return createCursor({
      scope: { query: 'feed' },
      schema: storyPositionSchema,

      fromKey(key) {
        const [publishedAt, storyId] = parseSortKey(key.feedSk);
        return { storyId, publishedAt };
      },

      toKey({ storyId, publishedAt }) {
        return {
          ...tableKeys.story(storyId),
          ...gsiKeys.feed(storyId, new Date(publishedAt)),
        };
      },
    });
  },

  author(authorId: string) {
    return createCursor({
      scope: { query: 'author', authorId: uuidSchema.parse(authorId) },
      schema: storyPositionSchema,

      fromKey(key) {
        const [publishedAt, storyId] = parseSortKey(key.authorSk);
        return { storyId, publishedAt };
      },

      toKey({ storyId, publishedAt }) {
        return {
          ...tableKeys.story(storyId),
          ...gsiKeys.author(authorId, storyId, new Date(publishedAt)),
        };
      },
    });
  },

  children(storyId: string, parentChapterId: string) {
    return createCursor({
      scope: {
        query: 'children',
        storyId: uuidSchema.parse(storyId),
        parentChapterId: uuidSchema.parse(parentChapterId),
      },
      schema: chapterPositionSchema,

      fromKey(key) {
        const [publishedAt, chapterId] = parseSortKey(key.parentSk);
        return { chapterId, publishedAt };
      },

      toKey({ chapterId, publishedAt }) {
        return {
          ...tableKeys.chapter(storyId, chapterId),
          ...gsiKeys.parent(
            storyId,
            parentChapterId,
            chapterId,
            new Date(publishedAt),
          ),
        };
      },
    });
  },

  // For /me/jobs, the backend supplies ownerId from the access token.
  jobs(ownerId: string) {
    return createCursor({
      scope: { query: 'jobs', ownerId: uuidSchema.parse(ownerId) },
      schema: jobPositionSchema,

      fromKey(key) {
        const [createdAt, jobId] = parseSortKey(key.jobOwnerSk);
        return { jobId, createdAt };
      },

      toKey({ jobId, createdAt }) {
        return {
          ...tableKeys.job(jobId),
          ...gsiKeys.jobOwner(ownerId, jobId, new Date(createdAt)),
        };
      },
    });
  },
};
