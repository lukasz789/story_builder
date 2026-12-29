import 'server-only';

import type { ApiResult } from './apiResponse';

export function routeResponse<T>(result: ApiResult<T>): Response {
  return Response.json(result.ok ? result.data : result.error, {
    status: result.status,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
