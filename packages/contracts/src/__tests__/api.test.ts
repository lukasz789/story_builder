import {
  createChapterRequestSchema,
  createStoryRequestSchema,
  errorResponseSchema,
  generationAcceptedResponseSchema,
  jobDtoSchema,
  promptSchema,
  publicChapterSchema,
  publicStoryListSchema,
  publicStorySchema,
  type JobDto,
  type PublicChapter,
  type PublicStory,
} from '@storyverse/contracts/api';
import { describe, expect, it } from 'vitest';

const storyId = '11111111-1111-4111-8111-111111111111';
const rootChapterId = '22222222-2222-4222-8222-222222222222';
const chapterId = '33333333-3333-4333-8333-333333333333';
const authorId = '44444444-4444-4444-8444-444444444444';
const jobId = '55555555-5555-4555-8555-555555555555';
const timestamp = '2026-12-12T10:00:00.000Z';
const prompt = 'Continue the story';

const publishedFields = {
  storyId,
  authorId,
  title: 'The lantern',
  imageUrl: 'https://cdn.example.test/chapter.png',
  publishedAt: timestamp,
};

const story = { ...publishedFields, rootChapterId } satisfies PublicStory;

const rootChapter = {
  ...publishedFields,
  chapterId: rootChapterId,
  parentChapterId: null,
  content: 'The lantern lit the path.',
  depth: 0,
} satisfies PublicChapter;

const job = {
  jobId,
  storyId,
  chapterId,
  status: 'RUNNING',
  stage: 'IMAGE',
  createdAt: timestamp,
  updatedAt: timestamp,
} satisfies JobDto;

describe('prompt', () => {
  it.each([10, 1500])('accepts %i characters after trimming', (length) => {
    const text = 'a'.repeat(length);

    expect(promptSchema.parse(` \t${text}\n `)).toBe(text);
  });

  it.each([9, 1501])('rejects %i characters after trimming', (length) => {
    expect(promptSchema.safeParse(` ${'a'.repeat(length)} `).success).toBe(
      false,
    );
  });

  it('rejects a whitespace-only prompt', () => {
    expect(promptSchema.safeParse(' \t\n ').success).toBe(false);
  });

  it('normalizes the prompt in a new story request', () => {
    expect(createStoryRequestSchema.parse({ prompt: ` ${prompt} ` })).toEqual({
      prompt,
    });
  });
});

describe('parentChapterId', () => {
  it('accepts a UUID in a continuation request', () => {
    const request = { prompt, parentChapterId: rootChapterId };

    expect(createChapterRequestSchema.parse(request)).toEqual(request);
  });

  it.each([
    { name: 'missing', input: { prompt } },
    { name: 'null', input: { prompt, parentChapterId: null } },
    { name: 'malformed', input: { prompt, parentChapterId: 'invalid' } },
  ])('rejects a continuation request with a $name parent', ({ input }) => {
    expect(createChapterRequestSchema.safeParse(input).success).toBe(false);
  });

  it('accepts a published continuation with a parent', () => {
    const continuation = {
      ...rootChapter,
      chapterId: chapterId,
      parentChapterId: rootChapterId,
      depth: 1,
    };

    expect(publicChapterSchema.parse(continuation)).toEqual(continuation);
  });

  it('rejects a published continuation with a null parent', () => {
    const continuation = { ...rootChapter, chapterId: chapterId, depth: 1 };

    expect(publicChapterSchema.safeParse(continuation).success).toBe(false);
  });

  it('rejects a root chapter with a parent', () => {
    const invalidRoot = { ...rootChapter, parentChapterId: chapterId };

    expect(publicChapterSchema.safeParse(invalidRoot).success).toBe(false);
  });

  it('rejects a chapter that is its own parent', () => {
    const chapter = {
      ...rootChapter,
      chapterId,
      parentChapterId: chapterId,
      depth: 1,
    };

    expect(publicChapterSchema.safeParse(chapter).success).toBe(false);
  });
});

describe('chapter depth', () => {
  const continuation = {
    ...rootChapter,
    chapterId,
    parentChapterId: '77777777-7777-4777-8777-777777777777',
  };

  it('accepts a depth of 20', () => {
    const chapter = { ...continuation, depth: 20 };

    expect(publicChapterSchema.parse(chapter)).toEqual(chapter);
  });

  it('rejects a depth of 21', () => {
    const chapter = { ...continuation, depth: 21 };

    expect(publicChapterSchema.safeParse(chapter).success).toBe(false);
  });
});

