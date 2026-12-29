import type { ErrorResponse } from '@storyverse/contracts/api';
import type { z } from 'zod';
import { apiFailure, parseApiResponse } from './apiResponse';

export class ApiError extends Error {
  readonly code: ErrorResponse['error']['code'];
  readonly correlationId: string;

  constructor(
    readonly status: number,
    response: ErrorResponse,
  ) {
    super(response.error.message);

    this.name = 'ApiError';
    this.code = response.error.code;
    this.correlationId = response.correlationId;
  }
}

export function createApiError(status: 400 | 503): ApiError {
  const failure = apiFailure(status);

  return new ApiError(failure.status, failure.error);
}

export async function fetchFromApp<T>(
  path: string,
  schema: z.ZodType<T>,
  credentials: 'omit' | 'same-origin',
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(path, {
      method: 'GET',
      credentials,
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
  } catch {
    // Preserve cancellation requested by the caller.
    signal?.throwIfAborted();

    throw createApiError(503);
  }

  const result = await parseApiResponse(response, 200, schema);

  signal?.throwIfAborted();

  if (!result.ok) {
    throw new ApiError(result.status, result.error);
  }

  return result.data;
}
