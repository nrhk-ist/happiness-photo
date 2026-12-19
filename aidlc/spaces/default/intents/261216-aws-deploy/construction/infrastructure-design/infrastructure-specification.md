# 構成の仕様（Infrastructure Specification）

出典：設計 `construction/nfr-design/`（logical-components.md、performance-design.md、security-design.md、scalability-design.md、reliability-design.md、observability-design.md）、この段階の質問ファイル `infrastructure-design-questions.md`（以下「IQ<n>」）。infra の範囲のため、domain-design と functional-design はありません。部品の組み立ては logical-components.md によります。

## Deployment

| Facet | Choice | Rationale |
|---|---|---|
| 計算の形 | サーバーレス：Lambda（`nodejs22.x`、arm64、512MB、15秒）1つ | 使った分だけの課金（NFR1.2）。1周目の Express をそのまま載せる（performance-design.md） |
| 入口と経路 | `photo.ntalab.foo`（Route 53 の別名レコード A/AAAA）→ CloudFront → ①`/static/*`、`/vendor/*` は部品の S3（OAC）②それ以外は API Gateway HTTP API → Lambda | VPC は使わない（NAT などの固定費がかかる。Lambda は AWS のサービスにだけ話す） |
| 置き場 | 写真の S3（非公開、バージョニング、SSE-S3）、DynamoDB の表 1つ（オンデマンド）、部品の S3（非公開、OAC）、SSM パラメータ（`SecureString`） | reliability-design.md、security-design.md |
| 環境 | 本番だけ（`prod`）。東京 `ap-northeast-1`。証明書だけ `us-east-1` | team.md の Deployment |
| 構成の道具 | AWS CDK v2（JavaScript、`infra/`）。CloudFormation で配る | IQ4 |
| スタック | ①`HappinessPhotoCert`（`us-east-1`）②`HappinessPhotoData`（東京）③`HappinessPhotoApp`（東京）。ほかに準備のスタック④`HappinessPhotoGitHubOidc`（東京、人が一度だけ） | IQ5 |
| 最初の準備 | 本人が AWS CloudShell で `infra/bootstrap/setup.sh` を1行で実行（下の「最初の準備」） | IQ3 |
| 名前の付け方 | 資源の名前は CDK に任せる（固定の名前を付けない）。ただし SSM パラメータは `/happiness-photo/event-key`、配る用のロールは `happiness-photo-github-deploy` に固定 | 作り直しやすくする。鍵とロールは手順書と Actions から名前で参照するため |
| タグ | すべての資源に `Project=happiness-photo` | 費用を見分けるため |

## Infrastructure Services

| Service | Role | Configuration | Notes |
|---|---|---|---|
| Route 53 | dns | 既存の公開ホストゾーン `ntalab.foo` を `HostedZone.fromLookup` で参照。`photo.ntalab.foo` の A と AAAA（CloudFront への別名）、証明書の DNS 確認のレコード | ホストゾーンの有無と、`photo` のレコードのぶつかりは Environment Provisioning の最初に確かめる |
| ACM（`us-east-1`） | cdn（証明書） | `photo.ntalab.foo`、DNS 確認、自動更新 | CloudFront は `us-east-1` の証明書しか使えない。`crossRegionReferences: true` で東京のスタックに渡す |
| CloudFront | cdn | 価格クラス `PriceClass_200`（日本を含む）。HTTP→HTTPS 転送。`TLSv1.2_2021`。振り分けは下の表。圧縮あり | 無料の枠（月 1TB、1,000万リクエスト） |
| S3（部品） | cdn の元 | パブリックアクセスのブロック4つとも有効、SSE-S3、OAC のバケットポリシー。中身：`static/js/`、`static/css/`、`vendor/face-api/dist/`、`vendor/face-api/model/` | Actions が `aws s3 sync` で書く（cicd-pipeline.md） |
| API Gateway HTTP API | 入口 | Lambda の統合（ペイロード 2.0、時間の上限 15秒）。既定のステージの流量の上限 1秒 20 件・一時 40 件。アクセスログなし | security-design.md、scalability-design.md |
| Lambda | アプリ | `nodejs22.x`、arm64、512MB、15秒。ハンドラー `server/lambda.handler`。環境変数 `EVENT_KEY_PARAM`、`PUBLIC_BASE_URL=https://photo.ntalab.foo`、`PHOTOS_BUCKET`、`TABLE_NAME`。ロググループは CDK で作り 30日 | logical-components.md |
| S3（写真） | 保管 | パブリックアクセスのブロック4つとも有効、SSE-S3、バージョニング、ライフサイクル：古い版を 30日で消す・未完了のマルチパートを 7日で消す。削除の方針 `RETAIN` | 現在の版を消す決まりは付けない（reliability-design.md） |
| DynamoDB | database | 表 1つ。`pk`（文字列）、`sk`（数値）。オンデマンド。SSE（AWS 所有の鍵）。削除保護あり。削除の方針 `RETAIN` | 数え上げの項目は `pk="counter", sk=0`（reliability-design.md） |
| SSM パラメータストア | secrets | 標準、`SecureString`、`/happiness-photo/event-key`。CDK では作らず、名前だけを参照 | 値は準備のスクリプトが作る（下） |
| AWS Budgets | 費用 | アカウント全体、月 3 ドル。実額 80% と見込み 100% でメール。宛先は CDK の文脈の値 `budgetEmail`（GitHub の変数 `BUDGET_EMAIL` から渡す） | 宛先はリポジトリに書かない |
| IAM | 権限 | 下の表 | security-design.md |

