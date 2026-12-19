// Express のアプリを作る（FR1、FR1.1、FR3.1、FR4、NFR1、NFR4）
// テストから鍵、保存先、設定の場所を渡せるように、関数として作る。
import express from 'express';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createStore } from './store.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const FACE_API_DIR = path.join(ROOT, 'node_modules', '@vladmandic', 'face-api');

// 元の画像は 4MB まで。base64 にすると約 5.6MB で、JSON 全体の上限 5.8MB と
// Lambda の本文の上限 6MB に収まる（NFR2.1、performance-design.md）
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const JSON_BODY_LIMIT = '5.8mb';
const TOO_LARGE_MESSAGE = '画像が大きすぎます（4MB まで）';
const JPEG_DATA_URL_PREFIX = 'data:image/jpeg;base64,';

// 鍵が違うときなどに返す 404。鍵が正しいかどうかは区別できないようにする。
class NotFound extends Error {}
class BadRequest extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

function keyMatches(expected, given) {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(given, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    throw new Error(`設定ファイルを読めませんでした (${file}): ${err.message}`, { cause: err });
  }
}

async function loadTeams(configDir) {
  const teams = await readJson(path.join(configDir, 'teams.json'));
  if (!Array.isArray(teams) || !teams.every((t) => Number.isInteger(t.id) && typeof t.name === 'string')) {
    throw new Error('config/teams.json の形が正しくありません（[{ id, name }] の配列にしてください）');
  }
  return teams;
}

async function loadGlow(configDir) {
  const glow = await readJson(path.join(configDir, 'glow.json'));
  if (!glow || !Array.isArray(glow.tiers)) {
    throw new Error('config/glow.json の形が正しくありません（{ "tiers": [...] } にしてください）');
  }
  return glow.tiers;
}

function parseIntStrict(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return NaN;
}

function decodeJpegDataUrl(image) {
  if (typeof image !== 'string' || !image.startsWith(JPEG_DATA_URL_PREFIX)) {
    throw new BadRequest('画像は JPEG の data URL で送ってください');
  }
  const base64 = image.slice(JPEG_DATA_URL_PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new BadRequest('画像のデータが正しくありません');
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new BadRequest(TOO_LARGE_MESSAGE);
  }
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new BadRequest('画像が JPEG ではありません');
  }
  return bytes;
}

// QR と URL の元。publicBaseUrl があればそれ（AWS では CloudFront と API Gateway を通るので、
// 受け取る Host が自分のドメインにならない）、なければ1周目どおり受け取った Host から作る
function baseUrl(req, publicBaseUrl) {
  if (publicBaseUrl) return publicBaseUrl;
  return `${req.protocol}://${req.get('host')}`;
}

function normalizePublicBaseUrl(value) {
  if (value === undefined || value === null || value === '') return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`PUBLIC_BASE_URL が URL の形ではありません: ${value}`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`PUBLIC_BASE_URL は http か https にしてください: ${value}`);
  }
  if (url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error(`PUBLIC_BASE_URL にはパスを付けないでください: ${value}`);
  }
  return url.origin;
}

