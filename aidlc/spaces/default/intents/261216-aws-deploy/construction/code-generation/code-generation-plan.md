# Code Generation の計画 — AWS へのデプロイ

## Summary

- Builds: AWS の構成（CDK の3スタックと最初の準備のスクリプト）、Lambda の入口、S3 と DynamoDB の置き場、GitHub Actions の2つのワークフロー
- Touches: `infra/`（新しい）、`server/lambda.js`・`server/aws-store.js`（新しい）、`server/app.js`・`server/store.js`（直す）、`scripts/build-lambda.js`（新しい）、`.github/workflows/test.yml`・`deploy-aws.yml`（新しい）、`package.json`、`test/`
- Tests: 単体と結合のテスト 約 35 件（Lambda の入口 7、AWS の置き場 9、アプリの追加 7、手元の置き場の変更 3、CDK のテンプレート 9）。`server/` の行カバレッジ 80% 以上

## 出典と前提

- 要件：`inception/requirements-analysis/requirements.md`（FR1〜FR7、NFR1〜NFR6）
- 品質の目標：`construction/nfr-requirements/`（NFRx.y）
- 設計：`construction/nfr-design/`（logical-components.md ほか）、`construction/infrastructure-design/`（infrastructure-specification.md、monitoring-design.md、cicd-pipeline.md）
- infra の範囲のため Unit 分けはなく、ユーザーストーリーもありません。各手順は要件と品質の目標の ID に対応づけます。
- テストの進め方は Testing Contract のとおり **test-after**（試せる層ごとに、先に作ってから、その層のテストを書いて動かす）。テストは `node --test`。
- チームの決まり（Walking Skeleton）どおり、**Part A** で端から端まで通る最小の版（構成一式と `/api/healthz` だけを返す Lambda）を作り、ここで一度コミットします。この時点のコミットだけを配っても、Actions → Lambda + S3 → `https://photo.ntalab.foo/api/healthz` が通ります。**Part B** で本物のアプリを載せます。
- Infrastructure Design のレビューで受け入れた指摘をここで直します：R-01（配る用のロールの S3 と CloudFront の権限はタグではなく名前で絞る）、R-02（Lambda の S3 の権限を `photos/*` に限る、予算アラートの宛先の扱い）、R-03（スモークテストにやり直しを入れる）。
- 配る・適用することは、この段階ではしません（`cdk synth` とテストまで）。

## Part A — 端から端まで通る最小の版

- [x] **Step 1. 構成のフォルダと設定の骨組み**（FR1、FR4、NFR1.2）
  - `infra/package.json`（`aws-cdk-lib` 2.x、`constructs`、`aws-cdk`。アプリの `package.json` とは分け、Lambda に CDK が入らないようにする）、`infra/cdk.json`、`infra/bin/app.js`（`env` はアカウントを `CDK_DEFAULT_ACCOUNT`、リージョンを固定。ドメイン `photo.ntalab.foo`、ホストゾーン `ntalab.foo` は `infra/config.js` の1か所に書く）
  - ホストゾーンの ID は、`fromLookup`（配るときに AWS に問い合わせる）ではなく、GitHub の変数 `HOSTED_ZONE_ID` を CDK の文脈の値 `hostedZoneId` で受けて `fromHostedZoneAttributes` で参照する。テストのときに AWS に入らずに済むため（NFR5.2）。`setup.sh` が ID を表示する
  - `.gitignore` に `infra/cdk.out/` と `.lambda-build/` を足す（構成のフォルダの生成物。brought file の `.gitignore` を変える理由：生成物をコミットしないため。AI-DLC の管理の区画の外の「# アプリ」の行に足す）
- [x] **Step 2. テストの道具の確認**
  - 既存の `npm test`（`node --test "test/**/*.test.js"`）が通ることを確かめる（変更前の基準。1周目のテストの数と結果を記録する）
  - `unit-test-instructions.md` のコマンドがそのまま動くことを確かめる
