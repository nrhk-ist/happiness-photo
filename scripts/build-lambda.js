// Lambda の荷物を作る: node scripts/build-lambda.js [出力先]（FR4、NFR2.6）
// 出力先（初期値 .lambda-build/）に、Lambda で動かすものだけを写す:
//   server/、config/、public/*.html、package.json、package-lock.json
// そこで `npm ci --omit=dev` を実行して、本番の依存だけを入れる。
// 画面の JS・CSS と face-api（JS とモデル）は、CloudFront が部品の S3 から配るので入れない。
import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, process.argv[2] || '.lambda-build');

function fail(message) {
  console.error(`Lambda の荷物を作れませんでした: ${message}`);
  process.exit(1);
}

// リポジトリの直下やその外を消さないように、出力先を確かめる
if (OUT === ROOT || !OUT.startsWith(ROOT + path.sep)) {
  fail(`出力先はリポジトリの中のフォルダにしてください: ${OUT}`);
}

await rm(OUT, { recursive: true, force: true });
await mkdir(path.join(OUT, 'public'), { recursive: true });

await cp(path.join(ROOT, 'server'), path.join(OUT, 'server'), { recursive: true });
await cp(path.join(ROOT, 'config'), path.join(OUT, 'config'), { recursive: true });
for (const file of ['package.json', 'package-lock.json']) {
  await cp(path.join(ROOT, file), path.join(OUT, file));
}
const pages = (await readdir(path.join(ROOT, 'public'))).filter((name) => name.endsWith('.html'));
if (pages.length === 0) fail('public/ に HTML がありません');
for (const name of pages) {
  await cp(path.join(ROOT, 'public', name), path.join(OUT, 'public', name));
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['ci', '--omit=dev', '--no-audit', '--no-fund', '--ignore-scripts'], {
  cwd: OUT,
  stdio: 'inherit',
});
if (result.error) fail(result.error.message);
if (result.status !== 0) fail(`npm ci が失敗しました（終了コード ${result.status}）`);

// face-api は画面で使うもので、Lambda では使わない（部品の S3 から配る）
await rm(path.join(OUT, 'node_modules', '@vladmandic'), { recursive: true, force: true });

console.log(`Lambda の荷物を作りました: ${path.relative(ROOT, OUT)}/（${pages.join('、')}）`);
