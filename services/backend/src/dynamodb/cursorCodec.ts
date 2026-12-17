import { Buffer } from 'node:buffer';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';

/*
------------------------------------------------------------------------------
Cursor schemas and configuration
------------------------------------------------------------------------------
*/

const encodedCursorSchema = z.string().min(1).max(512);
const payloadSchema = z.record(z.string(), z.unknown());

type CursorScope =
  | { query: 'feed' }
  | { query: 'author'; authorId: string }
  | { query: 'children'; storyId: string; parentChapterId: string }
  | { query: 'jobs'; ownerId: string };

type CursorConfig<Position> = {
  scope: CursorScope;
  schema: z.ZodType<Position>;
  fromKey: (key: Record<string, unknown>) => Position;
  toKey: (position: Position) => Record<string, string>;
};

/*
------------------------------------------------------------------------------
Reading the cursor payload
------------------------------------------------------------------------------

Converts a Base64URL string into a JSON object.
*/

function readPayload(encoded: string) {
  const token = encodedCursorSchema.parse(encoded);
  const bytes = Buffer.from(token, 'base64url');

  let payload: unknown;
  try {
    payload = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new Error('Invalid cursor JSON.');
  }

  // JSON.parse() accepts null and arrays. A cursor payload must be a JSON object.
  return payloadSchema.parse(payload);
}

/*
------------------------------------------------------------------------------
Cursor encoding and decoding
------------------------------------------------------------------------------

Feed example

  scope    = { query: 'feed' }
  header   = { version: 1, ...scope }
  position = { storyId, publishedAt }
  payload  = { ...header, ...position }

The position holds the ID and timestamp of the last item DynamoDB evaluated.
The next page starts after that item.

encode()   LastEvaluatedKey → position → payload → Base64URL
decode()   Base64URL → payload → position → ExclusiveStartKey
*/

export function createCursor<Position extends object>(
  config: CursorConfig<Position>,
) {
  const { scope, schema, fromKey, toKey } = config;
  // versioning allows us to change the cursor format in the future
  const header = { version: 1, ...scope };

  // If DynamoDB omits LastEvaluatedKey, this is the last page.
  function encode(lastEvaluatedKey?: Record<string, unknown>) {
    if (lastEvaluatedKey === undefined) {
      return null;
    }

    const position = schema.parse(fromKey(lastEvaluatedKey));

    // Feed example
    //
    // fromKey() needs only { feedSk } to extract the story ID and date.
    // However, DynamoDB should return { pk, sk, feedPk, feedSk }.
    //
    // Rebuild the expected key and compare it with the original one
    // to detect missing or incorrect fields.
    if (!isDeepStrictEqual(toKey(position), lastEvaluatedKey)) {
      throw new Error('Invalid LastEvaluatedKey.');
    }

    const json = JSON.stringify({ ...header, ...position });
    return encodedCursorSchema.parse(Buffer.from(json).toString('base64url'));
  }

  // Returns the ExclusiveStartKey for DynamoDB. The first page has no cursor.
  function decode(encoded?: string) {
    if (encoded === undefined) {
      return undefined;
    }

    const payload = readPayload(encoded);

    // Header fields vary depending on the query.
    // Validate each field and remove it before validating the position.
    //
    // Author example
    // Before  { version, query, authorId, storyId, publishedAt }
    // After   { storyId, publishedAt }
    for (const [field, expected] of Object.entries(header)) {
      if (payload[field] !== expected) {
        throw new Error('Cursor does not match the requested list.');
      }

      delete payload[field];
    }

    return toKey(schema.parse(payload));
  }

  return { encode, decode };
}