- [x] **Step 3. 最初の準備（人が CloudShell で一度だけ実行）**（FR4.1、NFR4.3、NFR4.7、NFR4.8、NFR6.4）
  - `infra/bootstrap/github-oidc.yaml`：GitHub の OIDC の ID プロバイダー、配る用のロール `happiness-photo-github-deploy`（`sub=repo:nrhk-ist/happiness-photo:ref:refs/heads/main`）、CloudFormation の実行の管理ポリシー `happiness-photo-cfn-exec`（このアプリが使うサービスに限る：cloudformation、s3、dynamodb、lambda、apigateway、cloudfront、acm、route53、iam（このアプリのロールだけ）、logs、budgets、ssm の参照）
  - 配る用のロールの権限（R-01 を直す）：`cdk-hnb659fds-*` のロールを借りること、CloudFormation のスタックの出力の読み取り。部品の S3 への書き込みと CloudFront の無効化は、このロールには付けず、アプリのスタックの中で「配る用のロールに、部品の S3 と CloudFront のこの配信だけを許す」ポリシーを CDK が作る（名前で絞る。タグの条件は使わない）
  - `infra/bootstrap/setup.sh`：①Route 53 の `ntalab.foo` のホストゾーンの確認と `photo.ntalab.foo` のレコードがないことの確認 ②`github-oidc.yaml` を `aws cloudformation deploy` ③`npx aws-cdk@2 bootstrap`（東京と `us-east-1`、`--cloudformation-execution-policies` に②の管理ポリシー、`--trust` なし）④`/happiness-photo/event-key` がなければ `openssl rand -hex 16` で作って `SecureString` で保存（画面に出さない）⑤予算アラートの宛先のメールを聞く（R-02 を直す：宛先は setup.sh が SSM の `/happiness-photo/budget-email`（標準の文字列）に入れ、CDK は配るときにそれを参照する。GitHub の変数は使わない）⑥GitHub の変数に入れる値（`AWS_ACCOUNT_ID`、`AWS_DEPLOY_ROLE_ARN`、`HOSTED_ZONE_ID`）を表示する ⑦鍵入りの QR ページの URL を、本人が見たいときに表示するコマンドを案内する。何度実行しても同じ結果になる（すでにあるものは作らない）
- [x] **Step 4. CDK のスタック**（FR1、FR1.2、FR2、FR3、FR3.1、FR5、FR6.1、NFR1.2〜NFR1.5、NFR2.4、NFR2.6、NFR3.1、NFR3.2、NFR3.5、NFR3.8、NFR4.2、NFR4.5、NFR4.6、NFR4.8、NFR6.1、NFR6.3、NFR6.4）
  - `infra/lib/cert-stack.js`（`us-east-1`）：ACM の証明書 `photo.ntalab.foo`、DNS 確認
  - `infra/lib/data-stack.js`（東京）：写真の S3（パブリックアクセスのブロック、SSE-S3、バージョニング、ライフサイクル：古い版 30日・未完了のマルチパート 7日、`RETAIN`）、DynamoDB の表（`pk` 文字列・`sk` 数値、オンデマンド、削除保護、`RETAIN`）
  - `infra/lib/app-stack.js`（東京、`crossRegionReferences: true`）：部品の S3（OAC）、Lambda（`nodejs22.x`、arm64、512MB、15秒、`Code.fromAsset('.lambda-build')`、環境変数 `EVENT_KEY_PARAM`・`PUBLIC_BASE_URL`・`PHOTOS_BUCKET`・`TABLE_NAME`）、ロググループ（30日）、Lambda の権限（`photos/*` だけの S3 の読み書きと削除（R-02 を直す）、表の読み書き、SSM の1パラメータ）、HTTP API（流量の上限 20/40、時間の上限 15秒）、CloudFront（振り分けは infrastructure-specification.md の表、`TLSv1.2_2021`、HTTP→HTTPS）、Route 53 の A/AAAA、AWS Budgets（3 ドル、80% と見込み 100%、宛先は SSM の値）、配る用のロールへの部品の S3 と無効化の許可、出力（部品の S3 の名前、配信の ID）
  - すべての資源に `Project=happiness-photo` のタグ
- [x] **Step 5. Lambda の入口（最小）**（FR4.3、NFR3.9）
  - `server/lambda.js`：`/api/healthz` で SSM から鍵を読めること（値は返さない）と DynamoDB の数え上げの項目を1回読めることを確かめ、`{"ok":true}` を返す。ほかのパスは 404。Part B で本物のアプリに広げる
  - AWS のクライアント（SSM、DynamoDB、S3）は引数で差し替えられる形にする（NFR5.2）
- [x] **Step 6. Part A のテスト（作ったあとに書いて動かす）**
  - `test/lambda.test.js`：healthz の成功、SSM が失敗したとき 500 で鍵を出さない、DynamoDB が失敗したとき 500、知らないパスは 404（差し替えの AWS で）
  - `infra/test/stacks.test.js`（`node:test` と `aws-cdk-lib/assertions`）：写真の S3 が非公開・バージョニング・古い版の削除、現在の版を消す決まりがないこと、DynamoDB の削除保護とオンデマンド、CloudFront の HTTPS 転送と TLS、既定の振り分けが CachingDisabled、Lambda の arm64・512MB・15秒・nodejs22.x、API の流量の上限、Lambda の S3 の権限が `photos/*` に限られること、ロググループ 30日、予算 3 ドル
