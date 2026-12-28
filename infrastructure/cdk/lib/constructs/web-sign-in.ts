import { SecretValue } from 'aws-cdk-lib';
import {
  OAuthScope,
  ProviderAttribute,
  UserPoolClient,
  UserPoolClientIdentityProvider,
  UserPoolIdentityProviderGoogle,
} from 'aws-cdk-lib/aws-cognito';
import type { CfnUserPoolClient, IUserPool } from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';

interface WebSignInProps {
  readonly userPool: IUserPool;
  readonly googleClientId: string;
  readonly frontendUrl: string;
  readonly generateScope: OAuthScope;
}

export class WebSignIn extends Construct {
  public readonly clientId: string;
  public readonly clientSecretArn: string;

  constructor(scope: Construct, id: string, props: WebSignInProps) {
    super(scope, id);

    const googleClientSecret = SecretValue.secretsManager(
      'storyverse/google-client-secret',
    );

    const googleProvider = new UserPoolIdentityProviderGoogle(this, 'Google', {
      userPool: props.userPool,
      clientId: props.googleClientId,
      clientSecretValue: googleClientSecret,

      /*
       * Ask Google for information about the signed-in user.
       * 'openid' identifies the Google account.
       * 'email' requests the email address and its verification status.
       *
       * Example data returned by Google:
       * {
       *   "sub": "109876543210",
       *   "email": "john@example.com",
       *   "email_verified": true
       * }
       */
      scopes: ['openid', 'email'],

      // Tell Cognito which Google attributes to save in the user's profile.
      attributeMapping: {
        email: ProviderAttribute.GOOGLE_EMAIL,
        // Preserve Google's verification status. Otherwise, Cognito assumes false.
        emailVerified: ProviderAttribute.GOOGLE_EMAIL_VERIFIED,
      },
    });

    // TODO: localhost:3000 is only needed for development. Remove later...
    const frontendUrls = ['http://localhost:3000', props.frontendUrl];

    const client = new UserPoolClient(this, 'Client', {
      userPool: props.userPool,
      generateSecret: true,
      supportedIdentityProviders: [UserPoolClientIdentityProvider.GOOGLE],

      // An empty authFlows object would enable Cognito's default sign-in methods.
      authFlows: {
        user: false,
        userPassword: false,
        userSrp: false,
        adminUserPassword: false,
        custom: false,
      },

      oAuth: {
        // define how the frontend app will get auth tokens
        flows: {
          // Return a temporary code that Next.js exchanges for tokens on the server.
          authorizationCodeGrant: true,
          // Prevent tokens from being returned directly in the browser's redirect URL.
          implicitCodeGrant: false,
        },
        // Next.js can ask Cognito for the user's ID, email, and permission to generate stories.
        scopes: [OAuthScope.OPENID, OAuthScope.EMAIL, props.generateScope],

        // Cognito redirects users here after successful authentication.
        callbackUrls: frontendUrls.map(
          (url) => `${url}/api/auth/callback/cognito`,
        ),

        // Return users to the homepage after signing out.
        logoutUrls: frontendUrls.map((url) => `${url}/`),
      },
    });

    // Create the Google identity provider before the app client.
    client.node.addDependency(googleProvider);

    // The current CDK version does not expose this CloudFormation property yet.
    // Let Cognito store and rotate the client secret in AWS Secrets Manager.
    const cfnClient = client.node.defaultChild as CfnUserPoolClient;
    cfnClient.addPropertyOverride('PublishSecretsInAWSSecretsManager', true);

    this.clientId = client.userPoolClientId;
    this.clientSecretArn = cfnClient.getAtt('ClientSecretArn').toString();
  }
}
