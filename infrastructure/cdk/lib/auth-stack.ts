import { CfnOutput, RemovalPolicy, Stack, Tags } from 'aws-cdk-lib';
import type { StackProps } from 'aws-cdk-lib';
import {
  AccountRecovery,
  OAuthScope,
  ResourceServerScope,
  UserPool,
} from 'aws-cdk-lib/aws-cognito';
import type { Construct } from 'constructs';
import { WebSignIn } from './constructs/web-sign-in';

interface AuthStackProps extends StackProps {
  domainPrefix: string;
  googleClientId: string;
  frontendUrl: string;
}

export class AuthStack extends Stack {
  public readonly cognitoIssuer: string;
  public readonly cognitoClientId: string;

  constructor(scope: Construct, id: string, props: AuthStackProps) {
    super(scope, id, props);

    const userPool = new UserPool(this, 'UserPool', {
      // Disable local sign-up. Google sign-in can still create user profiles.
      selfSignUpEnabled: false,
      signInCaseSensitive: false,
      // Google handles account recovery for federated users.
      accountRecovery: AccountRecovery.NONE,
      // Preserve user profiles and their sub identifiers when the stack is deleted.
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const domain = userPool.addDomain('Domain', {
      cognitoDomain: {
        domainPrefix: props.domainPrefix,
      },
    });

    /*
     * Anyone can read stories, but generating a new story or continuing
     * a chapter requires an additional permission: "storyverse/generate".
     *
     * 1. We define this permission in Cognito.
     * 2. When a user signs in, Next.js requests this permission from Cognito.
     * 3. Cognito includes the granted permission in the user's access token.
     *
     * Example of an access token payload:
     * {
     *   "sub": "user-123",
     *   "token_use": "access",
     *   "scope": "openid email storyverse/generate"
     * }
     *
     * 4. Next.js sends this token when requesting story generation.
     * 5. API Gateway will check whether the token contains "storyverse/generate".
     *    If the permission is missing, the request will be rejected
     *    before reaching the Lambda function.
     *
     * This code defines the permission. The API Gateway routes will be
     * configured separately to enforce it.
     */
    const generateScope = new ResourceServerScope({
      scopeName: 'generate',
      scopeDescription: 'Generate stories and chapter continuations.',
    });

    // Cognito combines the identifier and scope name into "storyverse/generate".
    const resourceServer = userPool.addResourceServer('ResourceServer', {
      identifier: 'storyverse',
      scopes: [generateScope],
    });

    const webSignIn = new WebSignIn(this, 'WebSignIn', {
      userPool,
      googleClientId: props.googleClientId,
      frontendUrl: props.frontendUrl,
      generateScope: OAuthScope.resourceServer(resourceServer, generateScope),
    });

    this.cognitoIssuer = userPool.userPoolProviderUrl;
    this.cognitoClientId = webSignIn.clientId;

    Tags.of(this).add('Project', 'storyverse');

    new CfnOutput(this, 'CognitoIssuer', {
      value: this.cognitoIssuer,
    });

    new CfnOutput(this, 'CognitoClientId', {
      value: this.cognitoClientId,
    });

    new CfnOutput(this, 'CognitoClientSecretArn', {
      value: webSignIn.clientSecretArn,
    });

    new CfnOutput(this, 'CognitoDomainUrl', {
      value: domain.baseUrl(),
    });
  }
}
