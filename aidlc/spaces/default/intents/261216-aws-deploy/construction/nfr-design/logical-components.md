# 論理的な部品（Logical Components）

出典：品質の目標 `construction/nfr-requirements/`（以下、各要件の ID）、この段階の質問ファイル `nfr-design-questions.md`（以下「DQ<n>」）、1周目のコード。具体的な資源の名前と設定は Infrastructure Design で決めます。

## 全体の形

```mermaid
flowchart LR
  phone["撮影のスマホ / 中央端末 / QR ページ"] -->|HTTPS| cf["CloudFront（自分のドメイン）"]
  cf -->|"/static/* /vendor/*"| assets["S3: 画面の部品とモデル（非公開）"]
  cf -->|"/e/* /api/* とそれ以外すべて（キャッシュしない）"| api["API Gateway HTTP API（流量の上限）"]
  api --> fn["Lambda: アプリ（Express）"]
  fn --> photos["S3: 写真（非公開、バージョニング）"]
  fn --> table["DynamoDB: 記録と番号"]
  fn --> ssm["SSM パラメータストア: 鍵"]
  fn --> logs["CloudWatch Logs（30日）"]
  gha["GitHub Actions（OIDC）"] -->|配る| fn
  gha -->|配る| assets
  dns["Route 53"] --> cf
```

<!-- Text fallback: スマホなどは自分のドメインの CloudFront に HTTPS でつなぐ。CloudFront は /static と /vendor を S3（画面の部品とモデル）から、/e と /api を API Gateway の HTTP API 経由で Lambda から返す。Lambda は写真を S3 に、記録と番号を DynamoDB に置き、鍵を SSM から読み、ログを CloudWatch Logs に書く。GitHub Actions は OIDC で Lambda と S3 に配る。Route 53 が自分のドメインを CloudFront に向ける。 -->

## 部品の一覧

| 部品 | 役目 | 壊れたときの範囲 | 関係する要件 |
|---|---|---|---|
| CloudFront（配信） | 自分のドメインの HTTPS。`/static/*` と `/vendor/*` だけを S3 から返してキャッシュする。それ以外のすべてのパス（既定の振り分け。`/e/*`、`/api/*`、`/api/healthz` を含む）は、キャッシュせずに API Gateway へ渡す。知らないパスは Lambda が 404 を返す | 全部の画面が開けない | NFR4.5、NFR4.6、NFR2.4、NFR3.9 |
| S3（画面の部品とモデル） | `public/js`、`public/css`、`@vladmandic/face-api` の `dist/` と `model/` | 画面が動かない（判定ができない） | NFR2.4、NFR4.2 |
| API Gateway HTTP API | Lambda の手前。本文 6MB まで（Lambda の上限）、流量の上限 | API と HTML のページが使えない | NFR3.1、NFR3.2、NFR2.2 |
| Lambda（アプリ） | 1周目の Express を `@codegenie/serverless-express` で載せたもの。鍵の確認、入力の確かめ、HTML のページ、API、QR | 撮影・一覧・QR ができない。1回の失敗は1回で終わる | NFR4.1、NFR4.10、NFR2.1、NFR3.11 |
| S3（写真） | 写真の画像。公開しない。バージョニングと古い版の削除 | 写真が送れない・見られない | NFR3.5、NFR4.2 |
| DynamoDB（記録と番号） | 写真の記録（番号、チーム、点数、時刻）と、番号の数え上げ | 写真が送れない・一覧が出ない | NFR3.6 |
| SSM パラメータストア | 鍵（`SecureString`） | Lambda が起動できない | NFR4.3 |
| CloudWatch Logs | Lambda のログ（30日） | ログが残らない（アプリは動く） | NFR6.1、NFR1.5 |
| AWS Budgets | 月 3 ドルの予算とメール | 知らせが来ない（アプリは動く） | NFR6.4、NFR1.3 |
| GitHub Actions | テスト、配る、スモークテスト | 新しい版が出ない（前の版が動く） | NFR3.7〜NFR3.9、NFR5.1、NFR6.5 |
| Route 53 | 自分のドメインを CloudFront に向ける。証明書の確認 | 全部が開けない | NFR4.5 |

