// Lambda の入口（FR1、FR1.1、FR4.3、FR5、NFR2.1、NFR3.9、NFR4.3、NFR4.4、NFR5.2）
// 1周目の Express のアプリを、S3 と DynamoDB の置き場で作り、@codegenie/serverless-express で包む。
// API Gateway HTTP API（ペイロード 2.0）のイベントを受けて、Express の返事を返す。
//
// 環境変数:
//   EVENT_KEY_PARAM  鍵の SSM パラメータの名前（値ではない）
//   PUBLIC_BASE_URL  QR と URL の元（https://photo.ntalab.foo）
//   PHOTOS_BUCKET    写真の S3 の名前
//   TABLE_NAME       記録と番号の DynamoDB の表
//
// 鍵は起動したときに一度だけ SSM から読み、メモリに持つ。鍵の値はログにも返事にも出さない。
// AWS のクライアントは createHandler の引数で差し替えられる（テストでは AWS につながない）。
import serverlessExpress from '@codegenie/serverless-express';
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';
import { S3Client } from '@aws-sdk/client-s3';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
import { createApp } from './app.js';
import { createAwsStore } from './aws-store.js';

const STARTUP_FAILED = {
  statusCode: 500,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: JSON.stringify({ error: 'サーバーで問題が起きました。もう一度ためしてね' }),
};

class StartupError extends Error {}

function requireEnv(env, name) {
  const value = env[name];
  if (!value) throw new StartupError(`環境変数 ${name} がありません`);
  return value;
}

// 1周目の server/index.js と同じ確かめ（16文字以上、英数字と - _）。理由の文には鍵の値を入れない
export function validateEventKey(value) {
  if (typeof value !== 'string' || value.length === 0) throw new StartupError('鍵のパラメータが空です');
  if (value.length < 16) throw new StartupError('鍵が短すぎます（16文字以上にしてください）');
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new StartupError('鍵には英数字と - _ だけを使ってください');
  return value;
}

export function createHandler({ ssm, ddb, s3, env = process.env, logger = console, configDir }) {
  if (!ssm || !ddb || !s3) throw new Error('createHandler: ssm、ddb、s3 のクライアントが必要です');
  let ready = null;

  async function loadEventKey() {
    const out = await ssm.send(new GetParameterCommand({
      Name: requireEnv(env, 'EVENT_KEY_PARAM'),
      WithDecryption: true,
    }));
    return validateEventKey(out?.Parameter?.Value);
  }

  async function start() {
    const eventKey = await loadEventKey();
    const table = requireEnv(env, 'TABLE_NAME');
    const store = createAwsStore({ s3, ddb, bucket: requireEnv(env, 'PHOTOS_BUCKET'), table, logger });
    const app = await createApp({
      eventKey,
      store,
      configDir,
      publicBaseUrl: env.PUBLIC_BASE_URL,
      // /api/healthz：鍵を読めて起動できたうえで、数え上げの項目を1回読めること（中身は返さない）
      healthCheck: async () => {
        await ddb.send(new GetCommand({ TableName: table, Key: { pk: 'counter', sk: 0 }, ConsistentRead: true }));
      },
    });
    return serverlessExpress({
      app,
      // 写真（image/jpeg）は base64 にして isBase64Encoded: true で返す。API Gateway がバイナリに戻す
      binarySettings: { contentTypes: ['image/*'] },
      logSettings: { level: 'error' },
    });
  }

  return async function handler(event, context = {}) {
    let proxy;
    try {
      ready ??= start();
      proxy = await ready;
    } catch (err) {
      // 起動できなかった。次の呼び出しでもう一度ためす（SSM の一時的な失敗など）
      ready = null;
      logger.error(`[${new Date().toISOString()}] 起動できません: ${err?.name || 'Error'}: ${err?.message || err}`);
      return STARTUP_FAILED;
    }
    return proxy(event, context);
  };
}

let defaultHandler;

export async function handler(event, context) {
  defaultHandler ??= createHandler({
    ssm: new SSMClient({}),
    ddb: DynamoDBDocumentClient.from(new DynamoDBClient({})),
    s3: new S3Client({}),
  });
  return defaultHandler(event, context);
}
