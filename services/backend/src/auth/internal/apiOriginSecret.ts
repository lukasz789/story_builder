import { timingSafeEqual } from 'node:crypto';
import { SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import {
  getApiOriginSecret,
  hasValidOriginSecretFormat,
} from '@storyverse/shared-utils/apiOriginSecret';

// AWS Lambda can reuse the same execution environment for multiple requests.
const secretsManagerClient = new SecretsManagerClient({});

// Next.js and Lambda both read the same secret from AWS Secrets Manager.
// Next.js sends it in the x-origin-secret header alongside the user's access token.
// Lambda checks if the received secret matches its own copy.
export async function isValidApiOriginSecret(
  providedSecret: string | undefined,
) {
  // Reject malformed headers before accessing Secrets Manager.
  if (!hasValidOriginSecretFormat(providedSecret)) {
    return false;
  }

  const expectedSecret = await getApiOriginSecret(secretsManagerClient);

  // Both values contain exactly 64 ASCII characters.
  return timingSafeEqual(
    Buffer.from(providedSecret),
    Buffer.from(expectedSecret),
  );
}
