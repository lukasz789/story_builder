import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { cursors } from '../cursor.js';
import { gsiKeys, tableKeys } from '../keyBuilders.js';

const storyId = '11111111-1111-4111-8111-111111111111';
const parentId = '22222222-2222-4222-8222-222222222222';
const chapterId = '33333333-3333-4333-8333-333333333333';
const ownerId = '44444444-4444-4444-8444-444444444444';
const jobId = '55555555-5555-4555-8555-555555555555';
const otherOwnerId = '66666666-6666-4666-8666-666666666666';
const otherParentId = '77777777-7777-4777-8777-777777777777';
const date = new Date('2026-12-16T19:12:34.567Z');

const feed = cursors.feed();
const author = cursors.author(ownerId);
const children = cursors.children(storyId, parentId);
const jobs = cursors.jobs(ownerId);

const feedKey = {
  ...tableKeys.story(storyId),
  ...gsiKeys.feed(storyId, date),
};
const authorKey = {
  ...tableKeys.story(storyId),
  ...gsiKeys.author(ownerId, storyId, date),
};
const chapterKey = {
  ...tableKeys.chapter(storyId, chapterId),
  ...gsiKeys.parent(storyId, parentId, chapterId, date),
};
const jobKey = {
  ...tableKeys.job(jobId),
  ...gsiKeys.jobOwner(ownerId, jobId, date),
};

// helper to avoid TS errors
function requireCursor(encoded: string | null) {
  if (encoded === null) {
    throw new Error('Expected a cursor for a valid key.');
  }

  return encoded;
}

describe('pagination', () => {
  it.each([
    { query: 'feed', cursor: feed, key: feedKey },
    { query: 'author', cursor: author, key: authorKey },
    { query: 'children', cursor: children, key: chapterKey },
    { query: 'jobs', cursor: jobs, key: jobKey },
  ])('restores the full DynamoDB key for $query', ({ cursor, key }) => {
    const encoded = requireCursor(cursor.encode(key));

    expect(cursor.decode(encoded)).toEqual(key);
  });

  it('decode() returns undefined for the first page', () => {
    expect(feed.decode(undefined)).toBeUndefined();
  });

  it('encode() returns null for the last page', () => {
    expect(feed.encode(undefined)).toBeNull();
  });
});

describe('cursor scope', () => {
  it.each([
    {
      name: 'jobs for a different owner',
      source: jobs,
      key: jobKey,
      target: cursors.jobs(otherOwnerId),
    },
    {
      name: 'children of a different parent',
      source: children,
      key: chapterKey,
      target: cursors.children(storyId, otherParentId),
    },
    {
      name: 'children with a feed cursor',
      source: feed,
      key: feedKey,
      target: children,
    },
  ])('rejects $name', ({ source, key, target }) => {
    const encoded = requireCursor(source.encode(key));

    expect(() => target.decode(encoded)).toThrow(
      'Cursor does not match the requested list.',
    );
  });
});

describe('cursor validation', () => {
  const payload = {
    version: 1,
    query: 'feed',
    storyId,
    publishedAt: date.toISOString(),
  };

  it('rejects an incomplete LastEvaluatedKey even with a valid feedSk', () => {
    expect(() => feed.encode({ feedSk: feedKey.feedSk })).toThrow(
      'Invalid LastEvaluatedKey.',
    );
  });

  it('rejects a cursor containing invalid JSON', () => {
    const encoded = Buffer.from('{').toString('base64url');

    expect(() => feed.decode(encoded)).toThrow('Invalid cursor JSON.');
  });

  it('rejects an unsupported cursor version', () => {
    const json = JSON.stringify({ ...payload, version: 2 });
    const encoded = Buffer.from(json).toString('base64url');

    expect(() => feed.decode(encoded)).toThrow();
  });

  it('rejects cursors longer than 512 characters', () => {
    const encoded = 'a'.repeat(513);

    expect(() => feed.decode(encoded)).toThrow(ZodError);
  });
});
