# 配る仕組み（CI/CD Pipeline）

出典：`construction/nfr-design/reliability-design.md`（配る処理）、`security-design.md`（IAM）、`logical-components.md`（テストの置き方）、`aidlc/spaces/default/memory/team.md`（Way of Working、Testing Posture、Deployment）、この段階の `infrastructure-specification.md`。

## ワークフロー

| ワークフロー | ファイル（予定） | いつ動くか | AWS に入るか |
|---|---|---|---|
| テスト | `.github/workflows/test.yml` | pull request と、`main` への push | 入らない |
| AWS に配る | `.github/workflows/deploy-aws.yml` | `main` への push、手で実行（`workflow_dispatch`、`ref` を選べる） | 入る（OIDC） |
| Pages のモック（既存） | `.github/workflows/pages-mock.yml` | `main` への push（今のまま） | 入らない |

3つは別々に動きます。Pages のモックは今のまま変えません（要件 FR7）。

## テスト（pull request ごと）

1. `actions/checkout@v4`
2. `actions/setup-node@v4`（Node.js 22、npm のキャッシュ）
3. `npm ci`
4. `npm test`（1周目のテストと、追加するテスト）
5. カバレッジ：`node --test --experimental-test-coverage --test-coverage-include='server/**' --test-coverage-lines=80 "test/**/*.test.js"`。80% を下回ると失敗（NFR5.1）。
6. `infra/` のテスト：CDK のテンプレートを作り（`cdk synth`、AWS に入らない。ホストゾーンの参照は `cdk.context.json` に固定した値を使う）、`infra/test/` のテストで、非公開の S3、バージョニング、DynamoDB の削除保護、CloudFront の HTTPS、Lambda の設定を確かめる。

pull request のテストが通らないとマージできないように、`main` のブランチ保護で「テスト」を必須にする（Environment Provisioning で本人が GitHub の設定を変える。手順を書く）。

## AWS に配る（`main` への push）

`permissions: { id-token: write, contents: read }`、`concurrency: { group: deploy-production, cancel-in-progress: false }`（NFR3.7）。

| 順番 | 段階 | 中身 | 失敗したら |
|---|---|---|---|
| 1 | テスト | 上の「テスト」と同じ（3〜5） | ここで止まる。AWS は何も変わらない |
| 2 | AWS に入る | `aws-actions/configure-aws-credentials@v4`、`role-to-assume` は GitHub の変数 `AWS_DEPLOY_ROLE_ARN`、リージョン `ap-northeast-1` | 止まる（ロールの信頼の設定を確かめる） |
| 3 | 部品を S3 に書く | CloudFormation の出力から部品の S3 の名前を読み、`aws s3 sync public/js s3://…/static/js`、`public/css`、`node_modules/@vladmandic/face-api/dist` と `model` を `vendor/face-api/` に。`--delete` は付けない（reliability-design.md の配る順序①） | 止まる。Lambda は前のまま。再実行で揃う |
| 4 | スタックを配る | `npx cdk deploy HappinessPhotoCert HappinessPhotoData HappinessPhotoApp --require-approval never`（初回は3つとも、2回目からは変更のあるものだけ実際に変わる） | CloudFormation が自動で前の状態に戻る（NFR3.8） |
| 5 | キャッシュを消す | `aws cloudfront create-invalidation --paths '/static/*'` | 止まる。画面の部品が最大1日古いまま。再実行で直る |
| 6 | スモークテスト | `curl -fsS https://photo.ntalab.foo/api/healthz` が `{"ok":true}`、`curl -fsSI https://photo.ntalab.foo/static/js/team.js` が 200。ログにコミットのハッシュと結果を出す（NFR6.5） | Actions を失敗にする。戻し方は下 |

初回だけ：部品の S3 は手順4のスタックで作られるので、初回は手順3を手順4のあとに回す（ワークフローで「部品の S3 がまだないときは、スタックを配ってから書く」と分ける）。

## 戻し方（NFR3.9）

| 状況 | 戻し方 |
|---|---|
| ふつう | 前のコミットに戻す pull request を作ってマージする（いつもの流れ）。テストと配る処理が同じように動く |
| 急ぐとき | GitHub の Actions の画面で「AWS に配る」を手で実行し、`ref` に前のコミットのハッシュを入れる |
| 12/28〜1/2 | `main` にマージしない（NFR3.10）。どうしても直すときは、上のどちらかのあとで、本番の URL で短いテストをする |

## 秘密の値と変数

| 名前 | 種類 | 置き場 | 中身 |
|---|---|---|---|
| `AWS_DEPLOY_ROLE_ARN` | GitHub の変数（Variables） | リポジトリの設定 | 配る用のロールの ARN（秘密ではない。setup.sh が表示する） |
| `AWS_ACCOUNT_ID` | GitHub の変数 | リポジトリの設定 | アカウントの番号（CDK の `env` に使う） |
| `BUDGET_EMAIL` | GitHub の変数 | リポジトリの設定 | 予算アラートの宛先（リポジトリのコードには書かない） |
| イベントの鍵 | SSM の `SecureString` | AWS | Actions は一度も読まない |

GitHub の Secrets には何も入れません。AWS のアクセスキーはどこにも作りません（project.md の Mandated、Forbidden）。

## 最初の1回の流れ

1. この作業の pull request（コード）をマージする前に、本人が CloudShell で `setup.sh` を実行する（infrastructure-specification.md）。`setup.sh` は `main` のものを読むので、先に `infra/bootstrap/` だけを入れた pull request をマージしておくか、ブランチの URL を使う（Environment Provisioning で、どちらにするかを手順に書く）。
2. 本人が GitHub の変数3つを入れる。
3. pull request をマージする → 「AWS に配る」が初回の流れ（スタック → 部品 → キャッシュ → スモークテスト）で動く。
4. スモークテストが通ったら、本人が QR ページ（鍵入りの URL。setup.sh の最後に、鍵入りの URL を一度だけ表示する方法を案内する）を開く。

最初の版は、チームの決まり（Walking Skeleton）どおり、最小の Lambda（`/api/healthz` だけを返すもの）と部品の S3 で通してから、本物のアプリを載せる。Code Generation の計画で、この順番を2つの手順に分ける。
