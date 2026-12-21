import { CfnOutput, Stack, Tags } from 'aws-cdk-lib';
import type { StackProps } from 'aws-cdk-lib';
import type { ITable } from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';
import { ApiGateway } from './constructs/apigateway';
import { HealthFunction } from './constructs/health-function';
import { StoryReadFunction } from './constructs/story-read-function';

interface BackendStackProps extends StackProps {
  readonly storiesTable: ITable;
}

export class BackendStack extends Stack {
  constructor(scope: Construct, id: string, props: BackendStackProps) {
    super(scope, id, props);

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
  }
}
