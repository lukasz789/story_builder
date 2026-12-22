import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { DataStack } from '../data-stack';

const app = new App();
const stack = new DataStack(app, 'TestDataStack', {
  env: { region: 'eu-central-1' },
});

const template = Template.fromStack(stack);
const { Resources } = template.toJSON();

const tableId = template.getResourceId('AWS::DynamoDB::Table');
const table = Resources[tableId];
const properties = table.Properties;

describe('DataStack', () => {
  it('uses pk and sk as the primary key', () => {
    expect(properties.KeySchema).toEqual([
      { AttributeName: 'pk', KeyType: 'HASH' },
      { AttributeName: 'sk', KeyType: 'RANGE' },
    ]);
  });

  it('configures all four global secondary indexes with keys-only projection', () => {
    const indexes = properties.GlobalSecondaryIndexes;

    const expectedIndexes = [
      ['AuthorIndex', 'authorPk', 'authorSk'],
      ['ParentIndex', 'parentPk', 'parentSk'],
      ['FeedIndex', 'feedPk', 'feedSk'],
      ['JobOwnerIndex', 'jobOwnerPk', 'jobOwnerSk'],
    ];

    expect(indexes).toHaveLength(expectedIndexes.length);

    for (const [indexName, pk, sk] of expectedIndexes) {
      expect(indexes).toContainEqual({
        IndexName: indexName,
        KeySchema: [
          { AttributeName: pk, KeyType: 'HASH' },
          { AttributeName: sk, KeyType: 'RANGE' },
        ],
        Projection: { ProjectionType: 'KEYS_ONLY' },
      });
    }
  });

  it('publishes new item images to DynamoDB Streams', () => {
    expect(properties.StreamSpecification.StreamViewType).toBe('NEW_IMAGE');
  });

  it('enables TTL using the expiresAt attribute', () => {
    expect(properties.TimeToLiveSpecification).toEqual({
      AttributeName: 'expiresAt',
      Enabled: true,
    });
  });

  it('retains the table when the stack is deleted', () => {
    expect(table.DeletionPolicy).toBe('Retain');
  });
});
