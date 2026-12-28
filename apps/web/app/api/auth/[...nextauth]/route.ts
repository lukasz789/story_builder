import NextAuth from 'next-auth';
import type { NextRequest } from 'next/server';

import { getAuthOptions } from '../../../../lib/auth/authOptions';

// Next.js reads this exported configuration at build time to determine
// which runtime executes this route.
export const runtime = 'nodejs';

/*
 * Next.js provides dynamic route parameters as a Promise.
 * The [...nextauth] catch-all route captures all path segments
 * after /api/auth/ as an array.
 *
 * Example for POST /api/auth/signin/cognito:
 * {
 *   nextauth: ['signin', 'cognito']
 * }
 */
type AuthRouteContext = {
  params: Promise<{ nextauth: string[] }>;
};

async function handleAuthRequest(
  request: NextRequest,
  context: AuthRouteContext,
) {
  const { nextauth } = await context.params;

  /*
   * The first segment identifies the authentication action.
   * getAuthOptions() uses it to determine whether the Cognito client secret is needed.
   *
   * ['session']             -> 'session'  (secret not required)
   * ['callback', 'cognito'] -> 'callback' (secret required)
   */
  const [action] = nextauth;

  const authOptions = await getAuthOptions(action);

  return NextAuth(request, context, authOptions);
}

export { handleAuthRequest as GET, handleAuthRequest as POST };
