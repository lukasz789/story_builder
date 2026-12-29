import {
  cursorSchema,
  jobDtoSchema,
  publicChapterListSchema,
  publicStoryListSchema,
  uuidSchema,
} from '@storyverse/contracts/api';
import { createApiError, fetchFromApp } from './internal/browserRequest';

export { ApiError } from './internal/browserRequest';

function withCursor(path: string, cursor?: string): string {
  if (cursor === undefined) {
    return path;
  }

  if (!cursorSchema.safeParse(cursor).success) {
    throw createApiError(400);
  }

  const searchParams = new URLSearchParams({ cursor });

  return `${path}?${searchParams}`;
}

export async function fetchFeed(cursor?: string, signal?: AbortSignal) {
  return fetchFromApp(
    withCursor('/api/read/feed', cursor),
    publicStoryListSchema,
    'omit',
    signal,
  );
}

export async function fetchChildren(
  storyId: string,
  chapterId: string,
  cursor?: string,
  signal?: AbortSignal,
) {
  if (
    !uuidSchema.safeParse(storyId).success ||
    !uuidSchema.safeParse(chapterId).success
  ) {
    throw createApiError(400);
  }

  const path = `/api/read/stories/${storyId}/chapters/${chapterId}/children`;

  return fetchFromApp(
    withCursor(path, cursor),
    publicChapterListSchema,
    'omit',
    signal,
  );
}

export async function fetchPrivateJob(jobId: string, signal?: AbortSignal) {
  if (!uuidSchema.safeParse(jobId).success) {
    throw createApiError(400);
  }

  return fetchFromApp(
    `/api/jobs/${jobId}`,
    jobDtoSchema,
    'same-origin',
    signal,
  );
}
