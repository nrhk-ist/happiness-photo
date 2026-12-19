// AWS の置き場：写真の画像は S3、記録と番号は DynamoDB（FR2、FR2.1、FR6、NFR2.5、NFR3.5、NFR3.6）
// つなぎ口は手元の置き場（server/store.js）と同じ（すべて非同期）:
//   add({ team, score, image }) -> Promise<record>
//   list({ after })             -> Promise<record[]>  番号の小さい順
//   get(id)                     -> Promise<record | null>
//   readImage(record)           -> Promise<Buffer>
// 記録: { id, team, score, file, createdAt }（file は S3 のキー photos/<UUID>.jpg）
//
// Lambda は複数が同時に動くので、番号はメモリに持たず DynamoDB の1つの項目でだけ数える。
// 表の項目:
//   番号の数え上げ: pk="counter", sk=0, n=最後に使った番号
//   写真の記録:     pk="photo",   sk=番号, team, score, file, createdAt
// 数え上げと記録を1つのトランザクションで書くので、番号 N の記録が見えるときは、
// N より小さい番号の記録もすべて見える（after での取りこぼしが起きない）。
import { randomUUID } from 'node:crypto';
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { GetCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';

const COUNTER_KEY = { pk: 'counter', sk: 0 };
const PHOTO_PK = 'photo';
const KEY_PREFIX = 'photos/';
export const MAX_ATTEMPTS = 5;

// 番号の取り合いに負けた（同時に別の写真が先に番号を取った）ときの失敗か
export function isConditionFailure(err) {
  if (!err || err.name !== 'TransactionCanceledException') return false;
  const reasons = Array.isArray(err.CancellationReasons) ? err.CancellationReasons : [];
  return reasons.some((r) => r && (r.Code === 'ConditionalCheckFailed' || r.Code === 'TransactionConflict'));
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// 10〜50ミリ秒のばらつき
const defaultBackoff = () => 10 + Math.random() * 40;

function toRecord(item) {
  return { id: item.sk, team: item.team, score: item.score, file: item.file, createdAt: item.createdAt };
}

export function createAwsStore({
  s3,
  ddb,
  bucket,
  table,
  randomId = randomUUID,
  sleep = defaultSleep,
  backoff = defaultBackoff,
  now = () => new Date(),
  logger = console,
}) {
  if (!s3 || !ddb) throw new Error('createAwsStore: s3 と ddb のクライアントが必要です');
  if (!bucket) throw new Error('createAwsStore: 写真の S3 の名前（PHOTOS_BUCKET）がありません');
  if (!table) throw new Error('createAwsStore: DynamoDB の表の名前（TABLE_NAME）がありません');

  async function readCounter() {
    const out = await ddb.send(new GetCommand({ TableName: table, Key: COUNTER_KEY, ConsistentRead: true }));
    return out.Item ? { exists: true, n: Number(out.Item.n) } : { exists: false, n: 0 };
  }

  function claimNumber(counter, record) {
    // 数え上げを n+1 にする（条件：今も n であること。初回はまだないこと）
    const bump = counter.exists
      ? {
        Put: {
          TableName: table,
          Item: { ...COUNTER_KEY, n: record.id },
          ConditionExpression: '#n = :n',
          ExpressionAttributeNames: { '#n': 'n' },
          ExpressionAttributeValues: { ':n': counter.n },
        },
      }
      : {
        Put: {
          TableName: table,
          Item: { ...COUNTER_KEY, n: record.id },
          ConditionExpression: 'attribute_not_exists(pk)',
        },
      };
    // 番号 n+1 の記録を書く（条件：まだないこと）
    const put = {
      Put: {
        TableName: table,
        Item: {
          pk: PHOTO_PK,
          sk: record.id,
          team: record.team,
          score: record.score,
          file: record.file,
          createdAt: record.createdAt,
        },
        ConditionExpression: 'attribute_not_exists(pk)',
      },
    };
    return ddb.send(new TransactWriteCommand({ TransactItems: [bump, put] }));
  }

  async function add({ team, score, image }) {
    if (!Buffer.isBuffer(image)) throw new Error('add: image は Buffer である必要があります');
    if (!Number.isInteger(team) || !Number.isInteger(score)) throw new Error('add: team と score は整数にしてください');

    // 1. 画像を最終の名前で S3 に書く（あとで名前を変えたり移したりはしない）
    const file = `${KEY_PREFIX}${randomId()}.jpg`;
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: file, Body: image, ContentType: 'image/jpeg' }));

    try {
      const createdAt = now().toISOString();
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        // 2. 数え上げを強い整合で読む
        const counter = await readCounter();
        const record = { id: counter.n + 1, team, score, file, createdAt };
        try {
          // 3. 数え上げと記録を1つのトランザクションで書く
          await claimNumber(counter, record);
          return record;
        } catch (err) {
          if (!isConditionFailure(err)) throw err;
          // 4. 取り合いに負けたら、少し待って読み直す
          if (attempt < MAX_ATTEMPTS) await sleep(backoff());
        }
      }
      throw new Error(`番号を決められませんでした（${MAX_ATTEMPTS} 回とも、ほかの写真と取り合いになりました）`);
    } catch (err) {
      // 5. 記録に残せなかった画像は消してから、呼び出し元にエラーを返す
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: file }));
      } catch (cleanupErr) {
        logger.error(`画像の後片付けに失敗 (${file}):`, cleanupErr?.name || cleanupErr);
      }
      throw err;
    }
  }

  async function list({ after } = {}) {
    const afterId = Number.isInteger(after) && after > 0 ? after : 0;
    const records = [];
    let startKey;
    do {
      const out = await ddb.send(new QueryCommand({
        TableName: table,
        KeyConditionExpression: 'pk = :pk AND sk > :after',
        ExpressionAttributeValues: { ':pk': PHOTO_PK, ':after': afterId },
        ConsistentRead: true,
        ScanIndexForward: true,
        ...(startKey ? { ExclusiveStartKey: startKey } : {}),
      }));
      for (const item of out.Items || []) records.push(toRecord(item));
      // ページが分かれたら続きも読む
      startKey = out.LastEvaluatedKey;
    } while (startKey);
    return records;
  }

  async function get(id) {
    if (!Number.isInteger(id) || id < 1) return null;
    const out = await ddb.send(new GetCommand({ TableName: table, Key: { pk: PHOTO_PK, sk: id }, ConsistentRead: true }));
    return out.Item ? toRecord(out.Item) : null;
  }

  async function readImage(record) {
    const key = record?.file;
    if (typeof key !== 'string' || !key.startsWith(KEY_PREFIX) || key.includes('..')) {
      throw new Error('readImage: 記録の画像の場所が正しくありません');
    }
    const out = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!out.Body || typeof out.Body.transformToByteArray !== 'function') {
      throw new Error(`readImage: S3 から画像を読めませんでした (${key})`);
    }
    return Buffer.from(await out.Body.transformToByteArray());
  }

  return { add, list, get, readImage };
}
