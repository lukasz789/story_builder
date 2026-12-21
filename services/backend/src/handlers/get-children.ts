import { uuidSchema } from '@storyverse/contracts/api';
import { getChildren, InvalidCursorError } from '../repositories/storyLists.js';
import { errorResponse, successResponse } from '../http/responses.js';

/*
Relevant part of the API Gateway event for
GET /stories/{storyId}/chapters/{chapterId}/children.

Example:
  {
    pathParameters: {
      storyId: '10000000-0000-4000-8000-000000000001',
      chapterId: '30000000-0000-4000-8000-000000000001',
    },
    queryStringParameters: {
      cursor: 'eyJ...',
    },
  }
*/
type GetChildrenEvent = {
  pathParameters?: {
    storyId?: string;
    chapterId?: string;
  };
  queryStringParameters?: {
    cursor?: string;
  };
};

export async function handler(event: GetChildrenEvent) {
  const storyId = uuidSchema.safeParse(event.pathParameters?.storyId);
  const chapterId = uuidSchema.safeParse(event.pathParameters?.chapterId);
  const cursor = event.queryStringParameters?.cursor;

  if (!storyId.success || !chapterId.success) {
    return errorResponse(400);
  }

  try {
    const childrenPage = await getChildren(
      storyId.data,
      chapterId.data,
      cursor,
    );

    return successResponse(childrenPage);
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return errorResponse(400);
    }

    return errorResponse(503);
  }
}
