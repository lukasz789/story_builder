'use client';

import { SessionProvider, signIn, signOut, useSession } from 'next-auth/react';
import { useEffect, useState } from 'react';

function useSessionExpired(expiresAt?: string) {
  const [reachedDeadline, setReachedDeadline] = useState<string>();

  // Update the UI when the access token expires, even if the page stays open.
  useEffect(() => {
    if (!expiresAt) {
      return;
    }

    const remainingTimeMs = Date.parse(expiresAt) - Date.now();

    // Trigger a re-render when the current session expires
    const timeoutId = window.setTimeout(() => {
      setReachedDeadline(expiresAt);
    }, remainingTimeMs);

    // Cancel the previous timer when the session changes or the component unmounts (cleanup function)
    return () => window.clearTimeout(timeoutId);
  }, [expiresAt]);

  return expiresAt !== undefined && expiresAt === reachedDeadline;
}

function AuthButtons() {
  /*
   * useSession() provides the current authentication status and session data.
   *
   * Initial request in progress:
   * { status: 'loading', data: undefined }
   *
   * User signed out:
   * { status: 'unauthenticated', data: null }
   *
   * User signed in:
   * {
   *   status: 'authenticated',
   *   data: {
   *     user: { email: 'alice@example.com' },
   *     expires: '2027-01-01T12:00:00.000Z'
   *   }
   * }
   */
  const { data: session, status } = useSession();
  const isSessionExpired = useSessionExpired(session?.expires);

  if (status === 'loading') {
    return <p role='status'>Loading session...</p>;
  }

  if (!session || isSessionExpired) {
    return (
      <>
        {isSessionExpired && <p role='status'>Your session has expired.</p>}

        <button type='button' onClick={() => signIn('cognito')}>
          Continue with Google
        </button>
      </>
    );
  }

  return (
    <>
      <p>{session.user?.email}</p>

      <button
        type='button'
        onClick={() => signOut({ callbackUrl: '/api/auth/cognito-logout' })}
      >
        Sign out
      </button>
    </>
  );
}

/*
 * Without an initial session, SessionProvider automatically sends
 * a GET request to /api/auth/session when it mounts in the browser.
 *
 * The request is handled by app/api/auth/[...nextauth]/route.ts.
 * NextAuth reads the encrypted session cookie and uses the session
 * callback in authOptions.ts to determine which data to return.
 *
 * AuthButtons accesses the result through useSession().
 */
export default function AuthControls() {
  return (
    <SessionProvider>
      <AuthButtons />
    </SessionProvider>
  );
}
