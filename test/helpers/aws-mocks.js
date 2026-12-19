// テスト用の AWS の差し替え（メモリの上で動く。AWS にもネットワークにもつながない。NFR5.2）
// どれも本物のクライアントと同じく send(command) を持ち、読み書きの前に await を挟む
// （同時の取り合いを再現するため）。2つの置き場（別の Lambda のつもり）が同じ差し替えを共有できる。
import { GetParameterCommand } from '@aws-sdk/client-ssm';
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { GetCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';

export const TEST_KEY = 'test-key-0123456789abcdef';

export function awsError(name, message, extra = {}) {
  const err = new Error(message);
  err.name = name;
  Object.assign(err, extra);
  return err;
}

// 「次の N 回は失敗する」設定。only を渡すと、そのコマンドのときだけ失敗させる
export function makeFailures() {
  const queue = [];
  return {
    failNext(times, makeError, only) {
      for (let i = 0; i < times; i++) queue.push({ makeError, only });
    },
    take(command) {
      const index = queue.findIndex((f) => !f.only || command instanceof f.only);
      if (index === -1) return null;
      const [f] = queue.splice(index, 1);
      return f.makeError();
    },
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

// SSM：GetParameterCommand に決めた値を返すか、決めたエラーを投げる
export function createMockSsm({ parameters = {} } = {}) {
  const failures = makeFailures();
  const calls = [];
  return {
    calls,
    failNext: failures.failNext,
    async send(command) {
      calls.push(command);
      await tick();
      if (!(command instanceof GetParameterCommand)) {
        throw new Error(`SSM の差し替え: 知らないコマンド ${command.constructor.name}`);
      }
      const failure = failures.take(command);
      if (failure) throw failure;
      const name = command.input.Name;
      if (!Object.hasOwn(parameters, name)) {
        throw awsError('ParameterNotFound', `パラメータがありません: ${name}`);
      }
      return { Parameter: { Name: name, Type: 'SecureString', Value: parameters[name] } };
    },
  };
}

// S3：Put / Get / Delete をメモリの Map に読み書きする
export function createMockS3() {
  const failures = makeFailures();
  const objects = new Map();
  const calls = [];
  return {
    calls,
    objects,
    failNext: failures.failNext,
    async send(command) {
      calls.push(command);
      await tick();
      const failure = failures.take(command);
      if (failure) throw failure;
      const { Bucket, Key } = command.input;
      const id = `${Bucket}/${Key}`;
      if (command instanceof PutObjectCommand) {
        objects.set(id, Buffer.from(command.input.Body));
        return {};
      }
      if (command instanceof GetObjectCommand) {
        if (!objects.has(id)) throw awsError('NoSuchKey', `ありません: ${Key}`);
        const bytes = new Uint8Array(objects.get(id));
        return { Body: { transformToByteArray: async () => bytes } };
      }
      if (command instanceof DeleteObjectCommand) {
        objects.delete(id);
        return {};
      }
      throw new Error(`S3 の差し替え: 知らないコマンド ${command.constructor.name}`);
    },
  };
}

// DynamoDB（@aws-sdk/lib-dynamodb の形）：項目を pk と sk で持つ。
// TransactWrite は、条件（attribute_not_exists、#n = :n）をすべて確かめてから全部を書き、
// 1つでも合わなければ何も書かずに TransactionCanceledException を投げる。
export function createMockDynamo({ pageSize = Infinity } = {}) {
  const failures = makeFailures();
  const items = new Map();
  const calls = [];
  const keyOf = (item) => `${item.pk}#${item.sk}`;

  function conditionHolds(put) {
    const expr = put.ConditionExpression;
    if (!expr) return true;
    const current = items.get(keyOf(put.Item));
    if (expr === 'attribute_not_exists(pk)') return current === undefined;
    const m = expr.match(/^(#\w+) = (:\w+)$/);
    if (m) {
      const attr = put.ExpressionAttributeNames[m[1]];
      return current !== undefined && current[attr] === put.ExpressionAttributeValues[m[2]];
    }
    throw new Error(`DynamoDB の差し替え: 知らない条件 ${expr}`);
  }

  return {
    calls,
    items,
    failNext: failures.failNext,
    async send(command) {
      calls.push(command);
      await tick();
      const failure = failures.take(command);
      if (failure) throw failure;
      if (command instanceof GetCommand) {
        const item = items.get(keyOf(command.input.Key));
        return { Item: item ? structuredClone(item) : undefined };
      }
      if (command instanceof QueryCommand) {
        const { ExpressionAttributeValues: v, ExclusiveStartKey: start, KeyConditionExpression: expr } = command.input;
        if (expr !== 'pk = :pk AND sk > :after') throw new Error(`DynamoDB の差し替え: 知らない問い合わせ ${expr}`);
        const all = [...items.values()]
          .filter((it) => it.pk === v[':pk'] && it.sk > v[':after'] && (!start || it.sk > start.sk))
          .sort((a, b) => a.sk - b.sk);
        const page = all.slice(0, pageSize);
        const more = all.length > page.length;
        return {
          Items: page.map((it) => structuredClone(it)),
          LastEvaluatedKey: more ? { pk: page.at(-1).pk, sk: page.at(-1).sk } : undefined,
        };
      }
      if (command instanceof TransactWriteCommand) {
        const puts = command.input.TransactItems.map((t) => t.Put);
        if (puts.some((p) => !p)) throw new Error('DynamoDB の差し替え: Put 以外のトランザクションは扱わない');
        // 条件の確かめと書き込みのあいだに await を挟まない（本物と同じく、まとめて1回で行う）
        const reasons = puts.map((p) => (conditionHolds(p) ? { Code: 'None' } : { Code: 'ConditionalCheckFailed' }));
        if (reasons.some((r) => r.Code !== 'None')) {
          throw awsError('TransactionCanceledException', 'Transaction cancelled', { CancellationReasons: reasons });
        }
        for (const p of puts) items.set(keyOf(p.Item), structuredClone(p.Item));
        return {};
      }
      throw new Error(`DynamoDB の差し替え: 知らないコマンド ${command.constructor.name}`);
    },
  };
}