### CloudFront の振り分け

| パス | 行き先 | キャッシュの方針 | オリジンへ渡すもの |
|---|---|---|---|
| `/static/*` | 部品の S3 | 既定 1日（`max-age=300` をブラウザに） | なし |
| `/vendor/*` | 部品の S3 | 7日 | なし |
| 既定（`/e/*`、`/api/*`、`/api/healthz`、それ以外） | API Gateway | `CachingDisabled` | `AllViewerExceptHostHeader` |

### IAM

| ロール | 作るスタック | 信頼 | 許すこと |
|---|---|---|---|
| `happiness-photo-github-deploy` | ④準備 | GitHub の OIDC。`aud=sts.amazonaws.com`、`sub=repo:nrhk-ist/happiness-photo:ref:refs/heads/main` | CDK の準備のロール（`cdk-hnb659fds-*`）を借りること（`sts:AssumeRole`）、部品の S3 への書き込み、CloudFront の無効化、CloudFormation の出力の読み取り。部品の S3 と CloudFront は名前が CDK で決まるので、タグ `Project=happiness-photo` の条件で絞る |
| CDK の準備のロール（`cdk-hnb659fds-deploy-role` など） | `cdk bootstrap` | 同じアカウント | CDK の既定。CloudFormation の実行のロールは、既定の管理者の権限ではなく、`--cloudformation-execution-policies` で、このアプリが使うサービスに限った方針を渡す（準備のスクリプトで作る） |
| Lambda の実行のロール | ③アプリ | `lambda.amazonaws.com` | `grantReadWrite`（写真の S3 の `photos/*`）、`grantReadWriteData`（DynamoDB の表）、`ssm:GetParameter`（`/happiness-photo/event-key` だけ）、ログの書き込み |

## 最初の準備（IQ3）

本人が AWS のコンソールで CloudShell を開き、次の1行を貼って実行します（Environment Provisioning で手順書にします）。

```bash
curl -fsSL https://raw.githubusercontent.com/nrhk-ist/happiness-photo/main/infra/bootstrap/setup.sh | bash
```

`setup.sh` がすること：

1. Route 53 に `ntalab.foo` のホストゾーンがあること、`photo.ntalab.foo` のレコードがないことを確かめる。なければ止まって理由を表示する。
2. GitHub の OIDC の ID プロバイダーと、配る用のロール（④）を CloudFormation で作る（テンプレート `infra/bootstrap/github-oidc.yaml`）。
3. CloudFormation の実行の方針（このアプリが使うサービスに限ったもの）を作り、`npx aws-cdk@2 bootstrap` を東京と `us-east-1` で実行する。
4. イベントの鍵がまだなければ、`openssl rand -hex 16` で作って SSM に `SecureString` で保存する。値は画面に出さない。
5. 予算アラートの宛先のメールを聞き、GitHub に入れる値として表示する（GitHub の変数 `BUDGET_EMAIL` に本人が入れる。または setup.sh が AWS Budgets を直接作る：Code Generation で決める）。
6. 最後に、GitHub の変数に入れる値（AWS アカウントの番号、ロールの ARN）を表示する。

何度実行しても同じ結果になるように書く（すでにあるものは作らない）。

## 費用の目安（月）

| 項目 | 目安 |
|---|---|
| Route 53 のホストゾーン（既存） | 0.50 ドル（もともとかかっている） |
| CloudFront、Lambda、API Gateway、DynamoDB、SSM、Budgets | 無料の枠かほぼ 0 |
| S3（写真 約 200MB、部品 約 10MB） | 0.01 ドル未満 |
| CloudWatch Logs | 0.01 ドル前後 |
| CDK の準備の S3（テンプレートと Lambda の zip） | 0.01 ドル未満 |
| 合計 | 約 0.5〜0.6 ドル（約 80〜100 円） |
