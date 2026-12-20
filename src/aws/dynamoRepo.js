// DynamoDB storage. Not used locally and not yet run against AWS.
// The AWS SDK v3 ships with the Lambda Node.js runtime. Table key: id (string).
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

export function createDynamoRepo(TableName) {
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });
  return {
    // Atomic in DynamoDB, so the limit holds across several Lambdas. These items have no "done", so scans skip them.
    async claim(key, max, until) {
      try {
        await db.send(new UpdateCommand({
          TableName, Key: { id: key },
          UpdateExpression: 'ADD used :one SET #t = :ttl',
          ConditionExpression: 'attribute_not_exists(used) OR used < :max',
          ExpressionAttributeNames: { '#t': 'ttl' },
          ExpressionAttributeValues: { ':one': 1, ':max': max, ':ttl': Math.floor(until / 1000) },
        }));
        return true;
      } catch (error) {
        if (error.name === 'ConditionalCheckFailedException') return false;
        throw error;
      }
    },
    async get(id) { return (await db.send(new GetCommand({ TableName, Key: { id } }))).Item ?? null; },
    async save(trip) { // DynamoDB deletes the item itself after this time (seconds).
      const ttl = Math.floor((trip.keepUntil ?? trip.createdAt + 2 * 24 * 3600 * 1000) / 1000);
      await db.send(new PutCommand({ TableName, Item: { ...trip, ttl } })); },
    async listActive() {
      // A scan is fine for a prototype; add an index on "done" if trips grow.
      const items = [];
      let ExclusiveStartKey;
      do {
        const page = await db.send(new ScanCommand({
          TableName, ExclusiveStartKey,
          FilterExpression: '#d = :f',
          ExpressionAttributeNames: { '#d': 'done' },
          ExpressionAttributeValues: { ':f': false },
        }));
        items.push(...page.Items);
        ExclusiveStartKey = page.LastEvaluatedKey;
      } while (ExclusiveStartKey);
      return items;
    },
  };
}
