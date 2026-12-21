export function getStoriesTableName() {
  const tableName = process.env.STORIES_TABLE_NAME?.trim();

  if (!tableName) {
    throw new Error('Missing STORIES_TABLE_NAME.');
  }

  return tableName;
}
