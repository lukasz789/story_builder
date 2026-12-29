import 'server-only';

import type { NextAuthOptions } from 'next-auth';
import CognitoProvider from 'next-auth/providers/cognito';
import { z } from 'zod';

import { getCognitoClientSecret } from './internal/cognitoClientSecret';
import { getActiveCognitoSession } from './session';

const cognitoConfigSchema = z.object({
  COGNITO_ISSUER: z.url({ protocol: /^https$/ }),
  COGNITO_CLIENT_ID: z.string().trim().min(1),
  COGNITO_CLIENT_SECRET_ARN: z.string().trim().min(1),
});

// Configure Cognito as the identity provider used by NextAuth.
// Cognito delegates user authentication to Google.
async function createCognitoProvider() {
  const config = cognitoConfigSchema.parse(process.env);

  /*
   * The Cognito issuer URL already contains the user pool ID.
   * Example:
   * https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_EXAMPLE
   * User pool ID: eu-central-1_EXAMPLE
   */
  const userPoolId = new URL(config.COGNITO_ISSUER).pathname.slice(1);

  const clientSecret = await getCognitoClientSecret({
    secretArn: config.COGNITO_CLIENT_SECRET_ARN,
    clientId: config.COGNITO_CLIENT_ID,
    userPoolId,
  });

  return CognitoProvider({
    issuer: config.COGNITO_ISSUER,
    clientId: config.COGNITO_CLIENT_ID,
    clientSecret,

    /*
     * PKCE prevents a stolen authorization code from being exchanged for tokens.
     * NextAuth sends a hash of a random verifier when starting login and must
     * provide the original verifier when exchanging the code for tokens.
     *
     * State protects against CSRF attacks during login.
     * NextAuth generates a random value and verifies that Cognito returns
     * the same value in the OAuth callback.
     */
    checks: ['pkce', 'state'],

    authorization: {
      params: {
        // Use Authorization Code Grant and redirect directly to Google.
        response_type: 'code',
        identity_provider: 'Google',

        // Request user identity, email and permission to generate stories.
        scope: 'openid email storyverse/generate',
      },
    },
  });
}

/*
 * Prepares the configuration that tells NextAuth how to handle
 * authentication in StoryVerse.
 *
 * It defines which identity provider to use (Cognito), which OAuth
 * permissions to request, and how to manage user sessions (JWT).
 *
 * The route handler passes this configuration to NextAuth, which handles
 * the actual authentication flow.
 *
 * We use an async function instead of a static configuration object
 * because the Cognito client secret is retrieved from AWS Secrets Manager
 * and can change over time due to automatic rotation.
 *
 * The action parameter represents the authentication action requested
 * by the client, e.g. "signin", "callback", "session" or "signout".
 */
export async function getAuthOptions(action: string): Promise<NextAuthOptions> {
  // Session and sign-out requests do not need the Cognito client secret.
  const requiresProvider = ['providers', 'signin', 'callback'].includes(action);

  return {
    providers: requiresProvider ? [await createCognitoProvider()] : [],

    session: {
      // NextAuth stores the encrypted session JWT in an HttpOnly cookie.
      strategy: 'jwt',
    },

    callbacks: {
      /*
       * NextAuth calls this when creating or reading a session.
       * The returned object becomes the encrypted session JWT payload.
       *
       * Example:
       * {
       *   sub: 'user-123',
       *   email: 'alice@example.com',
       *   accessToken: 'example-access-token',
       *   accessTokenExpiresAt: 1800000000000
       * }
       */
      jwt({ token, account }) {
        // Cognito account data is only available during sign-in.
        if (!account) {
          // Keep the existing session data on subsequent requests.
          return token;
        }

        if (!account.access_token || !account.expires_at) {
          throw new Error('Missing Cognito access token or expiration time.');
        }

        // Store only the data needed by StoryVerse in the encrypted session.
        return {
          sub: token.sub,
          email: token.email,
          accessToken: account.access_token,
          // Cognito provides the expiration time in Unix seconds.
          accessTokenExpiresAt: account.expires_at * 1000,
        };
      },

      /*
       * NextAuth calls this when the browser requests GET /api/auth/session.
       * The returned object is available to Client Components via useSession().
       *
       * Example:
       * {
       *   user: { email: 'alice@example.com' },
       *   expires: '2027-01-15T08:00:00.000Z'
       * }
       */
      session({ token }) {
        const cognitoSession = getActiveCognitoSession(token);

        // NextAuth v4 clears the session cookie when this callback throws.
        if (!cognitoSession) {
          throw new Error('Cognito session is missing or expired.');
        }

        // Expose only the data needed by the browser.
        return {
          user: {
            email: token.email,
          },
          // The session must expire when the Cognito access token expires.
          expires: new Date(cognitoSession.accessTokenExpiresAt).toISOString(),
        };
      },
    },
  };
}
