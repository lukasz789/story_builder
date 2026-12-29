import { routeResponse } from '@/lib/api/internal/routeResponse';
import { getJob } from '@/lib/api/serverApi';

export const runtime = 'nodejs';

type JobRouteContext = {
  params: Promise<{ jobId: string }>;
};

export async function GET(_request: Request, context: JobRouteContext) {
  const { jobId } = await context.params;

  const result = await getJob(jobId);

  return routeResponse(result);
}
