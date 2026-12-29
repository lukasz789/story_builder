import {
  apiErrors,
  errorResponseSchema,
  type ErrorResponse,
} from '@storyverse/contracts/api';
import type { z } from 'zod';

type ApiErrorStatus = keyof typeof apiErrors;

export type ApiResult<T> =
  | { ok: true; status: 200 | 202; data: T }
  | { ok: false; status: ApiErrorStatus; error: ErrorResponse };

export function apiFailure(
  status: ApiErrorStatus,
  correlationId: string = crypto.randomUUID(),
) {
  return {
    ok: false as const,
    status,
    error: {
      error: apiErrors[status],
      correlationId,
    },
  };
}

function isApiErrorStatus(status: number): status is ApiErrorStatus {
  return Object.hasOwn(apiErrors, status);
}

function parseApiError(status: number, body: unknown) {
  if (!isApiErrorStatus(status)) {
    return apiFailure(503);
  }

  const result = errorResponseSchema.safeParse(body);

  if (result.success && result.data.error.code === apiErrors[status].code) {
    return apiFailure(status, result.data.correlationId);
  }

  // API Gateway can reject requests before reaching Lambda.
  if (status === 401 || status === 403) {
    return apiFailure(status);
  }

  return apiFailure(503);
}

export async function parseApiResponse<T>(
  response: Response,
  expectedStatus: 200 | 202,
  schema: z.ZodType<T>,
): Promise<ApiResult<T>> {
  const { status } = response;
  const body: unknown = await response.json().catch(() => undefined);

  if (status !== expectedStatus) {
    return parseApiError(status, body);
  }

  const result = schema.safeParse(body);

  if (!result.success) {
    return apiFailure(503);
  }

  return {
    ok: true,
    status,
    data: result.data,
  };
}
