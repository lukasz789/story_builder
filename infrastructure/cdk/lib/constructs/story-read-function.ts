import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ITable } from 'aws-cdk-lib/aws-dynamodb';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import type { IFunction } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import { Construct } from 'constructs';

const queryIndexByOperation = {
  'get-story': null,
  'get-chapter': null,
  'get-feed': 'FeedIndex',
  'get-children': 'ParentIndex',
  'get-author-stories': 'AuthorIndex',
} as const;

interface StoryReadFunctionProps {
  readonly operation: keyof typeof queryIndexByOperation;
  readonly storiesTable: ITable;
}

function createReadPolicyStatements({
  operation,
  storiesTable,
}: StoryReadFunctionProps) {
  const indexName = queryIndexByOperation[operation];
  const tableArn = storiesTable.tableArn;

  if (indexName === null) {
    // Allow reading a single item from StoriesTable by its primary key.
    return [
      new PolicyStatement({
        actions: ['dynamodb:GetItem'],
        resources: [tableArn],
      }),
    ];
  }

  return [
    // Allow querying only the index assigned to this operation.
    new PolicyStatement({
      actions: ['dynamodb:Query'],
      resources: [`${tableArn}/index/${indexName}`],
    }),

    // Allow batch reads only from story partitions.
    new PolicyStatement({
      actions: ['dynamodb:BatchGetItem'],
      resources: [tableArn],
      conditions: {
        // LeadingKeys contains the partition key (pk) of each requested item.
        'ForAllValues:StringLike': {
          'dynamodb:LeadingKeys': ['STORY#*'],
        },

        // Require LeadingKeys to be present in the request.
        Null: {
          'dynamodb:LeadingKeys': 'false',
        },
      },
    }),
  ];
}

export class StoryReadFunction extends Construct {
  public readonly lambda: IFunction;

  constructor(scope: Construct, id: string, props: StoryReadFunctionProps) {
    super(scope, id);

    const projectRoot = fileURLToPath(new URL('../../../../', import.meta.url));

    this.lambda = new NodejsFunction(this, 'Function', {
      functionName: `storyverse-${props.operation}`,
      runtime: Runtime.NODEJS_26_X,
      entry: join(
        projectRoot,
        'services/backend/src/handlers',
        `${props.operation}.ts`,
      ),
      depsLockFilePath: join(projectRoot, 'pnpm-lock.yaml'),

      // Make the DynamoDB table name available to the repository.
      environment: {
        STORIES_TABLE_NAME: props.storiesTable.tableName,
      },

      initialPolicy: createReadPolicyStatements(props),
    });
  }
}
