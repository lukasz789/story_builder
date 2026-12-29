import {
  HttpApi,
  HttpAuthorizer,
  HttpAuthorizerType,
  HttpMethod,
} from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type { IFunction } from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

interface ApiGatewayProps {
  cognitoIssuer: string;
  cognitoClientId: string;
  healthFunction: IFunction;
  getStoryFunction: IFunction;
  getChapterFunction: IFunction;
  getFeedFunction: IFunction;
  getChildrenFunction: IFunction;
  getAuthorStoriesFunction: IFunction;
}

export class ApiGateway extends Construct {
  public readonly endpoint: string;

  constructor(scope: Construct, id: string, props: ApiGatewayProps) {
    super(scope, id);

    const api = new HttpApi(this, 'HttpApi', {
      apiName: 'storyverse-api',
    });

    // API Gateway verifies Cognito JWTs before invoking protected Lambdas.
    // Public routes remain accessible without authentication.
    new HttpAuthorizer(this, 'CognitoAuthorizer', {
      httpApi: api,
      type: HttpAuthorizerType.JWT,
      identitySource: ['$request.header.Authorization'],
      jwtIssuer: props.cognitoIssuer,
      jwtAudience: [props.cognitoClientId],
    });

    api.addRoutes({
      path: '/health',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'HealthIntegration',
        props.healthFunction,
      ),
    });

    api.addRoutes({
      path: '/stories/{storyId}',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'GetStoryIntegration',
        props.getStoryFunction,
      ),
    });

    api.addRoutes({
      path: '/stories/{storyId}/chapters/{chapterId}',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'GetChapterIntegration',
        props.getChapterFunction,
      ),
    });

    api.addRoutes({
      path: '/feed',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'GetFeedIntegration',
        props.getFeedFunction,
      ),
    });

    api.addRoutes({
      path: '/stories/{storyId}/chapters/{chapterId}/children',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'GetChildrenIntegration',
        props.getChildrenFunction,
      ),
    });

    api.addRoutes({
      path: '/users/{userId}/stories',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'GetAuthorStoriesIntegration',
        props.getAuthorStoriesFunction,
      ),
    });

    this.endpoint = api.apiEndpoint;
  }
}