- [x] **Step 7. Lambda の荷物と GitHub Actions**（FR4、FR4.1〜FR4.3、FR7、NFR3.7、NFR3.9、NFR5.1、NFR6.5）
  - `scripts/build-lambda.js`：`.lambda-build/` に `server/`、`config/`、`public/*.html`、`package.json`、`package-lock.json` を写し、そこで `npm ci --omit=dev` を実行する。face-api と `public/js`・`public/css` は入れない
  - `.github/workflows/test.yml`：pull request と `main` への push で `npm ci`、`npm test`、カバレッジ（`--test-coverage-lines=80`）、`npm ci --prefix infra`、`infra` のテスト
  - `.github/workflows/deploy-aws.yml`：`main` への push と手での実行（`ref` を選べる）。`concurrency: deploy-production`（取り消しなし）、`id-token: write`。テスト → OIDC → Lambda の荷物を作る → 部品の S3 がまだなければスタックを先に配る → 部品を S3 に書く（`--delete` なし）→ スタックを配る → `/static/*` の無効化 → スモークテスト（`/api/healthz` と `/static/js/team.js`。R-03 を直す：初回の DNS と配信の広がりを待つため、10秒おきに最大 30回やり直す）。ログにコミットのハッシュと結果を出す
  - 既存の `.github/workflows/pages-mock.yml` は変えない
- [x] **Step 8. Part A のコミット**（端から端まで通る最小の版）
  - `npm test`、`infra` のテスト、`cdk synth`（文脈の値はテスト用の値）が通ったら、ここまでを1つのコミットにする

## Part B — 本物のアプリを載せる

- [x] **Step 9. 置き場のつなぎ口をそろえる（データの置き場の層）**（FR2、FR2.1、NFR3.6）
  - `server/store.js`：`list` と `get` を非同期にし、`filePathOf` の代わりに `readImage(record)` を足す（手元の `data/` から読む）。1周目の動きは変えない
  - `server/app.js`：置き場を引数 `store` で受け取れるようにする（渡されなければ1周目どおり `createStore({ dataDir })`）。`list`、`get`、画像の返し方を `await` と `readImage` に合わせる
- [x] **Step 10. 置き場のつなぎ口のテスト**
  - `test/store.test.js` を非同期の形に合わせ、`readImage` のテストを足す（3件）。1周目のテストがすべて通ること
- [x] **Step 11. AWS の置き場（データの置き場の層）**（FR2、FR2.1、FR6、NFR2.5、NFR3.5、NFR3.6）
  - `server/aws-store.js`：reliability-design.md の流れ。画像を `photos/<UUID>.jpg` に書く → 数え上げの項目（`pk="counter"`、`sk=0`、属性 `n`）を強い整合で読む → `TransactWriteItems` で「数え上げを `n+1`（条件：今も `n`、初回はまだないこと）」と「記録 `pk="photo"`、`sk=n+1`、属性 `team`・`score`・`file`・`createdAt`（条件：まだないこと）」→ 条件で失敗したら 10〜50ミリ秒待って最大 5回 → だめなら画像を消してエラー。`list({ after })` は `pk="photo" AND sk > after` を強い整合で小さい順に（ページが分かれたら続きも読む）。`get(id)`、`readImage(record)`
- [x] **Step 12. AWS の置き場のテスト**
  - `test/aws-store.test.js`（メモリの上の S3 と DynamoDB の差し替え。トランザクションの条件を再現し、読み書きは非同期）：1件の受け付け、番号が 1 から順に付く、`after` での一覧、`get` と `readImage`、**2つの置き場（別の Lambda のつもり）が同じ差し替えを共有して4枚を同時に送り、4枚とも残り番号が重ならず、片方で書いたものがもう片方の一覧に出る**、番号の取り合いでやり直して成功する、5回とも取り合いに負けたら画像を消してエラー、DynamoDB が条件以外で失敗したら画像を消してエラー、一覧がページに分かれても全部返る（9件）
