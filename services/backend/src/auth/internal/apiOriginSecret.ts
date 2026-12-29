import { timingSafeEqual } from 'node:crypto';
import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';
import { getApiOriginSecretArn } from '../../config/environment.js';

const secretsManagerClient = new SecretsManagerClient({});

const cacheDurationMs = 5 * 60 * 1000;
const originSecretPattern = /^[a-zA-Z0-9]{64}$/;

// AWS Lambda can reuse the same execution environment for multiple requests.
// Caching the secret outside the handler avoids unnecessary calls to Secrets Manager.
let cachedSecret:
  | {
      secretArn: string;
      value: string;
      expiresAt: number;
    }
  | undefined;

async function getApiOriginSecret() {
  const secretArn = getApiOriginSecretArn();

  if (
    cachedSecret &&
    cachedSecret.secretArn === secretArn &&
    cachedSecret.expiresAt > Date.now()
  ) {
    return cachedSecret.value;
  }

  // Secrets Manager returns the current version (AWSCURRENT).
  const { SecretString } = await secretsManagerClient.send(
    new GetSecretValueCommand({
      SecretId: secretArn,
    }),
  );

  if (!SecretString || !originSecretPattern.test(SecretString)) {
    throw new Error('Invalid API origin secret.');
  }

  cachedSecret = {
    secretArn,
    value: SecretString,
    expiresAt: Date.now() + cacheDurationMs,
  };

  return SecretString;
}

// Next.js and Lambda both read the same secret from AWS Secrets Manager.
// Next.js sends it in the x-origin-secret header alongside the user's access token.
// Lambda checks if the received secret matches its own copy.
export async function isValidApiOriginSecret(
  providedSecret: string | undefined,
) {
  // Reject malformed headers before accessing Secrets Manager.
  if (!providedSecret || !originSecretPattern.test(providedSecret)) {
    return false;
  }

  const expectedSecret = await getApiOriginSecret();

  // Both values contain exactly 64 ASCII characters.
  return timingSafeEqual(
    Buffer.from(providedSecret),
    Buffer.from(expectedSecret),
  );
}
