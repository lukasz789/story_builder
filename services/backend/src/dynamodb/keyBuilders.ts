/*
------------------------------------------------------------------------------
Table keys
------------------------------------------------------------------------------

Story S1 starts with chapter A. B continues A.
  { pk: 'STORY#S1', sk: 'META', rootChapterId: 'A' }
  { pk: 'STORY#S1', sk: 'CHAPTER#A', parentChapterId: null }
  { pk: 'STORY#S1', sk: 'CHAPTER#B', parentChapterId: 'A' }

U1 submits request R1. One transaction writes the five items below.

JOB – PENDING means J1 was accepted and is waiting to start.
  { pk: 'JOB#J1', sk: 'META', ownerId: 'U1', status: 'PENDING' }

REQUEST – Retrying R1 with the same input returns J1 without using more quota.
  { pk: 'USER#U1', sk: 'REQ#R1', jobId: 'J1' }

OUTBOX – The API saves job J1 together with an event E1
that says "Start generation for job J1".
DynamoDB Streams captures this event, so the API doesn't
need to invoke another Lambda directly.
  { pk: 'OUTBOX#E1', sk: 'EVENT', type: 'GenerationRequested', jobId: 'J1' }

QUOTA – Each accepted job counts toward both daily limits (UTC).
  { pk: 'QUOTA#U1', sk: 'DAY#2026-12-13' }      // User U1
  { pk: 'QUOTA#GLOBAL', sk: 'DAY#2026-12-13' }  // All users combined
*/

function storyPk(storyId: string) {
  return `STORY#${storyId}`;
}

export const tableKeys = {
  story(storyId: string) {
    return {
      pk: storyPk(storyId),
      sk: 'META',
    };
  },

  chapter(storyId: string, chapterId: string) {
    return {
      pk: storyPk(storyId),
      sk: `CHAPTER#${chapterId}`,
    };
  },

  job(jobId: string) {
    return {
      pk: `JOB#${jobId}`,
      sk: 'META',
    };
  },

  requestRecord(ownerId: string, requestKey: string) {
    return {
      pk: `USER#${ownerId}`,
      sk: `REQ#${requestKey}`,
    };
  },

  quota(ownerId: string, date: Date) {
    // for example: '2026-12-14'
    const sk = `DAY#${date.toISOString().slice(0, 10)}`;

    return {
      user: {
        pk: `QUOTA#${ownerId}`,
        sk,
      },
      global: {
        pk: 'QUOTA#GLOBAL',
        sk,
      },
    };
  },

  outbox(eventId: string) {
    return {
      pk: `OUTBOX#${eventId}`,
      sk: 'EVENT',
    };
  },
};

/*
------------------------------------------------------------------------------
Index keys (GSI)
------------------------------------------------------------------------------

S1 appears on U1's profile (AuthorIndex) and in the feed (FeedIndex).
  {
    pk: 'STORY#S1', sk: 'META',
    authorPk: 'AUTHOR#U1', authorSk: '2026-12-13T10:00:00.000Z#S1',
    feedPk: 'FEED#GLOBAL', feedSk: '2026-12-13T10:00:00.000Z#S1',
  }

ParentIndex – B is listed under A. The root chapter A has no parent.
  {
    pk: 'STORY#S1', sk: 'CHAPTER#B',
    parentPk: 'PARENT#S1#A', parentSk: '2026-12-13T10:30:00.000Z#B',
  }

JobOwnerIndex – J1 appears in U1's generation history.
  {
    pk: 'JOB#J1', sk: 'META',
    jobOwnerPk: 'OWNER#U1', jobOwnerSk: '2026-12-13T09:59:00.000Z#J1',
  }
*/

// The ID keeps the order stable when timestamps are equal.
function timeSortKey(date: Date, id: string) {
  return `${date.toISOString()}#${id}`;
}

/*
Partition keys used to query global secondary indexes.
*/
export const gsiPartitionKeys = {
  author(authorId: string) {
    return `AUTHOR#${authorId}`;
  },

  parent(storyId: string, parentChapterId: string) {
    return `PARENT#${storyId}#${parentChapterId}`;
  },

  feed: 'FEED#GLOBAL',
} as const;

export const gsiKeys = {
  author(authorId: string, storyId: string, publishedAt: Date) {
    return {
      authorPk: gsiPartitionKeys.author(authorId),
      authorSk: timeSortKey(publishedAt, storyId),
    };
  },

  parent(
    storyId: string,
    parentChapterId: string,
    chapterId: string,
    publishedAt: Date,
  ) {
    return {
      parentPk: gsiPartitionKeys.parent(storyId, parentChapterId),
      parentSk: timeSortKey(publishedAt, chapterId),
    };
  },

  feed(storyId: string, publishedAt: Date) {
    return {
      feedPk: gsiPartitionKeys.feed,
      feedSk: timeSortKey(publishedAt, storyId),
    };
  },

  jobOwner(ownerId: string, jobId: string, createdAt: Date) {
    return {
      jobOwnerPk: `OWNER#${ownerId}`,
      jobOwnerSk: timeSortKey(createdAt, jobId),
    };
  },
};
