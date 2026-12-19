# 幸せ度フォトの AWS の構成

幸せ度フォトを、本番の AWS（東京リージョン）で `https://photo.ntalab.foo` として動かすための構成です。
構成は AWS CDK（JavaScript）で書き、GitHub Actions が `main` へのマージのたびに自動で配ります。

- 環境は本番の1つだけです。`main` にマージすることが、そのまま「本番に出す」という判断になります。
- AWS の鍵や秘密の値は、リポジトリにも GitHub にも置きません。GitHub Actions は OIDC で一時的にロールを借ります。
- 手元の PC での `npm start`（1周目のやり方）は、今までどおり使えます。

## 構成の図

```mermaid
flowchart LR
  phone["撮影のスマホ / 中央端末 / QR ページ"] -->|HTTPS| cf["CloudFront（photo.ntalab.foo）"]
  dns["Route 53（ntalab.foo）"] --> cf
  cf -->|"/static/* /vendor/*"| assets["S3：画面の部品と face-api のモデル（非公開）"]
  cf -->|"それ以外（/e/* /api/*）キャッシュしない"| api["API Gateway HTTP API（1秒 20 件まで）"]
  api --> fn["Lambda：アプリ（Express）"]
  fn --> photos["S3：写真（非公開、バージョニング）"]
  fn --> table["DynamoDB：記録と番号"]
  fn --> ssm["SSM：イベントの鍵"]
  gha["GitHub Actions（OIDC）"] -->|配る| fn
  gha -->|部品を書く| assets
```

図の文字の説明：スマホなどは `photo.ntalab.foo` の CloudFront に HTTPS でつなぎます。CloudFront は `/static/*` と `/vendor/*` を部品の S3 から、それ以外を API Gateway 経由で Lambda から返します。Lambda は写真を S3 に、記録と番号を DynamoDB に置き、鍵を SSM から読みます。

| スタック | リージョン | 中身 |
|---|---|---|
| `HappinessPhotoCert` | `us-east-1` | CloudFront の証明書（ACM、DNS で確認） |
| `HappinessPhotoData` | 東京 | 写真の S3、DynamoDB の表（消しても残る `RETAIN`、表は削除保護あり） |
| `HappinessPhotoApp` | 東京 | 部品の S3、Lambda、HTTP API、CloudFront、Route 53 のレコード、予算（月 3 ドル） |
| `HappinessPhotoGitHubOidc` | 東京 | GitHub の OIDC と配る用のロール（最初の準備で人が一度だけ配る） |

ファイルの置き場所：

| ファイル | 役目 |
|---|---|
| `infra/config.js` | ドメイン、リージョン、名前など、決まった値を1か所に |
| `infra/bin/app.js`、`infra/lib/*.js` | CDK のスタック |
| `infra/bootstrap/setup.sh`、`github-oidc.yaml` | 最初の準備 |
| `infra/test/stacks.test.js` | CDK のテンプレートのテスト |
| `server/lambda.js`、`server/aws-store.js` | Lambda の入口と、S3・DynamoDB の置き場 |
| `scripts/build-lambda.js` | Lambda の荷物（`.lambda-build/`）を作る |
| `.github/workflows/test.yml`、`deploy-aws.yml` | テストと、AWS に配るワークフロー |

## 最初の準備（一度だけ）

1. AWS のコンソールに入り、右上のリージョンを「東京」にして、CloudShell を開きます。
2. 次の1行を貼って実行します。

   ```bash
   curl -fsSL https://raw.githubusercontent.com/nrhk-ist/happiness-photo/main/infra/bootstrap/setup.sh | bash
   ```

   まだ `main` に `infra/bootstrap/` が入っていないときは、ブランチのものを使います（`<ブランチ>` を置きかえる）。

   ```bash
   curl -fsSL https://raw.githubusercontent.com/nrhk-ist/happiness-photo/<ブランチ>/infra/bootstrap/setup.sh | REF=<ブランチ> bash
   ```

3. 途中で、予算アラート（月 3 ドル）を受け取るメールアドレスを聞かれるので、入れます。
   AWS からの確認のメールは来ません（予算を超えそうなときにだけ届きます）。

`setup.sh` がすること：

1. Route 53 に `ntalab.foo` のホストゾーンがあり、`photo.ntalab.foo` のレコードがまだないことを確かめます。
2. GitHub の OIDC と、配る用のロール `happiness-photo-github-deploy` を作ります（`main` への push からだけ借りられます）。
3. `cdk bootstrap` を東京と `us-east-1` で実行します。CloudFormation の実行の権限は、管理者ではなく、このアプリが使うサービスに限った `happiness-photo-cfn-exec` にします。
4. イベントの鍵がまだなければ、乱数で作って SSM の `/happiness-photo/event-key` に暗号化して保存します（画面には出しません）。
5. 予算アラートの宛先を SSM の `/happiness-photo/budget-email` に保存します。
6. GitHub の変数に入れる値を表示します。

何度実行しても同じ結果になります（すでにあるものは作りません。鍵も変えません）。

## GitHub の変数（3つ）

リポジトリの Settings → Secrets and variables → Actions → **Variables** に入れます。どれも秘密の値ではないので、Secrets ではなく Variables です。値は `setup.sh` の最後に表示されます。

| 名前 | 中身 |
|---|---|
| `AWS_ACCOUNT_ID` | AWS アカウントの番号 |
| `AWS_DEPLOY_ROLE_ARN` | 配る用のロールの ARN（`arn:aws:iam::<番号>:role/happiness-photo-github-deploy`） |
| `HOSTED_ZONE_ID` | Route 53 の `ntalab.foo` のホストゾーンの ID |

