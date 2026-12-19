import { CfnOutput, RemovalPolicy, Stack, Tags } from 'aws-cdk-lib';
import type { StackProps } from 'aws-cdk-lib';
import {
  AttributeType,
  BillingMode,
  ProjectionType,
  StreamViewType,
  Table,
} from 'aws-cdk-lib/aws-dynamodb';
import type { ITable } from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';

export class DataStack extends Stack {
  public readonly storiesTable: ITable;

  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, props);

    const table = new Table(this, 'StoriesTable', {
      partitionKey: { name: 'pk', type: AttributeType.STRING },
      sortKey: { name: 'sk', type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      // Enable DynamoDB Streams to capture item-level changes in the table
      // -> other options are: KEYS_ONLY, NEW_IMAGE, OLD_IMAGE, NEW_AND_OLD_IMAGES
      // https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_dynamodb.StreamViewType.html
      stream: StreamViewType.NEW_IMAGE,
      // Enable TTL (Time to Live) for automatic item expiration
      timeToLiveAttribute: 'expiresAt',
      // Retain the table when the stack is deleted to prevent accidental data loss
      removalPolicy: RemovalPolicy.RETAIN,
    });

    this.storiesTable = table;

    const indexes = [
      { indexName: 'AuthorIndex', pk: 'authorPk', sk: 'authorSk' },
      { indexName: 'ParentIndex', pk: 'parentPk', sk: 'parentSk' },
      { indexName: 'FeedIndex', pk: 'feedPk', sk: 'feedSk' },
      { indexName: 'JobOwnerIndex', pk: 'jobOwnerPk', sk: 'jobOwnerSk' },
    ];

    for (const { indexName, pk, sk } of indexes) {
      table.addGlobalSecondaryIndex({
        indexName,
        partitionKey: { name: pk, type: AttributeType.STRING },
        sortKey: { name: sk, type: AttributeType.STRING },
        // created indexes will only store pk and sk attributes, reducing storage costs and improving query performance
        // https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_Projection.html
        projectionType: ProjectionType.KEYS_ONLY,
      });
    }

    Tags.of(this).add('Project', 'storyverse');

    new CfnOutput(this, 'StoriesTableName', {
      value: table.tableName,
    });

    new CfnOutput(this, 'StoriesTableStreamArn', {
      value: table.tableStreamArn!,
    });
  }
}
