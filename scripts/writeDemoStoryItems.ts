import { readFileSync } from 'node:fs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { buildDemoStoryItems } from './buildDemoStoryItems.js';

/*
Reads the DynamoDB table name from the CDK deployment outputs.
The file is generated during deployment using --outputs-file.
*/
function readStoriesTableName() {
  const outputsFile = new URL(
    '../infrastructure/cdk/storyverse-data.outputs.json',
    import.meta.url,
  );

  const outputs = JSON.parse(readFileSync(outputsFile, 'utf8'));
  const tableName = outputs?.['storyverse-data']?.StoriesTableName;

  if (typeof tableName !== 'string' || !tableName.trim()) {
    throw new Error(
      'Missing or invalid StoriesTableName in storyverse-data.outputs.json.',
    );
  }

  return tableName.trim();
}

/*
Prepares an atomic write of the four demo items.
Existing items can only be overwritten if they belong to this seed.
*/
function buildDemoStoryTransaction(tableName: string, mediaBaseUrl: string) {
  const items = buildDemoStoryItems(mediaBaseUrl);

  // additional attribute allowing us to identify the demo items
  const dataSource = 'DEMO_STORY';

  return new TransactWriteCommand({
    TransactItems: items.map((item) => ({
      Put: {
        TableName: tableName,
        Item: { ...item, dataSource },
        // Allow the write if no item exists with this pk/sk combination
        // or if the existing item belongs to the demo data.
        ConditionExpression:
          'attribute_not_exists(pk) OR dataSource = :dataSource',
        // Provide the value for the :dataSource placeholder in the condition expression.
        ExpressionAttributeValues: {
          ':dataSource': dataSource,
        },
      },
    })),
  });
}

/*
Writes the four demo items to StoriesTable in a single transaction.
Existing items are protected by the transaction's write conditions.
*/
export async function writeDemoStoryItems(mediaBaseUrl: string) {
  const tableName = readStoriesTableName();
  const transaction = buildDemoStoryTransaction(tableName, mediaBaseUrl);

  const client = new DynamoDBClient({});
  const documentClient = DynamoDBDocumentClient.from(client);

  try {
    await documentClient.send(transaction);
  } finally {
    client.destroy();
  }
}
