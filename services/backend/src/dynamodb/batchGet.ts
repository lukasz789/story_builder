import { setTimeout as delay } from 'node:timers/promises';
// BatchGetCommand is a wrapper for DynamoDB's BatchGetItem API.
import { BatchGetCommand } from '@aws-sdk/lib-dynamodb';
import { getStoriesTableName } from '../config/environment.js';
import { documentClient } from './client.js';

type TableKey = {
  pk: string;
  sk: string;
};

/*
BatchGetItem requires only the base table keys.
  { pk, sk, feedPk, feedSk } → { pk, sk }
*/
function getTableKey(record: Record<string, unknown>): TableKey {
  const { pk, sk } = record;

  if (typeof pk !== 'string' || typeof sk !== 'string') {
    throw new Error('Invalid DynamoDB table key.');
  }

  return { pk, sk };
}

async function readBatch(tableKeys: TableKey[]) {
  const tableName = getStoriesTableName();

  /*
  CONSISTENT_READ example:

  Simplified example of replication within one AWS Region
  shortly after chapter C has been published.

                   StoriesTable
           ┌──────────┼──────────┐
           ▼          ▼          ▼
       Replica 1  Replica 2  Replica 3
           │          │          │
           A ✅       A ✅       A ✅
           B ✅       B ✅       B ✅
           C ✅       C ✅       C ❌

  ConsistentRead: true ensures that BatchGetItem reflects
  completed writes to the base table.

  GSI queries are still eventually consistent.
  */
  const command = new BatchGetCommand({
    RequestItems: {
      [tableName]: {
        Keys: tableKeys,
        ConsistentRead: true,
      },
    },
  });

  const { Responses, UnprocessedKeys } = await documentClient.send(command);

  return {
    batchRecords: Responses?.[tableName] ?? [],
    unprocessedKeys: (UnprocessedKeys?.[tableName]?.Keys ?? []).map(
      getTableKey,
    ),
  };
}

async function readBatchWithRetry(tableKeys: TableKey[]) {
  const maxDelaysMs = [0, 50, 100, 200];
  const retrievedRecords: Record<string, unknown>[] = [];

  let pendingKeys = tableKeys;

  for (const maxDelayMs of maxDelaysMs) {
    if (maxDelayMs > 0) {
      const delayMs = Math.floor(Math.random() * (maxDelayMs + 1));

      await delay(delayMs);
    }

    const batchResult = await readBatch(pendingKeys);

    retrievedRecords.push(...batchResult.batchRecords);

    if (batchResult.unprocessedKeys.length === 0) {
      return retrievedRecords;
    }

    pendingKeys = batchResult.unprocessedKeys;
  }

  throw new Error('DynamoDB did not process all requested keys.');
}

/*
BatchGetItem does not guarantee the order of returned items.

  Query:        [C, B, A]
  BatchGetItem: [A, C]
  Result:       [C, undefined, A]

Missing items retain their original position as undefined.
The caller is responsible for handling them.
*/
export async function readItemsInQueryOrder(
  indexEntries: Record<string, unknown>[],
) {
  if (indexEntries.length === 0) {
    return [];
  }

  const tableKeys = indexEntries.map(getTableKey);
  const retrievedRecords = await readBatchWithRetry(tableKeys);

  // Restore the original Query order because BatchGetItem
  // can return records in any order.
  return tableKeys.map(({ pk, sk }) =>
    retrievedRecords.find((record) => record.pk === pk && record.sk === sk),
  );
}
