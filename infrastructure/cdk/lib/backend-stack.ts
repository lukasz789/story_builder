import { CfnOutput, Stack, Tags } from 'aws-cdk-lib';
import type { StackProps } from 'aws-cdk-lib';
import type { ITable } from 'aws-cdk-lib/aws-dynamodb';
import { Secret } from 'aws-cdk-lib/aws-secretsmanager';
import type { Construct } from 'constructs';
import { ApiGateway } from './constructs/apigateway';
import { HealthFunction } from './constructs/health-function';
import { StoryReadFunction } from './constructs/story-read-function';

interface BackendStackProps extends StackProps {
  readonly storiesTable: ITable;
  readonly cognitoIssuer: string;
  readonly cognitoClientId: string;
}

export class BackendStack extends Stack {
  constructor(scope: Construct, id: string, props: BackendStackProps) {
    super(scope, id, props);

    // Next.js and protected Lambda functions share this secret.
    // Secrets Manager generates its value during deployment.
    const apiOriginSecret = new Secret(this, 'ApiOriginSecret', {
      secretName: 'storyverse/api-origin-secret',
      generateSecretString: {
        passwordLength: 64,
        excludePunctuation: true,
        includeSpace: false,
      },
    });

    const health = new HealthFunction(this, 'Health');

    const getStory = new StoryReadFunction(this, 'GetStory', {
      operation: 'get-story',
      storiesTable: props.storiesTable,
    });

    const getChapter = new StoryReadFunction(this, 'GetChapter', {
      operation: 'get-chapter',
      storiesTable: props.storiesTable,
    });

    const getFeed = new StoryReadFunction(this, 'GetFeed', {
      operation: 'get-feed',
      storiesTable: props.storiesTable,
    });

    const getChildren = new StoryReadFunction(this, 'GetChildren', {
      operation: 'get-children',
      storiesTable: props.storiesTable,
    });

    const getAuthorStories = new StoryReadFunction(this, 'GetAuthorStories', {
      operation: 'get-author-stories',
      storiesTable: props.storiesTable,
    });

    const api = new ApiGateway(this, 'ApiGateway', {
      cognitoIssuer: props.cognitoIssuer,
      cognitoClientId: props.cognitoClientId,
      healthFunction: health.lambda,
      getStoryFunction: getStory.lambda,
      getChapterFunction: getChapter.lambda,
      getFeedFunction: getFeed.lambda,
      getChildrenFunction: getChildren.lambda,
      getAuthorStoriesFunction: getAuthorStories.lambda,
    });

    // Applies to all resources in this stack that support tags.
    Tags.of(this).add('Project', 'storyverse');

    new CfnOutput(this, 'ApiBaseUrl', { value: api.endpoint });
    new CfnOutput(this, 'HealthUrl', { value: `${api.endpoint}/health` });
    new CfnOutput(this, 'ApiOriginSecretArn', {
      value: apiOriginSecret.secretArn,
    });
  }
}
