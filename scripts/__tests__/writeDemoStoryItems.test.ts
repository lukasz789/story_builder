import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDemoStoryItems } from '../buildDemoStoryItems.js';
import { writeDemoStoryItems } from '../writeDemoStoryItems.js';

const mocks = vi.hoisted(() => ({
  readFileSync: vi.fn(),
  send: vi.fn<(command: TransactWriteCommand) => Promise<void>>(),
  destroy: vi.fn(),
}));

vi.mock('node:fs', () => ({
  readFileSync: mocks.readFileSync,
}));

vi.mock('@aws-sdk/client-dynamodb', () => ({
  DynamoDBClient: class {
    destroy = mocks.destroy;
  },
}));

vi.mock('@aws-sdk/lib-dynamodb', async (importOriginal) => {
  const sdk = await importOriginal<typeof import('@aws-sdk/lib-dynamodb')>();

  return {
    ...sdk,
    DynamoDBDocumentClient: {
      from: () => ({ send: mocks.send }),
    },
  };
});

const mediaBaseUrl = 'https://media.example.com/';

describe('writeDemoStoryItems', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.readFileSync.mockReturnValue(
      JSON.stringify({
        'storyverse-data': {
          StoriesTableName: 'DemoStoriesTable',
        },
      }),
    );

    mocks.send.mockResolvedValue(undefined);
  });

  it('sends four conditional writes in a single transaction', async () => {
    await writeDemoStoryItems(mediaBaseUrl);

    expect(mocks.send).toHaveBeenCalledTimes(1);

    /*
    Example of mocks.send.mock.calls (simplified UUIDs and attributes):

      [
        [
          TransactWriteCommand {
            input: {
              TransactItems: [
                { Put: { Item: { sk: 'META', ... }, ... } },
                { Put: { Item: { sk: 'CHAPTER#A', ... }, ... } },
                { Put: { Item: { sk: 'CHAPTER#B', ... }, ... } },
                { Put: { Item: { sk: 'CHAPTER#C', ... }, ... } },
              ],
            },
          },
        ],
      ]

      mocks.send.mock.calls       -> all calls
      mocks.send.mock.calls[0]    -> arguments of the first call
      mocks.send.mock.calls[0][0] -> first argument (TransactWriteCommand)
    */
    const [command] = mocks.send.mock.calls[0];
    const writes = command.input.TransactItems ?? [];
    const items = buildDemoStoryItems(mediaBaseUrl);

    expect(command).toBeInstanceOf(TransactWriteCommand);
    expect(writes).toHaveLength(4);

    writes.forEach(({ Put }, index) => {
      expect(Put).toEqual({
        TableName: 'DemoStoriesTable',
        Item: { ...items[index], dataSource: 'DEMO_STORY' },
        ConditionExpression:
          'attribute_not_exists(pk) OR dataSource = :dataSource',
        ExpressionAttributeValues: {
          ':dataSource': 'DEMO_STORY',
        },
      });
    });

    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });

  it('prevents writes when the table name is missing', async () => {
    mocks.readFileSync.mockReturnValue('{}');

    await expect(writeDemoStoryItems(mediaBaseUrl)).rejects.toThrow(
      'Missing or invalid StoriesTableName',
    );

    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('destroys the client when the transaction fails', async () => {
    const error = new Error('Transaction failed');
    mocks.send.mockRejectedValueOnce(error);

    await expect(writeDemoStoryItems(mediaBaseUrl)).rejects.toBe(error);

    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });
});
