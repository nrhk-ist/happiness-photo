# セキュリティの設計（Security Design）

出典：`construction/nfr-requirements/security-requirements.md`（NFR4.x）、`aidlc/spaces/default/memory/project.md` の決まり、この段階の質問ファイル `nfr-design-questions.md`（DQ<n>）、`logical-components.md`。

## 守りの重ね方

| 層 | 守り | 要件 |
|---|---|---|
| 通信 | CloudFront で HTTPS だけ（HTTP は HTTPS に転送）。セキュリティポリシー `TLSv1.2_2021`。証明書は ACM（`us-east-1`、DNS で確認、自動更新） | NFR4.5 |
| 入口 | すべてのページと API が鍵入りのパス。鍵が違えば 404（1周目の `requireKey`、`timingSafeEqual`）。API Gateway の流量の上限 | NFR4.1、NFR3.2 |
| アプリ | 1周目の入力の確かめ（チーム、点数、JPEG、大きさ）をそのまま使う | NFR4.10 |
| 置き場 | S3 は2つとも非公開。パブリックアクセスのブロックを4つとも有効。暗号化は S3 の標準（SSE-S3）。DynamoDB も標準の暗号化 | NFR4.2 |
| 権限 | 配る用のロールと Lambda のロールを分け、必要なものだけ許す | NFR4.7、NFR4.8 |
| 秘密の値 | 鍵は SSM の `SecureString`。ログで伏せる | NFR4.3、NFR4.4 |

## 鍵（`EVENT_KEY`）の扱い（NFR4.3、NFR4.4、NFR4.9）

- 置き場：SSM パラメータストアの `SecureString`、名前は `/happiness-photo/event-key`（予定）。暗号化の鍵は AWS の管理する `aws/ssm`（無料）。
- 入れ方：本人が AWS のコンソールか CLI で一度だけ入れる。構成のコードは、パラメータを作らず、名前だけを知っている（値が構成のコードやスタックに残らないようにするため）。手順は Environment Provisioning で書く。
- 読み方：Lambda の入口（`server/lambda.js`）が、起動したときに一度だけ `GetParameter`（`WithDecryption: true`）で読み、メモリに持つ。1周目の `server/index.js` と同じ確かめ（16文字以上、英数字と `-` `_`）をして、だめなら起動を失敗にする。Lambda の環境変数には `EVENT_KEY_PARAM`（名前）だけを入れる。
- ログ：1周目の `app.js` は、500 のときにパスの鍵を `<key>` に置きかえています。これに加えて、起動の失敗のログにも鍵の値を出さない。写真の base64 は、どのログにも出さない（エラーのオブジェクトに本文が入らないように、入力の確かめのエラーは理由の文だけにする。1周目のまま）。
- 入れ替え：イベントまでに一度決めたら変えない。変えるときは、SSM の値を書きかえて Lambda を配り直し（起動し直させるため）、QR ページで QR を作り直して配る（NFR4.9）。

## 写真を外に出さない（NFR4.2、NFR4.6）

- 写真の画像は、必ず Lambda の `GET /api/e/:key/photos/:id.jpg` から返す。Lambda が S3 から読んで返す（`readImage()`）。S3 の URL や署名付き URL は渡さない。
- CloudFront の振り分け：`/static/*` と `/vendor/*` 以外のすべてのパス（既定の振り分け。`/e/*`、`/api/*`、`/api/healthz` を含む）は、キャッシュの方針「CachingDisabled」、オリジンへ渡すものの方針「AllViewerExceptHostHeader」で API Gateway に渡す。キャッシュに残らないので、鍵入りの URL の返事が他の人に返ることはない。
- 鍵を使わない入口は `/api/healthz` だけ。返すのは `{"ok":true}` だけで、鍵、記録、写真のどれも返さない（reliability-design.md）。
- Lambda の返事のヘッダー：ページと API は 1周目どおり `Cache-Control: no-store`。写真は `Cache-Control: private, no-store` に変える（1周目は付けていない）。
- 部品の S3 は、CloudFront のオリジンアクセスコントロール（OAC）だけが読めるバケットポリシーにする。写真の S3 は、Lambda のロールだけが読み書きできる。

## IAM の分け方（NFR4.7、NFR4.8）

| ロール | 借りる人 | 信頼の条件 | 許すこと |
|---|---|---|---|
| 配る用（`main`） | GitHub Actions（`main` への push） | `token.actions.githubusercontent.com` の OIDC、`aud` が `sts.amazonaws.com`、`sub` が `repo:nrhk-ist/happiness-photo:ref:refs/heads/main` | このアプリのスタックの変更、部品の S3 への書き込み、CloudFront の無効化。どこまで許すかは Infrastructure Design で、構成の道具に合わせて最小にする |
| Lambda の実行用 | Lambda | `lambda.amazonaws.com` | 写真の S3 の `GetObject`/`PutObject`（`photos/*` だけ）、DynamoDB の表の `Query`/`GetItem`/`TransactWriteItems`/`UpdateItem`（この表だけ）、SSM の `GetParameter`（このパラメータだけ）、ログの書き込み |

- pull request では AWS に入らない（テストだけ）。そのため pull request 用のロールは作らない（security-requirements.md の NFR4.7 の「別のロール」は、今回は要らないと判断した）。
- IAM ユーザーとアクセスキーは作らない。

## 入力の確かめ（NFR4.10）

1周目の `server/app.js` の確かめをそのまま使います：チームの番号は `config/teams.json` にあるもの、点数は 0〜100 の整数、画像は JPEG の data URL で先頭が `FF D8 FF`、大きさは 4MB まで（performance-design.md）。`after` と写真の番号は 0 以上の整数だけ。DynamoDB と S3 のキーには、確かめたあとの整数しか入れない。

## やらないこと

- WAF、ログイン、鍵の自動の入れ替え（security-requirements.md の「やらないこと」）。
