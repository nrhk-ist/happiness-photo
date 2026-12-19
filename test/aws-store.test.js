import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { createAwsStore, MAX_ATTEMPTS } from '../server/aws-store.js';
import { createMockS3, createMockDynamo, awsError } from './helpers/aws-mocks.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
const BUCKET = 'photos-bucket';
const TABLE = 'photos-table';

const conflict = () => awsError('TransactionCanceledException', 'Transaction cancelled', {
  CancellationReasons: [{ Code: 'ConditionalCheckFailed' }, { Code: 'None' }],
});

function setup({ s3 = createMockS3(), ddb = createMockDynamo() } = {}) {
  const sleeps = [];
  const logs = [];
  let n = 0;
  const store = createAwsStore({
    s3,
    ddb,
    bucket: BUCKET,
    table: TABLE,
    randomId: () => `uuid-${++n}-${Math.random().toString(16).slice(2, 8)}`,
    sleep: async (ms) => { sleeps.push(ms); await new Promise((r) => setImmediate(r)); },
    logger: { error: (...args) => logs.push(args.join(' ')) },
  });
  return { store, s3, ddb, sleeps, logs };
}

const photoItems = (ddb) => [...ddb.items.values()].filter((it) => it.pk === 'photo');

test('FR2: 1枚を受け付けると、画像は S3 の photos/ に、記録と番号は DynamoDB に残る', async () => {
  const { store, s3, ddb } = setup();
  const record = await store.add({ team: 2, score: 87, image: JPEG });

  assert.equal(record.id, 1);
  assert.equal(record.team, 2);
  assert.equal(record.score, 87);
  assert.match(record.file, /^photos\/uuid-1-[0-9a-f]+\.jpg$/);
  assert.ok(!Number.isNaN(Date.parse(record.createdAt)));
  assert.deepEqual(s3.objects.get(`${BUCKET}/${record.file}`), JPEG);
  assert.deepEqual(ddb.items.get('counter#0'), { pk: 'counter', sk: 0, n: 1 });
  assert.deepEqual(ddb.items.get('photo#1'), {
    pk: 'photo', sk: 1, team: 2, score: 87, file: record.file, createdAt: record.createdAt,
  });
  // 数え上げは強い整合で読む
  assert.ok(ddb.calls.filter((c) => c.input.Key?.pk === 'counter').every((c) => c.input.ConsistentRead === true));
});

test('FR2.1: 番号は 1 から順に付く', async () => {
  const { store } = setup();
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await store.add({ team: 1, score: i, image: JPEG })).id);
  assert.deepEqual(ids, [1, 2, 3]);
});

test('FR4, NFR2.5: after を付けると、それより新しい記録だけが番号の小さい順に返る', async () => {
  const { store, ddb } = setup();
  for (let i = 0; i < 3; i++) await store.add({ team: i + 1, score: i * 10, image: JPEG });
  assert.deepEqual((await store.list({ after: 1 })).map((r) => r.id), [2, 3]);
  assert.deepEqual(await store.list({ after: 3 }), []);
  assert.deepEqual((await store.list()).map((r) => r.id), [1, 2, 3]);
  const query = ddb.calls.find((c) => c.input.KeyConditionExpression);
  assert.equal(query.input.ConsistentRead, true);
  assert.equal(query.input.ScanIndexForward, true);
});

test('get は番号で記録を返し、readImage は S3 から元の画像を読む。ないものや場所の正しくない記録は返さない', async () => {
  const { store } = setup();
  const saved = await store.add({ team: 3, score: 64, image: JPEG });
  const record = await store.get(saved.id);
  assert.deepEqual(record, saved);
  assert.deepEqual(await store.readImage(record), JPEG);

  assert.equal(await store.get(99), null);
  assert.equal(await store.get(0), null);
  assert.equal(await store.get(1.5), null);
  await assert.rejects(store.readImage({ id: 1, file: 'other/x.jpg' }), /画像の場所が正しくありません/);
  await assert.rejects(store.readImage({ id: 1, file: 'photos/../x.jpg' }), /画像の場所が正しくありません/);
  await assert.rejects(store.readImage({ id: 1, file: 'photos/none.jpg' }), { name: 'NoSuchKey' });
});

