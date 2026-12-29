import { App, Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { Table } from 'aws-cdk-lib/aws-dynamodb';
import { BUNDLING_STACKS } from 'aws-cdk-lib/cx-api';
import { describe, expect, it } from 'vitest';
import { BackendStack } from '../backend-stack';

const app = new App({
  // Skip Lambda bundling because these tests only verify infrastructure configuration.
  context: { [BUNDLING_STACKS]: [] },
});

// Reference a fictional DynamoDB table without connecting to AWS.
const tableArn = 'arn:aws:dynamodb:eu-central-1:111122223333:table/TestStories';

const storiesTable = Table.fromTableArn(
  new Stack(app, 'TestDataStack'),
  'StoriesTable',
  tableArn,
);

const cognitoIssuer =
  'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_TEST';
const cognitoClientId = 'test-client-id';

const stack = new BackendStack(app, 'TestBackendStack', {
  env: { region: 'eu-central-1' },
  storiesTable,
  cognitoIssuer,
  cognitoClientId,
});

const template = Template.fromStack(stack);
const { Resources, Outputs } = template.toJSON();

function getLambdaId(functionName: string) {
  return template.getResourceId('AWS::Lambda::Function', {
    Properties: { FunctionName: functionName },
  });
}

function getDynamoDbPermissions(functionName: string) {
  const lambda = Resources[getLambdaId(functionName)].Properties;

  // Lambda references its execution role as:
  // { "Fn::GetAtt": ["RoleId", "Arn"] }
  const [roleId] = lambda.Role['Fn::GetAtt'];

  const policies = template.findResources('AWS::IAM::Policy', {
    Properties: {
      Roles: Match.arrayWith([{ Ref: roleId }]),
    },
  });

  const statements = Object.values(policies).flatMap(
    (policy) => policy.Properties.PolicyDocument.Statement,
  );

  // Ignore unrelated permissions, but include unrestricted access.
  return statements.filter(({ Effect, Action }) => {
    const actions = [Action ?? '*'].flat();

    return (
      Effect === 'Allow' &&
      actions.some(
        (action) =>
          action === '*' || action.toLowerCase().startsWith('dynamodb:'),
      )
    );
  });
}

describe('BackendStack', () => {
  it('generates the API origin secret and exposes only its ARN', () => {
    const secretId = template.getResourceId('AWS::SecretsManager::Secret', {
      Properties: {
        Name: 'storyverse/api-origin-secret',
      },
    });

    const secret = Resources[secretId].Properties;

    expect(secret.GenerateSecretString).toMatchObject({
      PasswordLength: 64,
      ExcludePunctuation: true,
      IncludeSpace: false,
    });

    expect(secret.SecretString).toBeUndefined();

    expect(Outputs.ApiOriginSecretArn.Value).toEqual({
      Ref: secretId,
    });
  });

  it('configures JWT authorization for Cognito tokens', () => {
    const apiId = template.getResourceId('AWS::ApiGatewayV2::Api');

    template.hasResourceProperties('AWS::ApiGatewayV2::Authorizer', {
      ApiId: { Ref: apiId },
      AuthorizerType: 'JWT',
      IdentitySource: ['$request.header.Authorization'],
      JwtConfiguration: {
        Issuer: cognitoIssuer,
        Audience: [cognitoClientId],
      },
    });
  });

  it.each([
    ['GET /health', 'storyverse-health'],
    ['GET /feed', 'storyverse-get-feed'],
    ['GET /stories/{storyId}', 'storyverse-get-story'],
    ['GET /stories/{storyId}/chapters/{chapterId}', 'storyverse-get-chapter'],
    [
      'GET /stories/{storyId}/chapters/{chapterId}/children',
      'storyverse-get-children',
    ],
    ['GET /users/{userId}/stories', 'storyverse-get-author-stories'],
  ])('routes public endpoint %s to %s', (routeKey, functionName) => {
    const lambdaId = getLambdaId(functionName);

    const integrationId = template.getResourceId(
      'AWS::ApiGatewayV2::Integration',
      {
        Properties: {
          IntegrationUri: { 'Fn::GetAtt': [lambdaId, 'Arn'] },
        },
      },
    );

    const routeId = template.getResourceId('AWS::ApiGatewayV2::Route', {
      Properties: { RouteKey: routeKey },
    });

    const route = Resources[routeId].Properties;

    expect(route.AuthorizationType).toBe('NONE');

    // CloudFormation builds the route target as "integrations/<integrationId>".
    expect(route.Target).toEqual({
      'Fn::Join': ['', ['integrations/', { Ref: integrationId }]],
    });
  });

  it.each(['storyverse-get-story', 'storyverse-get-chapter'])(
    'allows %s to read only individual items',
    (functionName) => {
      const permissions = getDynamoDbPermissions(functionName);

      expect(permissions).toMatchObject([
        {
          Action: 'dynamodb:GetItem',
          Resource: tableArn,
        },
      ]);
    },
  );

  it.each([
    ['storyverse-get-feed', 'FeedIndex'],
    ['storyverse-get-children', 'ParentIndex'],
    ['storyverse-get-author-stories', 'AuthorIndex'],
  ])('restricts DynamoDB access for %s', (functionName, indexName) => {
    const permissions = getDynamoDbPermissions(functionName);

    const actions = permissions.map(({ Action }) => Action);

    expect(actions.toSorted()).toEqual([
      'dynamodb:BatchGetItem',
      'dynamodb:Query',
    ]);

    const query = permissions.find(({ Action }) => Action === 'dynamodb:Query');
    const batchGet = permissions.find(
      ({ Action }) => Action === 'dynamodb:BatchGetItem',
    );

    expect(query.Resource).toBe(`${tableArn}/index/${indexName}`);
    expect(batchGet.Resource).toBe(tableArn);

    expect(batchGet.Condition).toEqual({
      'ForAllValues:StringLike': {
        'dynamodb:LeadingKeys': ['STORY#*'],
      },
      Null: {
        'dynamodb:LeadingKeys': 'false',
      },
    });
  });
});
