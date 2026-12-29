import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getApiOriginSecret } from '@storyverse/shared-utils/apiOriginSecret';
import { isValidApiOriginSecret } from '../apiOriginSecret.js';

// Keep the actual format validation and mock only secret retrieval.
vi.mock(
  import('@storyverse/shared-utils/apiOriginSecret'),
  async (importOriginal) => ({
    ...(await importOriginal()),
    getApiOriginSecret: vi.fn(),
  }),
);

const getSecret = vi.mocked(getApiOriginSecret);

const secret = 'A'.repeat(64);
const incorrectSecret = 'B'.repeat(64);

describe('isValidApiOriginSecret', () => {
  beforeEach(() => {
    getSecret.mockReset();
    getSecret.mockResolvedValue(secret);
  });

  it('accepts the correct origin secret', async () => {
    expect(await isValidApiOriginSecret(secret)).toBe(true);
  });

  it('rejects an incorrect secret of the same length', async () => {
    expect(await isValidApiOriginSecret(incorrectSecret)).toBe(false);
  });

  it.each([
    ['missing', undefined],
    ['invalid format', 'invalid'],
    ['duplicate headers', `${secret},${secret}`],
  ])('rejects %s input without retrieving the secret', async (_, value) => {
    expect(await isValidApiOriginSecret(value)).toBe(false);
    expect(getSecret).not.toHaveBeenCalled();
  });

  it('propagates secret retrieval failures', async () => {
    getSecret.mockRejectedValueOnce(new Error('Service unavailable'));

    await expect(isValidApiOriginSecret(secret)).rejects.toThrow(
      'Service unavailable',
    );
  });
});
