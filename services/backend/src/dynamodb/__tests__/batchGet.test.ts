import { BatchGetCommand } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readItemsInQueryOrder } from '../batchGet.js';

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  delay: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../client.js', () => ({
  documentClient: { send: mocks.send },
}));

vi.mock('node:timers/promises', () => ({
  setTimeout: mocks.delay,
}));

const tableName = 'DemoStoriesTable';

const firstStoryKey = { pk: 'STORY#1', sk: 'META' };
const secondStoryKey = { pk: 'STORY#2', sk: 'META' };

const firstStory = { ...firstStoryKey, title: 'The Lost Compass' };
const secondStory = { ...secondStoryKey, title: 'The Hidden Island' };

describe('readItemsInQueryOrder', () => {
  beforeEach(() => {
    vi.stubEnv('STORIES_TABLE_NAME', tableName);
    mocks.send.mockReset();
    mocks.delay.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('skips DynamoDB when the index page is empty', async () => {
    const records = await readItemsInQueryOrder([]);

    expect(records).toEqual([]);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('requests only table keys with strong consistency and restores query order', async () => {
    const indexEntries = [
      {
        ...secondStoryKey,
        feedPk: 'FEED#GLOBAL',
        feedSk: '2026-12-02T10:00:00.000Z#2',
      },
      {
        ...firstStoryKey,
        feedPk: 'FEED#GLOBAL',
        feedSk: '2026-12-01T10:00:00.000Z#1',
      },
    ];

    /*
    Query order:    [secondStory, firstStory]
    BatchGet order: [firstStory, secondStory]
    */
    mocks.send.mockResolvedValueOnce({
      Responses: {
        [tableName]: [firstStory, secondStory],
      },
    });

    const records = await readItemsInQueryOrder(indexEntries);
    const [command] = mocks.send.mock.calls[0];

    expect(command).toBeInstanceOf(BatchGetCommand);
    expect(command.input).toEqual({
      RequestItems: {
        [tableName]: {
          Keys: [secondStoryKey, firstStoryKey],
          ConsistentRead: true,
        },
      },
    });

    expect(records).toEqual([secondStory, firstStory]);
  });

  it('preserves the position of a missing chapter', async () => {
    const firstChapterKey = { pk: 'STORY#1', sk: 'CHAPTER#1' };
    const secondChapterKey = { pk: 'STORY#1', sk: 'CHAPTER#2' };

    const secondChapter = {
      ...secondChapterKey,
      title: 'Into the Forest',
    };

    mocks.send.mockResolvedValueOnce({
      Responses: {
        [tableName]: [secondChapter],
      },
    });

    const records = await readItemsInQueryOrder([
      firstChapterKey,
      secondChapterKey,
    ]);

    expect(records).toEqual([undefined, secondChapter]);
  });

  it('retries only unprocessed keys and combines the results', async () => {
    /*
    First attempt returns the second story.
    Only the first story needs another attempt.
    */
    mocks.send
      .mockResolvedValueOnce({
        Responses: {
          [tableName]: [secondStory],
        },
        UnprocessedKeys: {
          [tableName]: { Keys: [firstStoryKey] },
        },
      })
      .mockResolvedValueOnce({
        Responses: {
          [tableName]: [firstStory],
        },
      });

    const records = await readItemsInQueryOrder([
      firstStoryKey,
      secondStoryKey,
    ]);

    const [retryCommand] = mocks.send.mock.calls[1];

    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(retryCommand.input.RequestItems[tableName]).toEqual({
      Keys: [firstStoryKey],
      ConsistentRead: true,
    });

    expect(records).toEqual([firstStory, secondStory]);
  });

  it('throws when unprocessed keys remain after all attempts', async () => {
    mocks.send.mockResolvedValue({
      UnprocessedKeys: {
        [tableName]: { Keys: [firstStoryKey] },
      },
    });

    await expect(readItemsInQueryOrder([firstStoryKey])).rejects.toThrow(
      'DynamoDB did not process all requested keys.',
    );

    expect(mocks.send).toHaveBeenCalledTimes(4);
    expect(mocks.delay).toHaveBeenCalledTimes(3);
  });
});