- [x] **Step 13. アプリの変更（API の層）**（FR3、FR5、NFR2.1、NFR4.6、NFR3.9）
  - `server/app.js`：画像の上限を 4MB に（`MAX_IMAGE_BYTES = 4 * 1024 * 1024`、メッセージも 4MB に）、`express.json({ limit: '5.8mb' })`、`publicBaseUrl` の引数（あればそれで QR と URL を作る。なければ1周目どおり Host から）、写真の返事に `Cache-Control: private, no-store`、`healthCheck` の引数があれば `GET /api/healthz` を足す
- [x] **Step 14. アプリの変更のテスト**
  - `test/app.test.js` に足す：4MB ちょうどで 201、4MB+1 バイトで 400 と「4MB まで」、`publicBaseUrl` があるとき QR の URL がそれになる、ないとき Host のまま、写真の返事のヘッダー、`/api/healthz`、置き場を差し替えたアプリが動く（7件）。1周目のテストがすべて通ること
- [x] **Step 15. Lambda の入口を本物のアプリに広げる（API の層）**（FR1、FR1.1、FR5、NFR4.3、NFR4.4、NFR2.1）
  - `server/lambda.js`：起動時に一度だけ SSM（`EVENT_KEY_PARAM`）から鍵を読み、1周目と同じ確かめ（16文字以上、英数字と `-` `_`）。AWS の置き場で `createApp` を作り、`@codegenie/serverless-express`（`binarySettings` で `image/*`）で包む。鍵を読めなかったときは、鍵の値を出さずにログに書いて 500
  - `package.json`：依存に `@codegenie/serverless-express`、`@aws-sdk/client-s3`、`@aws-sdk/client-dynamodb`、`@aws-sdk/lib-dynamodb`、`@aws-sdk/client-ssm` を足す。`scripts` に `test:coverage` を足す（`npm test` は変えない）
- [x] **Step 16. Lambda の入口のテスト**
  - `test/lambda.test.js` に足す：HTTP API の形のイベントで撮影ページ・API が動く、写真の取得が `isBase64Encoded: true` で返り戻したバイトが元の JPEG と同じ、鍵が短いときに起動が失敗して鍵を出さない（合計 7件）
- [x] **Step 17. 画面の動きの確認（画面の層）**（NFR2.2、NFR3.11）
  - `public/js/team.js` は変えない。400 以外の失敗（413、429、5xx）でも「おくれなかったよ。「もう一度 おくる」を おしてね。」になることをコードで確かめ、`code-summary.md` に書く（画面の JS は単体テストの対象外。30分テストで確かめる。team.md の Testing Posture）
- [x] **Step 18. 構成の説明（ドキュメント）**（FR4、FR7）
  - `infra/README.md`：構成の図、最初の準備（CloudShell の1行）、GitHub の変数3つ、ブランチ保護、配る流れ、戻し方、鍵の入れ替えと QR の作り直し、手元の PC に戻す方法。リポジトリの `README.md`（本人のファイル）は変えない
- [x] **Step 19. まとめと追跡表**
  - `code-summary.md`、`traceability.json`（`aidlc engine sensor-traceability` で作る）

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "team",
  "ordering": "試せる層ごとに、先に作ってから、その層のテストを書いて動かす。",
  "scope": "infra",
  "test_strategy": "standard",
  "project_type": "brownfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    },
    {
      "layer": "team",
      "text": "- **Methodology**: test-after\n- **Methodology evidence**: 1周目は、層を作ってからその層のテストを書いて動かしました。今回もこの進め方を続けます（Q5）。\n- **Ordering**: 試せる層ごとに、先に作ってから、その層のテストを書いて動かす。\n- テストは Node.js 標準のテストランナー（`node --test`、`npm test`）で書きます。\n- pull request でも CI で `npm test` を動かし、通ってからマージします（Q5）。\n- 行カバレッジは 80% 以上にします。対象は `server/` と AWS 用の入口のコードです。画面の JS（カメラ、表情の判定、光る演出）はこの対象に入れず、スモークテストで確かめます（Q5）。\n- テスト方針（Test Strategy）は Standard です。"
    }
  ],
  "obligations": {
    "strategy": "standard",
    "strategy_volume": [
      "Five to eight tests per component.",
      "Unit tests plus integration tests for key boundaries.",
      "Add E2E, performance, or security tests when requirements demand them."
    ],
    "scope_floor": [
      "Meet an 80% line-coverage floor.",
      "Run the selected tests in CI before merge."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Verify the existing test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Verify the existing test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:23a28699260b57ea6b8402bbeb3d60bfff63f32a26fca40d1a3abbae5b57c79c",
  "contract_sha256": "sha256:b3b39c5427bb4f971fd0dedeb7477890309f05a41bfd132d1c4aee230780a7e2"
}
```
