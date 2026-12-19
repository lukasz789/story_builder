import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ITable } from 'aws-cdk-lib/aws-dynamodb';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import type { IFunction } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import { Construct } from 'constructs';

interface StoryReadFunctionProps {
  readonly operation: 'get-story' | 'get-chapter';
  readonly storiesTable: ITable;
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

      // Allow reading a single item from StoriesTable by its primary key.
      initialPolicy: [
        new PolicyStatement({
          actions: ['dynamodb:GetItem'],
          resources: [props.storiesTable.tableArn],
        }),
      ],
    });
  }
}
