# 性能の設計（Performance Design）

出典：`construction/nfr-requirements/performance-requirements.md`（NFR2.x）、この段階の質問ファイル `nfr-design-questions.md`（DQ<n>）、`logical-components.md`。

## 本文の大きさ（NFR2.1、NFR2.2、NFR2.3）

| 層 | 上限 | 超えたときに返るもの | 撮影ページでの見え方 |
|---|---|---|---|
| アプリ（Express） | 元の画像 4MB（`MAX_IMAGE_BYTES = 4 * 1024 * 1024`）、JSON 全体 5.8MB（`express.json({ limit: '5.8mb' })`） | 400 と「画像が大きすぎます（4MB まで）」 | そのメッセージと「もう一度 おくる」 |
| API Gateway と Lambda | 本文 6MB（Lambda の同期呼び出しの上限） | 413（アプリの言葉ではない） | 「おくれなかったよ。「もう一度 おくる」を おしてね。」（1周目の `team.js` は 400 以外の失敗でもこの表示になる。NFR2.2） |

- 4MB の画像は base64 で約 5.6MB、JSON の残りの部分を足しても 5.8MB に収まります。Lambda の上限 6MB にも収まるので、上限を超える写真はアプリの 400 で断られます。
- 1周目の `team.js` は、送るときに `res.ok` でないと「もう一度 おくる」を出す作りです（1周目のコードの 139〜169 行目あたり）。413 でも同じ表示になるので、撮影ページは変えません。Code Generation で、このことを確かめるテストを足します。
- テスト：4MB ちょうどで 201、4MB+1 バイトで 400 を、`test/app.test.js` に足します（NFR2.1 の合格条件）。

## 部品とモデルの配信（NFR2.4）

| パス | 置き場 | CloudFront のキャッシュ | ブラウザのキャッシュ |
|---|---|---|---|
| `/static/js/*`、`/static/css/*` | S3（部品） | する（既定の期間 1日） | `Cache-Control: public, max-age=300` |
| `/vendor/face-api/dist/*`、`/vendor/face-api/model/*` | S3（部品） | する（7日） | `Cache-Control: public, max-age=604800` |
| それ以外のすべて（既定の振り分け。`/e/*`、`/api/*`、`/api/healthz`） | API Gateway → Lambda | しない | `no-store`（security-design.md） |

- 画面の JS は、1周目の HTML が `/static/js/...` を読む形のままです。配り直したあとは、CloudFront のキャッシュを `/static/*` だけ消します（無効化。月 1,000 パスまで無料）。モデルはバージョンで変わるので、`package.json` の face-api のバージョンを上げたときだけ `/vendor/*` も消します。
- 1周目の Express の `express.static` の行は、手元の `npm start` のために残します。AWS では CloudFront が先に S3 から返すので、Lambda には来ません。

## 写真の画像の返し方（NFR2.1）

- `GET /api/e/:key/photos/:id.jpg` は、Lambda が S3 から画像を読んで返す。API Gateway の HTTP API（ペイロード形式 2.0）では、Lambda が本文を base64 にして `isBase64Encoded: true` を付けて返し、API Gateway がバイナリに戻してスマホに渡す。`@codegenie/serverless-express` は `Content-Type: image/jpeg` の返事をこの形にする（`binarySettings` で `image/*` を指定する）。HTTP API の側にバイナリの設定はいらない（REST API と違う）。
- 大きさ：写真は元で 4MB まで（上の本文の大きさ）なので、base64 で最大約 5.33MB。Lambda の返事の上限 6MB に、ヘッダーを含めて収まる。ふつうの写真（150KB〜600KB）なら base64 で 1MB 未満で、余裕は十分にある。
- 確かめ方：Code Generation で、Lambda の入口のテストに「画像の取得が `isBase64Encoded: true` で返り、戻したバイトが元の JPEG と同じ」を入れる。30分テストで中央端末に写真が出ることも確かめる。

## 一覧の問い合わせ（NFR2.5）

- `GET /api/e/:key/photos?after=<番号>` は、DynamoDB に「番号が `after` より大きいもの」を問い合わせて、記録（番号、チーム、点数、時刻）だけを返します。画像は返しません（1周目と同じ）。
- 新しい写真がないときは、空の配列の小さな JSON を返します。DynamoDB の問い合わせ1回（読み取り 0.5 単位）で済みます。

## Lambda の大きさ（NFR2.6）

| 項目 | 値 | 理由 |
|---|---|---|
| アーキテクチャ | arm64 | 同じ性能で x86 より安い |
| メモリ | 512MB | 4MB の画像の base64 を扱う余裕。CPU もメモリに比例して増える |
| 時間の上限 | 15秒 | 1枚の受け付け（S3 への書き込みと DynamoDB のトランザクション）は通常 1秒未満。やり直しの余裕を見る |
| API Gateway の時間の上限 | 15秒（Lambda と合わせる。HTTP API の上限は 30秒） | |

起動の待ち（コールドスタート）は1〜2秒ほどかかりますが、待ち時間の長さは不合格の理由にしません（performance-requirements.md の「決めないこと」）。そのための常に温めておく設定（費用がかかる）は使いません。
