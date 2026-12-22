import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { AuthStack } from '../auth-stack';

const app = new App();
const stack = new AuthStack(app, 'TestAuthStack', {
  env: { region: 'eu-central-1' },
  domainPrefix: 'storyverse-test',
  googleClientId: 'test.apps.googleusercontent.com',
  frontendUrl: 'https://storyverse.example.invalid',
});

// Generate the CloudFormation template locally without deploying resources.
const template = Template.fromStack(stack);
const { Resources, Outputs } = template.toJSON();

const poolId = template.getResourceId('AWS::Cognito::UserPool');
const clientId = template.getResourceId('AWS::Cognito::UserPoolClient');
const providerId = template.getResourceId('AWS::Cognito::UserPoolIdentityProvider');
const serverId = template.getResourceId('AWS::Cognito::UserPoolResourceServer');

const pool = Resources[poolId];
const client = Resources[clientId].Properties;
const google = Resources[providerId].Properties;
const server = Resources[serverId].Properties;

describe('AuthStack', () => {
  it('disables local registration and password sign-in', () => {
    expect(pool.Properties.AdminCreateUserConfig.AllowAdminCreateUserOnly).toBe(true);
    expect(client.ExplicitAuthFlows).toEqual(['ALLOW_REFRESH_TOKEN_AUTH']);
  });

  it('allows sign-in only through Google', () => {
    expect(google.ProviderType).toBe('Google');
    expect(client.SupportedIdentityProviders).toEqual(['Google']);

    expect(google.AttributeMapping).toMatchObject({
      email: 'email',
      email_verified: 'email_verified',
    });
  });

  it('allows only the authorization code grant', () => {
    expect(client.AllowedOAuthFlowsUserPoolClient).toBe(true);
    expect(client.AllowedOAuthFlows).toEqual(['code']);
  });

  it('allows story generation', () => {
    expect(server.Identifier).toBe('storyverse');
    expect(server.Scopes).toMatchObject([{ ScopeName: 'generate' }]);

    // CloudFormation combines the server identifier with "/generate".
    expect(client.AllowedOAuthScopes).toContainEqual({
      'Fn::Join': ['', [{ Ref: serverId }, '/generate']],
    });
  });

  it('restricts redirects to the local and deployed frontend', () => {
    expect(client.CallbackURLs.toSorted()).toEqual([
      'http://localhost:3000/api/auth/callback/cognito',
      'https://storyverse.example.invalid/api/auth/callback/cognito',
    ]);

    expect(client.LogoutURLs.toSorted()).toEqual([
      'http://localhost:3000/',
      'https://storyverse.example.invalid/',
    ]);
  });

  it('keeps client secrets in Secrets Manager', () => {
    expect(client.GenerateSecret).toBe(true);
    expect(client.PublishSecretsInAWSSecretsManager).toBe(true);

    expect(google.ProviderDetails.client_secret).toBe(
      '{{resolve:secretsmanager:storyverse/google-client-secret:SecretString:::}}',
    );

    expect(Outputs.CognitoClientSecretArn.Value).toEqual({
      'Fn::GetAtt': [clientId, 'ClientSecretArn'],
    });

    expect(JSON.stringify(Outputs)).not.toContain('"ClientSecret"');
    expect(JSON.stringify(Outputs)).not.toContain('resolve:secretsmanager');
  });

  it('retains user profiles when the stack is deleted', () => {
    expect(pool.DeletionPolicy).toBe('Retain');
  });
});
