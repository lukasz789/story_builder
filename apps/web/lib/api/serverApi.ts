import 'server-only';

import {
  createChapterRequestSchema,
  createStoryRequestSchema,
  generationAcceptedResponseSchema,
  jobDtoSchema,
  publicChapterListSchema,
  publicChapterSchema,
  publicStoryListSchema,
  publicStorySchema,
  uuidSchema,
  type CreateChapterRequest,
  type CreateStoryRequest,
} from '@storyverse/contracts/api';
import { apiFailure } from './internal/apiResponse';
import {
  fetchPrivateGet,
  fetchPrivatePost,
  fetchPublicGet,
} from './internal/serverRequest';

export async function getFeed(cursor?: string) {
  return fetchPublicGet('/feed', publicStoryListSchema, cursor);
}

function getChapterPath(storyId: string, chapterId: string) {
  if (
    !uuidSchema.safeParse(storyId).success ||
    !uuidSchema.safeParse(chapterId).success
  ) {
    return null;
  }

  return `/stories/${storyId}/chapters/${chapterId}`;
}

export async function getStory(storyId: string) {
  if (!uuidSchema.safeParse(storyId).success) {
    return apiFailure(400);
  }

  return fetchPublicGet(`/stories/${storyId}`, publicStorySchema);
}

export async function getChapter(storyId: string, chapterId: string) {
  const path = getChapterPath(storyId, chapterId);

  if (!path) {
    return apiFailure(400);
  }

  return fetchPublicGet(path, publicChapterSchema);
}

export async function getChildren(
  storyId: string,
  chapterId: string,
  cursor?: string,
) {
  const path = getChapterPath(storyId, chapterId);

  if (!path) {
    return apiFailure(400);
  }

  return fetchPublicGet(`${path}/children`, publicChapterListSchema, cursor);
}

export async function getJob(jobId: string) {
  if (!uuidSchema.safeParse(jobId).success) {
    return apiFailure(400);
  }

  return fetchPrivateGet(`/jobs/${jobId}`, jobDtoSchema);
}

export async function createStory(
  body: CreateStoryRequest,
  idempotencyKey: string,
) {
  const result = createStoryRequestSchema.safeParse(body);

  if (!result.success) {
    return apiFailure(400);
  }

  return fetchPrivatePost(
    '/stories',
    generationAcceptedResponseSchema,
    result.data,
    idempotencyKey,
  );
}

export async function createChapter(
  storyId: string,
  body: CreateChapterRequest,
  idempotencyKey: string,
) {
  if (!uuidSchema.safeParse(storyId).success) {
    return apiFailure(400);
  }

  const result = createChapterRequestSchema.safeParse(body);

  if (!result.success) {
    return apiFailure(400);
  }

  return fetchPrivatePost(
    `/stories/${storyId}/chapters`,
    generationAcceptedResponseSchema,
    result.data,
    idempotencyKey,
  );
}
