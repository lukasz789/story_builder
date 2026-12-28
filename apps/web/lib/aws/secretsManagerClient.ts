import 'server-only';

import { SecretsManagerClient } from '@aws-sdk/client-secrets-manager';

// Reuse the SDK client across requests handled by the same Lambda instance.
export const secretsManagerClient = new SecretsManagerClient({});
