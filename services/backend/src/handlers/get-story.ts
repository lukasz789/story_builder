import { uuidSchema } from '@storyverse/contracts/api';
import { getPublishedStory } from '../repositories/stories.js';
import { errorResponse, successResponse } from '../http/responses.js';

/*
Relevant part of the API Gateway event for GET /stories/{storyId}.

Example:
  {
    pathParameters: {
      storyId: '10000000-0000-4000-8000-000000000001',
    },
  }
*/
type GetStoryEvent = {
  pathParameters?: {
    storyId?: string;
  };
};

export async function handler(event: GetStoryEvent) {
  const storyId = uuidSchema.safeParse(event.pathParameters?.storyId);

  if (!storyId.success) {
    return errorResponse(400);
  }

  try {
    const story = await getPublishedStory(storyId.data);

    if (!story) {
      return errorResponse(404);
    }

    return successResponse(story);
  } catch {
    return errorResponse(503);
  }
}
