import { randomUUID } from 'node:crypto';
import {
  apiErrors,
  errorResponseSchema,
  type PublicChapter,
  type PublicChapterList,
  type PublicStory,
  type PublicStoryList,
} from '@storyverse/contracts/api';

type SuccessResponseBody =
  | PublicStory
  | PublicChapter
  | PublicStoryList
  | PublicChapterList;

/*
Formats the HTTP response returned by Lambda to API Gateway.
*/
function jsonResponse(statusCode: number, body: unknown) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export function successResponse(data: SuccessResponseBody) {
  return jsonResponse(200, data);
}

export function errorResponse(statusCode: keyof typeof apiErrors) {
  const body = errorResponseSchema.parse({
    error: apiErrors[statusCode],
    correlationId: randomUUID(),
  });

  return jsonResponse(statusCode, body);
}