test('NFR3.6: 2つの置き場（別の Lambda のつもり）が同じ S3 と DynamoDB を共有して4枚を同時に送っても、4枚とも残り番号が重ならない', async () => {
  const s3 = createMockS3();
  const ddb = createMockDynamo();
  const a = setup({ s3, ddb });
  const b = setup({ s3, ddb });

  const results = await Promise.all([
    a.store.add({ team: 1, score: 10, image: JPEG }),
    b.store.add({ team: 2, score: 20, image: JPEG }),
    a.store.add({ team: 3, score: 30, image: JPEG }),
    b.store.add({ team: 4, score: 40, image: JPEG }),
  ]);

  assert.deepEqual(results.map((r) => r.id).sort(), [1, 2, 3, 4]);
  assert.equal(photoItems(ddb).length, 4);
  assert.equal(ddb.items.get('counter#0').n, 4);
  assert.equal(new Set(results.map((r) => r.file)).size, 4);
  for (const r of results) assert.ok(s3.objects.has(`${BUCKET}/${r.file}`));
  // 取り合いが起きて、やり直しが使われている
  assert.ok(a.sleeps.length + b.sleeps.length > 0);

  // 片方で書いたものが、もう片方の一覧に出る
  const fromA = await a.store.list({ after: 0 });
  const fromB = await b.store.list({ after: 0 });
  assert.deepEqual(fromA.map((r) => r.id), [1, 2, 3, 4]);
  assert.deepEqual(fromB, fromA);
  assert.deepEqual(fromB.map((r) => r.team).sort(), [1, 2, 3, 4]);
});

test('NFR3.6: 番号の取り合いに負けたら、少し待って読み直し、成功する', async () => {
  const { store, ddb, sleeps } = setup();
  ddb.failNext(2, conflict, TransactWriteCommand);
  const record = await store.add({ team: 1, score: 50, image: JPEG });
  assert.equal(record.id, 1);
  assert.equal(sleeps.length, 2);
  for (const ms of sleeps) assert.ok(ms >= 10 && ms <= 50, `待ち時間 ${ms}`);
  assert.equal(ddb.calls.filter((c) => c instanceof TransactWriteCommand).length, 3);
});

test(`NFR3.11: ${MAX_ATTEMPTS} 回とも取り合いに負けたら、画像を消してエラーにする（後片付けに失敗してもログに書いて元のエラーを返す）`, async () => {
  const { store, s3, ddb, logs } = setup();
  ddb.failNext(MAX_ATTEMPTS, conflict, TransactWriteCommand);
  await assert.rejects(store.add({ team: 1, score: 50, image: JPEG }), /番号を決められませんでした/);
  assert.equal(s3.objects.size, 0);
  assert.equal(photoItems(ddb).length, 0);
  assert.equal(ddb.calls.filter((c) => c instanceof TransactWriteCommand).length, MAX_ATTEMPTS);
  const deletes = s3.calls.filter((c) => c instanceof DeleteObjectCommand);
  assert.equal(deletes.length, 1);

  // 後片付けの削除が失敗しても、元のエラーを返し、ログに残す
  ddb.failNext(MAX_ATTEMPTS, conflict, TransactWriteCommand);
  s3.failNext(1, () => awsError('ServiceUnavailable', 'down'), DeleteObjectCommand);
  await assert.rejects(store.add({ team: 1, score: 50, image: JPEG }), /番号を決められませんでした/);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /画像の後片付けに失敗/);
});

test('DynamoDB が条件以外の理由で失敗したら、やり直さずに画像を消してエラーにする', async () => {
  const { store, s3, ddb, sleeps } = setup();
  ddb.failNext(1, () => awsError('ProvisionedThroughputExceededException', 'slow down'), TransactWriteCommand);
  await assert.rejects(store.add({ team: 1, score: 50, image: JPEG }), { name: 'ProvisionedThroughputExceededException' });
  assert.equal(s3.objects.size, 0);
  assert.equal(sleeps.length, 0);
  assert.equal(ddb.calls.filter((c) => c instanceof TransactWriteCommand).length, 1);

  // 入力が正しくなければ、S3 にも書かない
  await assert.rejects(store.add({ team: 1, score: 50, image: 'not-a-buffer' }), /Buffer/);
  await assert.rejects(store.add({ team: '1', score: 50, image: JPEG }), /整数/);
  assert.equal(s3.calls.filter((c) => c.constructor.name === 'PutObjectCommand').length, 1);
});

test('NFR2.5: 一覧の問い合わせがページに分かれても、続きを読んで全部返す', async () => {
  const ddb = createMockDynamo({ pageSize: 2 });
  const { store } = setup({ ddb });
  for (let i = 0; i < 5; i++) await store.add({ team: 1, score: i, image: JPEG });
  assert.deepEqual((await store.list({ after: 0 })).map((r) => r.id), [1, 2, 3, 4, 5]);
  assert.deepEqual((await store.list({ after: 1 })).map((r) => r.id), [2, 3, 4, 5]);
  const queries = ddb.calls.filter((c) => c.input.KeyConditionExpression);
  assert.ok(queries.some((q) => q.input.ExclusiveStartKey), '続きのページを読んでいる');
});
