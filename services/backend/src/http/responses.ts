import { randomUUID } from 'node:crypto';
import {
  errorResponseSchema,
  type ErrorResponse,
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

const errors = {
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
  503: {
    code: 'SERVICE_UNAVAILABLE',
    message: 'Service temporarily unavailable.',
  },
} satisfies Record<number, ErrorResponse['error']>;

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

export function errorResponse(statusCode: keyof typeof errors) {
  const body = errorResponseSchema.parse({
    error: errors[statusCode],
    correlationId: randomUUID(),
  });

  return jsonResponse(statusCode, body);
}
