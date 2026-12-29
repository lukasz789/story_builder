import { apiFailure } from '@/lib/api/internal/apiResponse';
import { readCursor } from '@/lib/api/internal/readCursor';
import { routeResponse } from '@/lib/api/internal/routeResponse';
import { getChildren } from '@/lib/api/serverApi';

export const runtime = 'nodejs';

type ChildrenRouteContext = {
  params: Promise<{
    storyId: string;
    chapterId: string;
  }>;
};

export async function GET(request: Request, context: ChildrenRouteContext) {
  const { storyId, chapterId } = await context.params;

  const result = readCursor(request);

  if (!result.valid) {
    return routeResponse(apiFailure(400));
  }

  return routeResponse(await getChildren(storyId, chapterId, result.cursor));
}
