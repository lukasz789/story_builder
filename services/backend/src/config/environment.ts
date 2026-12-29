export function getStoriesTableName() {
  const tableName = process.env.STORIES_TABLE_NAME?.trim();

  if (!tableName) {
    throw new Error('Missing STORIES_TABLE_NAME.');
  }

  return tableName;
}

export function getApiOriginSecretArn() {
  const secretArn = process.env.API_ORIGIN_SECRET_ARN?.trim();

  if (!secretArn) {
    throw new Error('Missing API_ORIGIN_SECRET_ARN.');
  }

  return secretArn;
}
