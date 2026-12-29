import { z } from 'zod';

/*
------------------------------------------------------------------------------
Shared schemas
------------------------------------------------------------------------------
*/

// 550e8400-e29b-41d4-a716-446655440000 -> OK
export const uuidSchema = z.uuid();

export const cursorSchema = z.string().min(1).max(512);

// 2026-12-13T10:30:00.000Z -> OK
const utcTimestampSchema = z.iso.datetime();

function createListResponseSchema<ItemSchema extends z.ZodType>(
  itemSchema: ItemSchema,
) {
  return z.strictObject({
    items: z.array(itemSchema).max(20),
    // DynamoDB can't jump to page 3 by number. It needs the key of the last
    // item it checked on page 2 (LastEvaluatedKey) to know where to resume.
    // We encode that key and the query details in one string so the frontend
    // can send it back in the URL. A null cursor means there are no more pages.
    nextCursor: cursorSchema.nullable(),
  });
}

/*
------------------------------------------------------------------------------
Story and chapter creation (POST)
------------------------------------------------------------------------------
*/

export const promptSchema = z.string().trim().min(10).max(1500);

// schema for POST /stories
// -> creation of a new story
export const createStoryRequestSchema = z.strictObject({
  prompt: promptSchema,
});

export type CreateStoryRequest = z.infer<typeof createStoryRequestSchema>;

// schema for POST /stories/{storyId}/chapters
// -> continuation of a story (new chapter creation)
export const createChapterRequestSchema = z.strictObject({
  prompt: promptSchema,
  parentChapterId: uuidSchema,
});

export type CreateChapterRequest = z.infer<typeof createChapterRequestSchema>;

// schema for response
// -> common response for story/chapter creation
export const generationAcceptedResponseSchema = z.strictObject({
  jobId: uuidSchema,
  storyId: uuidSchema,
  chapterId: uuidSchema,
});

export type GenerationAcceptedResponse = z.infer<
  typeof generationAcceptedResponseSchema
>;

/*
------------------------------------------------------------------------------
Published stories and chapters (GET)
------------------------------------------------------------------------------
*/

const publishedFields = {
  storyId: uuidSchema,
  authorId: uuidSchema,
  title: z.string().trim().min(1).max(120),
  imageUrl: z.url({ protocol: /^https?$/ }),
  publishedAt: utcTimestampSchema,
};

// Response schema for GET /stories/{storyId}
// Also used in /feed and /users/{userId}/stories lists
export const publicStorySchema = z.strictObject({
  ...publishedFields,
  rootChapterId: uuidSchema,
});

export type PublicStory = z.infer<typeof publicStorySchema>;

// Response schema for GET /feed and GET /users/{userId}/stories
// -> FE will display published stories in the feed
//    or stories created by a specific user
export const publicStoryListSchema =
  createListResponseSchema(publicStorySchema);

export type PublicStoryList = z.infer<typeof publicStoryListSchema>;

// Response schema for GET /stories/{storyId}/chapters/{chapterId}
// Also used in the chapter children list
export const publicChapterSchema = z
  .strictObject({
    ...publishedFields,
    chapterId: uuidSchema,
    parentChapterId: uuidSchema.nullable(),
    content: z.string().trim().min(1).max(12000),
    depth: z.number().int().min(0).max(20),
  })
  // if depth is 0, parentChapterId must be null (because it is ROOT CHAPTER). Otherwise, it must be a UUID.
  .refine(
    ({ depth, parentChapterId }) =>
      depth === 0 ? parentChapterId === null : parentChapterId !== null,
    {
      path: ['parentChapterId'],
      error:
        'Root chapters must have a null parent. Continuations must have a parent.',
    },
  )
  .refine(
    ({ chapterId, parentChapterId }) =>
      parentChapterId?.toLowerCase() !== chapterId.toLowerCase(),
    {
      path: ['parentChapterId'],
      error: 'A chapter cannot be its own parent.',
    },
  );

export type PublicChapter = z.infer<typeof publicChapterSchema>;

// Response schema for GET /stories/{storyId}/chapters/{chapterId}/children
// -> FE will display available continuations of the current chapter
export const publicChapterListSchema =
  createListResponseSchema(publicChapterSchema);

export type PublicChapterList = z.infer<typeof publicChapterListSchema>;

/*
------------------------------------------------------------------------------
Generation jobs (GET)
------------------------------------------------------------------------------
*/

const jobStatusSchema = z.enum(['PENDING', 'RUNNING', 'COMPLETED', 'FAILED']);

const jobStageSchema = z.enum([
  'QUEUED',
  'LOAD',
  'GUARD',
  'TEXT',
  'IMAGE',
  'PUBLISH',
]);

const jobErrorCodeSchema = z.enum(['CONTENT_REJECTED', 'GENERATION_FAILED']);

// Response schema for GET /jobs/{jobId}
// -> FE will be polling this endpoint to check the status of the generation job
export const jobDtoSchema = z.strictObject({
  jobId: uuidSchema,
  storyId: uuidSchema,
  chapterId: uuidSchema,
  status: jobStatusSchema,
  stage: jobStageSchema,
  createdAt: utcTimestampSchema,
  updatedAt: utcTimestampSchema,
  errorCode: jobErrorCodeSchema.optional(),
});

export type JobDto = z.infer<typeof jobDtoSchema>;

// Response schema for GET /me/jobs
// -> FE will display the logged-in user's generation history and job statuses
export const jobListSchema = createListResponseSchema(jobDtoSchema);

export type JobList = z.infer<typeof jobListSchema>;

/*
------------------------------------------------------------------------------
API errors
------------------------------------------------------------------------------
*/

// TODO - maybe will not be fully used, but for now we can keep it here for reference...
export const apiErrors = {
  400: {
    code: 'VALIDATION_ERROR',
    message: 'Invalid request parameters.',
  },
  401: {
    code: 'UNAUTHORIZED',
    message: 'Authentication required.',
  },
  403: {
    code: 'FORBIDDEN',
    message: 'Access denied.',
  },
  404: {
    code: 'NOT_FOUND',
    message: 'Resource not found.',
  },
  409: {
    code: 'IDEMPOTENCY_CONFLICT',
    message: 'Idempotency key already used for a different request.',
  },
  429: {
    code: 'QUOTA_EXCEEDED',
    message: 'Generation quota exceeded.',
  },
  503: {
    code: 'SERVICE_UNAVAILABLE',
    message: 'Service temporarily unavailable.',
  },
} as const;

// Derive the allowed error codes from the shared HTTP error definitions.
const apiErrorCodeSchema = z.enum(
  Object.values(apiErrors).map(({ code }) => code),
);

export const errorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: apiErrorCodeSchema,
    message: z.string().trim().min(1),
  }),
  correlationId: uuidSchema,
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
