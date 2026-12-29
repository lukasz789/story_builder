import 'server-only';

import { getServerSession } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import { z } from 'zod';

export class AuthenticationRequiredError extends Error {}

const cognitoSessionSchema = z.object({
  accessToken: z.string().min(1),
  accessTokenExpiresAt: z.int().positive(),
});

export function getActiveCognitoSession(token: JWT | null) {
  const result = cognitoSessionSchema.safeParse(token);

  // Missing, malformed or expired tokens require a new sign-in.
  if (!result.success || result.data.accessTokenExpiresAt <= Date.now()) {
    return null;
  }

  return result.data;
}

/*
 * getServerSession() reads and decrypts the session COOKIE from the current
 * Next.js request, so no user ID or request argument is needed.
 */
export async function requireAccessToken(): Promise<string> {
  if (!process.env.NEXTAUTH_SECRET?.trim()) {
    throw new Error('Missing NEXTAUTH_SECRET.');
  }

  const cognitoSession = await getServerSession({
    session: {
      strategy: 'jwt',
    },

    callbacks: {
      // This callback is used exclusively by this server-side call.
      // The public session endpoint never receives the access token.
      session({ token }) {
        return getActiveCognitoSession(token);
      },
    },
  });

  if (!cognitoSession) {
    throw new AuthenticationRequiredError('Authentication required.');
  }

  return cognitoSession.accessToken;
}
