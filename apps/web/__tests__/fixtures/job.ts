import type { JobDto } from '@storyverse/contracts/api';

export const pendingJob = {
  jobId: '550e8400-e29b-41d4-a716-446655440003',
  storyId: '550e8400-e29b-41d4-a716-446655440001',
  chapterId: '550e8400-e29b-41d4-a716-446655440002',
  status: 'PENDING',
  stage: 'QUEUED',
  createdAt: '2026-12-13T10:30:00.000Z',
  updatedAt: '2026-12-13T10:30:00.000Z',
} as const satisfies JobDto;
