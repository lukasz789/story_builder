import { isValidApiOriginSecret } from './internal/apiOriginSecret.js';

/*
Relevant part of the HTTP API Gateway v2 event.

Example:
{
  headers: {
    'x-origin-secret': '<origin_secret>',
  },
  requestContext: {
    http: {
      method: 'POST',
    },
    authorizer: {
      jwt: {
        claims: {
          sub: 'example-user-id',
          token_use: 'access',
          scope: 'openid email storyverse/generate',
        },
      },
    },
  },
}
*/
type PrivateApiEvent = {
  headers?: Record<string, string | undefined>;
  requestContext?: {
    http?: {
      method?: string;
    };
    authorizer?: {
      jwt?: {
        claims?: Record<string, unknown>;
      };
    };
  };
};

type AuthorizationResult =
  | { authorized: true; ownerId: string }
  | { authorized: false; statusCode: 401 | 403 | 503 };

export async function authorizePrivateRequest(
  event: PrivateApiEvent,
): Promise<AuthorizationResult> {
  // API Gateway's JWT authorizer rejects expired tokens and tokens
  // with invalid signatures before invoking this Lambda.
  // It passes the verified claims in requestContext.authorizer.jwt,
  // so we don't need to decode or verify the JWT again.
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  const ownerId = claims?.sub;

  if (
    claims?.token_use !== 'access' ||
    typeof ownerId !== 'string' ||
    !ownerId.trim()
  ) {
    return { authorized: false, statusCode: 401 };
  }

  const method = event.requestContext?.http?.method;

  if (method === 'POST') {
    // All private POST endpoints currently require generation permission.
    const scope = claims.scope;

    if (
      typeof scope !== 'string' ||
      !scope.split(' ').includes('storyverse/generate')
    ) {
      return { authorized: false, statusCode: 403 };
    }
  } else if (method !== 'GET') {
    return { authorized: false, statusCode: 403 };
  }

  try {
    const originSecret = event.headers?.['x-origin-secret'];

    if (!(await isValidApiOriginSecret(originSecret))) {
      return { authorized: false, statusCode: 403 };
    }

    return { authorized: true, ownerId };
  } catch {
    return { authorized: false, statusCode: 503 };
  }
}
