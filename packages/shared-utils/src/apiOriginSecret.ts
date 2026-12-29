import {
  GetSecretValueCommand,
  type SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';

const cacheDurationMs = 5 * 60 * 1000;
const originSecretPattern = /^[a-zA-Z0-9]{64}$/;

// Each server instance maintains its own cache across requests.
let cachedSecret:
  | {
      secretArn: string;
      value: string;
      expiresAt: number;
    }
  | undefined;

export function hasValidOriginSecretFormat(value: unknown): value is string {
  return typeof value === 'string' && originSecretPattern.test(value);
}

export async function getApiOriginSecret(
  client: SecretsManagerClient,
  signal?: AbortSignal,
): Promise<string> {
  const secretArn = process.env.API_ORIGIN_SECRET_ARN?.trim();

  if (!secretArn) {
    throw new Error('Missing API_ORIGIN_SECRET_ARN.');
  }

  if (
    cachedSecret &&
    cachedSecret.secretArn === secretArn &&
    cachedSecret.expiresAt > Date.now()
  ) {
    return cachedSecret.value;
  }

  // Secrets Manager returns the current version (AWSCURRENT).
  const { SecretString } = await client.send(
    new GetSecretValueCommand({
      SecretId: secretArn,
    }),
    { abortSignal: signal },
  );

  if (!hasValidOriginSecretFormat(SecretString)) {
    throw new Error('Invalid API origin secret.');
  }

  cachedSecret = {
    secretArn,
    value: SecretString,
    expiresAt: Date.now() + cacheDurationMs,
  };

  return SecretString;
}