describe('title', () => {
  it('accepts 120 characters after trimming', () => {
    const title = 'a'.repeat(120);
    const input = { ...story, title: ` ${title} ` };

    expect(publicStorySchema.parse(input).title).toBe(title);
  });

  it('rejects titles longer than 120 characters', () => {
    const input = { ...story, title: 'a'.repeat(121) };

    expect(publicStorySchema.safeParse(input).success).toBe(false);
  });

  it('rejects a whitespace-only title', () => {
    const input = { ...story, title: '   ' };

    expect(publicStorySchema.safeParse(input).success).toBe(false);
  });
});

describe('chapter content', () => {
  it('accepts 12,000 characters after trimming', () => {
    const content = 'a'.repeat(12000);
    const chapter = { ...rootChapter, content: ` ${content} ` };

    expect(publicChapterSchema.parse(chapter).content).toBe(content);
  });

  it('rejects content longer than 12,000 characters', () => {
    const chapter = { ...rootChapter, content: 'a'.repeat(12001) };

    expect(publicChapterSchema.safeParse(chapter).success).toBe(false);
  });
});

describe.each([
  { name: 'PublicStory', schema: publicStorySchema, dto: story },
  { name: 'PublicChapter', schema: publicChapterSchema, dto: rootChapter },
  { name: 'JobDto', schema: jobDtoSchema, dto: job },
  {
    name: 'GenerationAcceptedResponse',
    schema: generationAcceptedResponseSchema,
    dto: { jobId, storyId, chapterId },
  },
])('$name', ({ schema, dto }) => {
  it('accepts its documented fields', () => {
    expect(schema.parse(dto)).toEqual(dto);
  });

  it('rejects unknown fields', () => {
    const invalidDto = { ...dto, unexpectedField: 'test' };

    expect(schema.safeParse(invalidDto).success).toBe(false);
  });
});

describe('list responses', () => {
  it('accepts a cursor for the next page', () => {
    const page = { items: [story], nextCursor: 'opaque-cursor' };

    expect(publicStoryListSchema.parse(page)).toEqual(page);
  });

  it('accepts an empty page with a next cursor', () => {
    const page = { items: [], nextCursor: 'opaque-cursor' };

    expect(publicStoryListSchema.parse(page)).toEqual(page);
  });

  it('rejects a next cursor longer than 512 characters', () => {
    const page = { items: [], nextCursor: 'a'.repeat(513) };

    expect(publicStoryListSchema.safeParse(page).success).toBe(false);
  });

  it('accepts a full final page', () => {
    const page = {
      items: Array.from({ length: 20 }, () => story),
      nextCursor: null,
    };

    expect(publicStoryListSchema.parse(page)).toEqual(page);
  });

  it('rejects more than 20 items', () => {
    const page = {
      items: Array.from({ length: 21 }, () => story),
      nextCursor: 'next',
    };

    expect(publicStoryListSchema.safeParse(page).success).toBe(false);
  });

  it('requires a nextCursor field', () => {
    expect(publicStoryListSchema.safeParse({ items: [] }).success).toBe(false);
  });
});

describe('job errors', () => {
  it.each([
    { stage: 'GUARD', errorCode: 'CONTENT_REJECTED' },
    { stage: 'IMAGE', errorCode: 'GENERATION_FAILED' },
  ])('accepts $errorCode on a failed job', ({ stage, errorCode }) => {
    const failedJob = { ...job, status: 'FAILED', stage, errorCode };

    expect(jobDtoSchema.parse(failedJob)).toEqual(failedJob);
  });

  it('rejects an invalid job error code', () => {
    const invalid = { ...job, status: 'FAILED', errorCode: 'INVALID' };

    expect(jobDtoSchema.safeParse(invalid).success).toBe(false);
  });
});

describe('error responses', () => {
  const response = {
    error: { code: 'VALIDATION_ERROR', message: 'Invalid request' },
    correlationId: '66666666-6666-4666-8666-666666666666',
  };

  it('accepts a valid API error response', () => {
    expect(errorResponseSchema.parse(response)).toEqual(response);
  });

  it('rejects an invalid API error code', () => {
    const invalid = {
      ...response,
      error: { ...response.error, code: 'INVALID' },
    };

    expect(errorResponseSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects a whitespace-only message', () => {
    const invalid = {
      ...response,
      error: { ...response.error, message: '   ' },
    };

    expect(errorResponseSchema.safeParse(invalid).success).toBe(false);
  });

  it.each(['   ', 'request-123'])(
    'rejects an invalid correlation ID %j',
    (correlationId) => {
      const invalid = { ...response, correlationId };

      expect(errorResponseSchema.safeParse(invalid).success).toBe(false);
    },
  );

  it('rejects extra error details', () => {
    const invalid = {
      ...response,
      error: { ...response.error, stack: 'internal' },
    };

    expect(errorResponseSchema.safeParse(invalid).success).toBe(false);
  });
});