// async の route のエラーを error ハンドラーへ渡す
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// store: 置き場（add / list / get / readImage。すべて非同期）。
//        渡されなければ1周目どおり手元の data/ に置く（createStore({ dataDir })）。
//        AWS では server/lambda.js が S3 と DynamoDB の置き場（server/aws-store.js）を渡す。
// publicBaseUrl: QR と URL の元（例 https://photo.ntalab.foo）。なければ受け取った Host から作る。
// healthCheck:   渡されたときだけ GET /api/healthz を足す（鍵なし。{"ok":true} だけを返す）。
export async function createApp({
  eventKey,
  dataDir,
  configDir = path.join(ROOT, 'config'),
  store: givenStore,
  publicBaseUrl: givenPublicBaseUrl,
  healthCheck,
}) {
  if (typeof eventKey !== 'string' || eventKey.length < 16) {
    throw new Error('EVENT_KEY は16文字以上にしてください');
  }
  if (healthCheck !== undefined && typeof healthCheck !== 'function') {
    throw new Error('healthCheck は関数にしてください');
  }
  const publicBaseUrl = normalizePublicBaseUrl(givenPublicBaseUrl);
  const store = givenStore || await createStore({ dataDir });
  const app = express();
  app.disable('x-powered-by');
  // ホスティング先の前段（HTTPS）の後ろで動いても、正しい URL を QR にするため
  app.set('trust proxy', true);

  // 家族の写真やデータを含まない、画面の部品だけを鍵なしで配る
  app.use('/static/js', express.static(path.join(PUBLIC_DIR, 'js')));
  app.use('/static/css', express.static(path.join(PUBLIC_DIR, 'css')));
  app.use('/vendor/face-api/dist', express.static(path.join(FACE_API_DIR, 'dist')));
  app.use('/vendor/face-api/model', express.static(path.join(FACE_API_DIR, 'model')));

  // 鍵の確認（ページと API の両方）
  function requireKey(req, _res, next) {
    if (!keyMatches(eventKey, req.params.key)) return next(new NotFound());
    next();
  }

  const sendPage = (name) => (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(PUBLIC_DIR, name), (err) => {
      if (err) next(err);
    });
  };

  // ---- ページ ----
  app.get('/e/:key/team/:team', requireKey, wrap(async (req, res, next) => {
    const team = parseIntStrict(req.params.team);
    const teams = await loadTeams(configDir);
    if (!teams.some((t) => t.id === team)) throw new NotFound();
    sendPage('team.html')(req, res, next);
  }));
  app.get('/e/:key/board', requireKey, sendPage('board.html'));
  app.get('/e/:key/qr', requireKey, sendPage('qr.html'));

  // ---- 動いているかの確かめ（鍵なし。配ったあとのスモークテスト用）----
  // 返すのは {"ok":true} だけで、鍵も記録も写真も返さない（reliability-design.md）
  if (healthCheck) {
    app.get('/api/healthz', wrap(async (_req, res) => {
      await healthCheck();
      res.set('Cache-Control', 'no-store');
      res.json({ ok: true });
    }));
  }

  // ---- API ----
  const api = express.Router({ mergeParams: true });
  api.use(requireKey);
  api.use(express.json({ limit: JSON_BODY_LIMIT }));

  api.get('/config', wrap(async (_req, res) => {
    const [teams, tiers] = await Promise.all([loadTeams(configDir), loadGlow(configDir)]);
    res.set('Cache-Control', 'no-store');
    res.json({ teams, tiers });
  }));

  api.post('/photos', wrap(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object') throw new BadRequest('送るデータが空です');
    const team = parseIntStrict(body.team);
    const teams = await loadTeams(configDir);
    if (!teams.some((t) => t.id === team)) throw new BadRequest('チームの番号が正しくありません');
    const score = body.score;
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      throw new BadRequest('点数は 0〜100 の整数にしてください');
    }
    const image = decodeJpegDataUrl(body.image);
    const photo = await store.add({ team, score, image });
    res.status(201).json({ photo });
  }));

  api.get('/photos', wrap(async (req, res) => {
    let after = 0;
    if (req.query.after !== undefined) {
      after = parseIntStrict(req.query.after);
      if (Number.isNaN(after)) throw new BadRequest('after は 0 以上の整数にしてください');
    }
    const photos = await store.list({ after });
    res.set('Cache-Control', 'no-store');
    res.json({ photos });
  }));

  api.get('/photos/:id.jpg', wrap(async (req, res) => {
    const id = parseIntStrict(req.params.id);
    const photo = Number.isNaN(id) ? null : await store.get(id);
    if (!photo) throw new NotFound();
    const image = await store.readImage(photo);
    // 家族の写真なので、途中のキャッシュにもブラウザのキャッシュにも残さない（NFR4.6）
    res.set('Cache-Control', 'private, no-store');
    res.type('image/jpeg');
    res.send(image);
  }));

  api.get('/qr', wrap(async (req, res) => {
    const teams = await loadTeams(configDir);
    const base = baseUrl(req, publicBaseUrl);
    const key = encodeURIComponent(eventKey);
    const items = await Promise.all(teams.map(async (t) => {
      const url = `${base}/e/${key}/team/${t.id}`;
      const qr = await QRCode.toDataURL(url, { margin: 1, width: 320 });
      return { team: t.id, name: t.name, url, qr };
    }));
    res.set('Cache-Control', 'no-store');
    res.json({ items, boardUrl: `${base}/e/${key}/board` });
  }));

  app.use('/api/e/:key', api);

  // ---- エラー ----
  app.use((_req, _res, next) => next(new NotFound()));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof NotFound) {
      return res.status(404).type('text/plain; charset=utf-8').send('見つかりません');
    }
    if (err instanceof BadRequest) {
      return res.status(400).json({ error: err.reason });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(400).json({ error: TOO_LARGE_MESSAGE });
    }
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: '送るデータの形が正しくありません' });
    }
    // 予期しないエラー: ログに書いて 500。サーバー全体は止めない。
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.path.replace(eventKey, '<key>')}:`, err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'サーバーで問題が起きました。もう一度ためしてね' });
  });

  return app;
}