GitHub の Secrets には何も入れません。AWS のアクセスキーはどこにも作りません。

## ブランチ保護

テストが通らない pull request をマージできないようにします。

1. リポジトリの Settings → Branches（または Rules → Rulesets）で、`main` の決まりを作ります。
2. 「Require a pull request before merging」をオンにします。
3. 「Require status checks to pass」をオンにし、必須のチェックに「テスト」を入れます（ワークフロー「テスト」のジョブ）。

## 配る流れ

`main` にマージすると、ワークフロー「AWS に配る」が動きます。1本ずつ動き、あとから来たものは前のものが終わるまで待ちます。

1. テスト（`npm test`、`server/` の行カバレッジ 80% 以上、CDK のテスト）。失敗したらここで止まり、AWS は何も変わりません。
2. OIDC で配る用のロールを借りて AWS に入ります。
3. Lambda の荷物を作ります（`node scripts/build-lambda.js`）。
4. 部品（`public/js`、`public/css`、face-api の `dist` と `model`）を部品の S3 に書きます。上書きと追加だけで、古いファイルは消しません。
5. 3つのスタックを配ります（`cdk deploy`）。失敗したら CloudFormation が自動で前の状態に戻します。
6. CloudFront の `/static/*` のキャッシュを消します。
7. スモークテスト：`https://photo.ntalab.foo/api/healthz` が `{"ok":true}`、`https://photo.ntalab.foo/static/js/team.js` が 200 になるまで、10秒おきに最大 30回ためします。ログに配ったコミットのハッシュと結果が出ます。

初回だけは、部品の S3 がまだないので、5 のスタックを先に配ってから 4 の部品を書きます（ワークフローが自動で分けます）。
初回は、DNS と CloudFront の反映に数分かかることがあります。スモークテストが失敗したら、まず `dig photo.ntalab.foo` で名前が引けるかを確かめてください。

face-api のバージョンを上げたときは、`/vendor/*` のキャッシュ（7日）も消します。

```bash
aws cloudfront create-invalidation --distribution-id <配信の ID> --paths '/vendor/*'
```

配信の ID は、CloudFormation の `HappinessPhotoApp` スタックの出力 `DistributionId` にあります。

## 戻し方

| 状況 | 戻し方 |
|---|---|
| ふつう | 前のコミットに戻す pull request を作ってマージします（いつもの流れ。テストと配る処理が同じように動きます） |
| 急ぐとき | GitHub の Actions の画面で「AWS に配る」を選び、「Run workflow」で、ブランチは `main` のまま、`ref` に前のコミットのハッシュを入れて実行します |
| 12月28日〜1月2日 | `main` にマージしません。どうしても直すときは、上のどちらかのあとで、本番の URL で短いテストをします |

## QR ページの開き方

QR ページの URL には鍵が入っています。CloudShell で次を実行すると表示されます（人に見せたり、どこかに貼ったりしないでください）。

```bash
printf 'https://photo.ntalab.foo/e/%s/qr\n' "$(aws ssm get-parameter --region ap-northeast-1 --name /happiness-photo/event-key --with-decryption --query Parameter.Value --output text)"
```

## 鍵の入れ替えと QR の作り直し

イベントまでに一度決めたら、ふつうは変えません。変えるときは次のとおりです。

1. CloudShell で新しい鍵を入れます（値は画面に出しません）。

   ```bash
   aws ssm put-parameter --region ap-northeast-1 --name /happiness-photo/event-key --type SecureString --overwrite --value "$(openssl rand -hex 16)"
   ```

2. Lambda に鍵を読み直させるため、GitHub の Actions で「AWS に配る」を手で実行します（`ref` は空のまま）。
   鍵は Lambda が起動したときに一度だけ読むので、配り直すまでは前の鍵のままです。
3. 上の「QR ページの開き方」で新しい URL を開き、QR を作り直して、印刷し直します。前の QR は使えなくなります。

## 予算アラートの宛先を変える

```bash
aws ssm put-parameter --region ap-northeast-1 --name /happiness-photo/budget-email --type String --overwrite --value <新しいアドレス>
```

そのあとで「AWS に配る」を手で実行すると、予算の宛先が変わります。

## 手元の PC に戻す（当日までに AWS で合格できなかったとき）

1. 1周目のとおり、手元の PC で `EVENT_KEY=<鍵> npm start` を動かし、トンネルで外から開けるようにします（リポジトリの `README.md`）。
   鍵は AWS と同じ値を使ってかまいません（上の「QR ページの開き方」のコマンドで、鍵の部分だけを使います）。
2. URL が変わるので、**手元の QR ページを新しい URL で開いて QR を作り直し、印刷し直します。**
3. AWS に送った写真は、写真の S3 と DynamoDB の表に残っています（手元の `data/` には入りません）。

## 手元で構成を確かめる

AWS には入らずに、テンプレートを作ってテストできます。

```bash
npm ci --prefix infra
node --test infra/test/stacks.test.js
cd infra && npx cdk synth --quiet -c account=123456789012 -c hostedZoneId=Z0123456789TESTZONE -c lambdaBuildDir=test/fixtures/lambda
```

## 費用の目安（月）

Route 53 のホストゾーン（もともとかかっている 0.5 ドル）を除けば、ほとんど無料の枠に収まります。合計で約 0.5〜0.6 ドル（約 80〜100 円）の見込みです。
アカウント全体の請求が月 3 ドルの 80% を超えたとき、または月末の見込みが 3 ドルを超えたときに、メールが届きます。
