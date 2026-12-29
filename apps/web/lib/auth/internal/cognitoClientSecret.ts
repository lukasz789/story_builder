// Prevent Client Components from importing code that reads AWS secrets.
import 'server-only';

import { GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { z } from 'zod';

import { secretsManagerClient } from '../../aws/secretsManagerClient';

const cacheDurationMs = 5 * 60 * 1000;

interface CognitoClient {
  secretArn: string;
  clientId: string;
  userPoolId: string;
}

/*
 * AWS Lambda can reuse the same execution environment for multiple requests.
 * Keeping the secret outside the function allows subsequent requests
 * to reuse the cached value instead of calling Secrets Manager every time.
 *
 * Each Lambda instance has its own cache.
 * A cold start begins with an empty cache.
 */
let cachedSecret:
  | (CognitoClient & { value: string; expiresAt: number })
  | undefined;

export async function getCognitoClientSecret(
  client: CognitoClient,
): Promise<string> {
  // Reuse the secret only if it is still fresh and all client identifiers match.
  if (
    cachedSecret &&
    cachedSecret.secretArn === client.secretArn &&
    cachedSecret.clientId === client.clientId &&
    cachedSecret.userPoolId === client.userPoolId &&
    cachedSecret.expiresAt > Date.now()
  ) {
    return cachedSecret.value;
  }

  // With no version specified, Secrets Manager returns the current version (AWSCURRENT).
  const { SecretString } = await secretsManagerClient.send(
    new GetSecretValueCommand({
      SecretId: client.secretArn,
    }),
  );

  /*
   * Cognito stores its managed client secret as JSON.
   * Example:
   * {
   *   "userPoolId": "eu-central-1_EXAMPLE",
   *   "userPoolClientId": "example-client-id",
   *   "clientSecretValue": "example-client-secret"
   * }
   */
  let secret: unknown;

  try {
    secret = JSON.parse(SecretString ?? '');
  } catch {
    throw new Error('Invalid Cognito client secret JSON.');
  }

  // Verify that the secret belongs to the expected user pool and app client.
  const secretSchema = z.object({
    userPoolId: z.literal(client.userPoolId),
    userPoolClientId: z.literal(client.clientId),
    // Reject blank values without trimming or changing the secret.
    clientSecretValue: z.string().regex(/\S/),
  });

  const result = secretSchema.safeParse(secret);

  if (!result.success) {
    throw new Error('Invalid Cognito client secret.');
  }

  cachedSecret = {
    ...client,
    value: result.data.clientSecretValue,
    expiresAt: Date.now() + cacheDurationMs,
  };

  return cachedSecret.value;
}
