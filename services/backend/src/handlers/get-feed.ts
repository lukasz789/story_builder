import { getFeed, InvalidCursorError } from '../repositories/storyLists.js';
import { errorResponse, successResponse } from '../http/responses.js';

/*
Relevant part of the API Gateway event for GET /feed.

Example:
  {
    queryStringParameters: {
      cursor: 'eyJ...',
    },
  }
*/
type GetFeedEvent = {
  queryStringParameters?: {
    cursor?: string;
  };
};

export async function handler(event: GetFeedEvent) {
  const cursor = event.queryStringParameters?.cursor;

  try {
    const feedPage = await getFeed(cursor);

    return successResponse(feedPage);
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return errorResponse(400);
    }

    return errorResponse(503);
  }
}
