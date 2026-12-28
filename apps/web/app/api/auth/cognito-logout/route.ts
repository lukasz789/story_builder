import { redirect } from 'next/navigation';
import { z } from 'zod';

const httpsUrl = z.url({ protocol: /^https$/ });

const localHttpUrl = z.url({
  protocol: /^http$/,
  hostname: /^localhost$/,
});

// Allow HTTP on localhost only during development.
const frontendUrl =
  process.env.NODE_ENV === 'development' ? httpsUrl.or(localHttpUrl) : httpsUrl;

const cognitoLogoutConfigSchema = z.object({
  COGNITO_DOMAIN_URL: httpsUrl,
  COGNITO_CLIENT_ID: z.string().trim().min(1),
  NEXTAUTH_URL: frontendUrl,
});

// NextAuth redirects the browser here after signOut() clears the StoryVerse session.
// Cognito maintains a separate session that must also be closed.
export function GET() {
  const result = cognitoLogoutConfigSchema.safeParse(process.env);

  // The local NextAuth session has already been cleared.
  if (!result.success) {
    console.error('Cognito logout configuration is missing or invalid.');
    redirect('/');
  }

  const config = result.data;
  const logoutUrl = new URL('/logout', config.COGNITO_DOMAIN_URL);

  logoutUrl.searchParams.set('client_id', config.COGNITO_CLIENT_ID);

  // Return to the homepage after logout. This URL must match the one configured in CDK.
  logoutUrl.searchParams.set(
    'logout_uri',
    new URL('/', config.NEXTAUTH_URL).href,
  );

  // The browser must visit Cognito's domain so Cognito can clear its session cookie.
  redirect(logoutUrl.href);
}
