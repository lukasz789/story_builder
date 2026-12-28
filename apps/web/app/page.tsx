import AuthControls from './AuthControls';

// https://nextjs.org/docs/app/guides/caching-without-cache-components

async function isBackendHealthy(apiUrl: string): Promise<boolean> {
  try {
    const healthUrl = new URL('/health', apiUrl);
    const response = await fetch(healthUrl);

    if (!response.ok) {
      return false;
    }

    const health: { status?: unknown } | null = await response.json();
    return health?.status === 'ok';
  } catch {
    return false;
  }
}

export default async function HomePage() {
  const apiUrl = process.env.API_URL?.trim();
  const backendHealthy = apiUrl ? await isBackendHealthy(apiUrl) : undefined;

  return (
    <main>
      <h1>StoryVerse</h1>
      <AuthControls />

      {backendHealthy !== undefined && (
        <p>
          {backendHealthy ? 'Backend check passed.' : 'Backend check failed.'}
        </p>
      )}
    </main>
  );
}