## アプリの中の分け方

1周目のコードを大きく変えず、AWS に触る部分だけを差し替えられるようにします（NFR5.2）。

| 部品 | ファイル（予定） | 役目 |
|---|---|---|
| アプリ本体 | `server/app.js`（1周目、少し直す） | Express のアプリ。置き場（store）と設定を引数で受け取る |
| 手元の置き場 | `server/store.js`（1周目、非同期の形に合わせる） | `data/` に置く。`npm start` とテストで使う |
| AWS の置き場 | `server/aws-store.js`（新しい） | 写真は S3、記録は DynamoDB |
| Lambda の入口 | `server/lambda.js`（新しい） | 起動時に SSM から鍵を読み、AWS の置き場でアプリを作り、`serverless-express` で包む |
| 手元の起動 | `server/index.js`（1周目のまま） | `npm start` |

置き場のつなぎ口（すべて非同期）：

```js
// store の形（手元の置き場と AWS の置き場で同じ）
// add({ team, score, image }) -> Promise<record>
// list({ after }) -> Promise<record[]>   番号の小さい順
// get(id) -> Promise<record | null>
// readImage(record) -> Promise<Buffer>   画像のバイト
```

1周目の `filePathOf()`（ファイルの場所を返して `sendFile` で送る）は、S3 では使えないので `readImage()` に置きかえます。

## Lambda の設定（環境変数）

| 名前 | 中身 | 理由 |
|---|---|---|
| `EVENT_KEY_PARAM` | 鍵の SSM パラメータの名前（値ではない） | security-design.md |
| `PUBLIC_BASE_URL` | `https://<サブドメイン>` | QR と URL をこれで作る。CloudFront と API Gateway を通ると、アプリが受け取る Host が自分のドメインにならないため（DQ4、NFR Requirements のレビューの指摘 R-02）。手元の `npm start` では入れず、1周目どおり受け取った Host で作る |
| `PHOTOS_BUCKET`、`TABLE_NAME` | 写真の S3 と DynamoDB の表の名前 | AWS の置き場 |

合格条件：本番で QR ページの QR を読むと、`https://<サブドメイン>/e/<鍵>/team/<番号>` が開く（要件 FR3）。テストで、`PUBLIC_BASE_URL` があるときはそれで、ないときは Host で URL を作ることを確かめる。

## テストの置き方（NFR5.1、NFR5.2）

- 手元の置き場（`server/store.js`）、AWS の置き場（`server/aws-store.js`）、Lambda の入口（`server/lambda.js`）を、`node --test` でテストする。AWS の置き場と入口は、S3、DynamoDB、SSM の差し替え（メモリの上で動くもの）を使い、AWS にはつながない。
- カバレッジは `node --test --experimental-test-coverage --test-coverage-include='server/**' --test-coverage-lines=80` で測り、80% を下回ると失敗にする（CI Pipeline で使う）。

## 作る前に確かめること（NFR Requirements のレビューの指摘 R-07）

Infrastructure Design の最初に、本人からドメイン名とサブドメインを教えてもらい、次を確かめてから構成を書きます。

- Route 53 に、そのドメインの公開のホストゾーンがある。
- 使うサブドメインに、すでに A、AAAA、CNAME のレコードがない（ぶつからない）。

## 共有しているもの

| 共有しているもの | 使う部品 | 気をつけること |
|---|---|---|
| 鍵 | Lambda のすべての入口 | 起動時に一度だけ読み、メモリに持つ。ログに出さない（security-design.md） |
| 番号 | 撮影の受け付け、一覧 | DynamoDB の1つの項目でだけ数える（reliability-design.md） |
| `config/teams.json`、`config/glow.json` | Lambda | 1周目と同じく、アプリと一緒に配る。変えたら配り直す（下の注意） |

**注意：** 1周目は `config/glow.json` を書きかえて再読み込みすれば光り方が変わりました（1周目 FR3.1）。AWS では、Lambda の中のファイルは書きかえられないので、`config/glow.json` を変えて pull request でマージし、配り直します。コードは直さずに設定のファイルだけで変えられる、という1周目の約束は守れます。
