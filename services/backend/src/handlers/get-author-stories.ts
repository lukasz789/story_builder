import { uuidSchema } from '@storyverse/contracts/api';
import {
  getAuthorStories,
  InvalidCursorError,
} from '../repositories/storyLists.js';
import { errorResponse, successResponse } from '../http/responses.js';

/*
Relevant part of the API Gateway event for
GET /users/{userId}/stories.

Example:
  {
    pathParameters: {
      userId: '20000000-0000-4000-8000-000000000001',
    },
    queryStringParameters: {
      cursor: 'eyJ...',
    },
  }
*/
type GetAuthorStoriesEvent = {
  pathParameters?: {
    userId?: string;
  };
  queryStringParameters?: {
    cursor?: string;
  };
};

export async function handler(event: GetAuthorStoriesEvent) {
  const userId = uuidSchema.safeParse(event.pathParameters?.userId);
  const cursor = event.queryStringParameters?.cursor;

  if (!userId.success) {
    return errorResponse(400);
  }

  try {
    const authorStoriesPage = await getAuthorStories(userId.data, cursor);

    return successResponse(authorStoriesPage);
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return errorResponse(400);
    }

    return errorResponse(503);
  }
}
