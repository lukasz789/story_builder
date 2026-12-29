export function readCursor(request: Request) {
  const { searchParams } = new URL(request.url);

  if (searchParams.size === 0) {
    return { valid: true, cursor: undefined } as const;
  }

  // Reject unknown or repeated query parameters.
  if (searchParams.size !== 1 || !searchParams.has('cursor')) {
    return { valid: false } as const;
  }

  return {
    valid: true,
    cursor: searchParams.get('cursor') ?? undefined,
  } as const;
}
