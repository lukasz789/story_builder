import { uuidSchema } from '@storyverse/contracts/api';
import { getPublishedChapter } from '../repositories/stories.js';
import { errorResponse, successResponse } from '../http/responses.js';

/*
Relevant part of the API Gateway event for
GET /stories/{storyId}/chapters/{chapterId}.

Example:
  {
    pathParameters: {
      storyId: '10000000-0000-4000-8000-000000000001',
      chapterId: '30000000-0000-4000-8000-000000000002',
    },
  }
*/
type GetChapterEvent = {
  pathParameters?: {
    storyId?: string;
    chapterId?: string;
  };
};

export async function handler(event: GetChapterEvent) {
  const storyId = uuidSchema.safeParse(event.pathParameters?.storyId);
  const chapterId = uuidSchema.safeParse(event.pathParameters?.chapterId);

  if (!storyId.success || !chapterId.success) {
    return errorResponse(400);
  }

  try {
    const chapter = await getPublishedChapter(storyId.data, chapterId.data);

    if (!chapter) {
      return errorResponse(404);
    }

    return successResponse(chapter);
  } catch {
    return errorResponse(503);
  }
}
