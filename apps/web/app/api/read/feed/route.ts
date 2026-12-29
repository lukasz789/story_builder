import { apiFailure } from '@/lib/api/internal/apiResponse';
import { readCursor } from '@/lib/api/internal/readCursor';
import { routeResponse } from '@/lib/api/internal/routeResponse';
import { getFeed } from '@/lib/api/serverApi';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const result = readCursor(request);

  if (!result.valid) {
    return routeResponse(apiFailure(400));
  }

  return routeResponse(await getFeed(result.cursor));
}
