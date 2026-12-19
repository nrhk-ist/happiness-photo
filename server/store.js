// 写真の記録の保存と一覧（FR5、FR4）
// 記録: { id, team, score, file, createdAt }
// - 画像は <dataDir>/photos/<id>.jpg に保存する
// - 記録の一覧は <dataDir>/photos.json に、一時ファイルへ書いてから置き換える
// - 書き込みは1件ずつ順番に行う
// つなぎ口（AWS の置き場と同じ。すべて非同期）:
//   add({ team, score, image }) / list({ after }) / get(id) / readImage(record)
import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';

export async function createStore({ dataDir }) {
  if (!dataDir || typeof dataDir !== 'string') {
    throw new Error('createStore: dataDir が指定されていません');
  }
  const photosDir = path.join(dataDir, 'photos');
  const indexFile = path.join(dataDir, 'photos.json');
  const tmpFile = `${indexFile}.tmp`;

  await mkdir(photosDir, { recursive: true });

  let records = [];
  try {
    const text = await readFile(indexFile, 'utf8');
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) {
      throw new Error(`${indexFile} の中身が配列ではありません`);
    }
    records = parsed;
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // 壊れた記録を黙って捨てない: 理由をつけて止める
      throw new Error(`写真の記録を読めませんでした (${indexFile}): ${err.message}`, { cause: err });
    }
  }

  let nextId = records.reduce((max, r) => Math.max(max, Number(r.id) || 0), 0) + 1;
  let queue = Promise.resolve();

  function serial(task) {
    const run = queue.then(task, task);
    // 失敗しても次の書き込みを止めない
    queue = run.catch(() => {});
    return run;
  }

  async function persist(nextRecords) {
    await writeFile(tmpFile, JSON.stringify(nextRecords, null, 2), 'utf8');
    await rename(tmpFile, indexFile);
  }

  function add({ team, score, image }) {
    if (!Buffer.isBuffer(image)) {
      return Promise.reject(new Error('add: image は Buffer である必要があります'));
    }
    return serial(async () => {
      const id = nextId;
      const file = `${id}.jpg`;
      const filePath = path.join(photosDir, file);
      await writeFile(filePath, image);
      const record = { id, team, score, file, createdAt: new Date().toISOString() };
      const nextRecords = [...records, record];
      try {
        await persist(nextRecords);
      } catch (err) {
        // 記録に残せなかった画像は消して、呼び出し元にエラーを返す
        await unlink(filePath).catch((e) => console.error('画像の後片付けに失敗:', e.message));
        throw err;
      }
      records = nextRecords;
      nextId = id + 1;
      return record;
    });
  }

  // 一覧と取得は、AWS の置き場（server/aws-store.js）と同じ形にするため非同期にする
  async function list({ after } = {}) {
    const afterId = Number.isInteger(after) ? after : 0;
    return records.filter((r) => r.id > afterId).map((r) => ({ ...r }));
  }

  async function get(id) {
    const r = records.find((x) => x.id === id);
    return r ? { ...r } : null;
  }

  // 画像のバイトを返す（1周目の filePathOf の代わり。S3 でも同じ形で読めるように）
  async function readImage(record) {
    if (!record || typeof record.file !== 'string' || record.file !== path.basename(record.file)) {
      throw new Error('readImage: 記録のファイル名が正しくありません');
    }
    return readFile(path.join(photosDir, record.file));
  }

  return { add, list, get, readImage };
}
