# 技術の選び方（Tech Stack Decisions）

出典：要件 `inception/requirements-analysis/requirements.md`（以下「要件」）、`aidlc/spaces/default/memory/team.md`・`project.md`、この段階のほかの文書。ここで決めるのは「何を使うか」です。組み合わせ方と細かい設定は NFR Design と Infrastructure Design で決めます。

## 決めたこと

| 項目 | 選んだもの | 理由 | 出典 |
|---|---|---|---|
| サーバーの処理 | AWS Lambda、ランタイム `nodejs22.x` | 1周目が Node.js 22（`package.json` の `engines`）。使った分だけの課金で、使わないあいだはほぼ無料（NFR1.2）。 | 要件 FR1、NFR1 |
| アプリの枠組み | 1周目の Express をそのまま使い、Lambda から呼ぶための薄い入口を足す | 1周目のテスト（`test/app.test.js`）をそのまま使える。手元の `npm start` も残せる（要件 A7）。入口の作り方（Express を Lambda の形に変える小さな部品を使うか、自分で書くか）は NFR Design で2つを比べて決める。 | 要件 FR1.1、A7 |
| 写真の置き場 | Amazon S3（バージョニングあり、非公開） | 消えない。使った分だけの課金。写真 200MB で月数円。 | 要件 FR2、NFR3.5、NFR4.2 |
| 記録と番号の置き場 | S3 の条件付きの書き込みか、DynamoDB（オンデマンド）のどちらか | どちらも使わないあいだの費用はほぼ 0。同時の書き込み（NFR3.6）をどちらで守るかを NFR Design で比べて決める。 | 要件 A4、FR2.1 |
| 画面の部品とモデルの配信、HTTPS | Amazon CloudFront（CDN）と AWS Certificate Manager の証明書 | 自分のドメインで HTTPS（要件 FR3）。モデルなど数 MB のファイルを Lambda を通さずに配れる（NFR2.4）。無料の枠に収まる。CloudFront に付ける証明書は `us-east-1`（バージニア北部）で作る必要がある（AWS の決まり）。 | 要件 FR3、FR1.2、NFR1 |
| DNS | Amazon Route 53（既存のホストゾーンにレコードを足す） | 本人が Route 53 で管理している。証明書の確認のレコードも構成のコードで足せる。 | 要件 FR3.1 |
| 鍵の置き場 | AWS Systems Manager パラメータストア（標準、`SecureString`） | 標準のパラメータは無料。Secrets Manager（月 0.4 ドル）より安く、自動での鍵の入れ替えは使わないので十分。 | 要件 FR5、NFR4.3、NFR1.3 |
| 配る仕組み | GitHub Actions と `aws-actions/configure-aws-credentials`（OIDC） | 決まり（project.md の Mandated）。 | 要件 FR4、FR4.1 |
| テストとカバレッジ | Node.js 標準のテストランナー（`node --test`）と、標準のカバレッジ（`--experimental-test-coverage`、行カバレッジの下限 80%） | team.md の Testing Posture。新しい道具を入れずに済む。 | 要件 NFR5 |
| ログ | Amazon CloudWatch Logs（保管 30日） | Lambda が標準で書く。追加の道具がいらない。 | 要件 NFR6 |
| 費用の知らせ | AWS Budgets（月 3 ドル、メール） | 予算2つまでは無料。 | 要件 NFR1.1 |

## テストの要件

| ID | 要件 | 合格条件 | 出典 |
|---|---|---|---|
| NFR5.1 | `server/` と AWS 用の入口のコードの行カバレッジを、CI で `node --test --experimental-test-coverage` を使って測り、80% を下回ったら CI を失敗にする。画面の JS（`public/js/`）は測る対象に入れない。 | pull request の CI のログにカバレッジの数字が出る。80% を下回る変更で CI が失敗する。 | 要件 NFR5、FR4.2、team.md の Testing Posture |
| NFR5.2 | AWS の資源に触る部分（S3 や記録の置き場、鍵のパラメータの読み取り）は、テストのときに手元で動く差し替え（メモリ上の置き場）を使えるようにする。テストのときに AWS につながない。 | `npm test` が、AWS の認証情報もネットワークもない状態で通る。 | 要件 NFR5、construction.md の Testing Standards |

## あとで決めること

| 項目 | 候補 | 決める段階 |
|---|---|---|
| 構成を書く道具 | AWS SAM、AWS CDK、Terraform など | Infrastructure Design（2つ以上を比べる） |
| Lambda の前に置くもの | Lambda の関数 URL を CloudFront の後ろに置く、API Gateway の HTTP API を置く | NFR Design（本文の大きさ NFR2.1、費用 NFR1.2、HTTPS NFR4.5 で比べる） |
| Lambda の入口の作り方 | Express を Lambda の形に変える部品、自分で書く変換 | NFR Design |
| 記録と番号の置き場 | S3 の条件付きの書き込み、DynamoDB | NFR Design |
| Lambda のメモリ・時間の上限、同時に動く数の上限の値 | 目安：512MB、15秒、10 | NFR Design |

## 使わないもの

| 使わないもの | 理由 |
|---|---|
| EC2、ECS、App Runner など常に動くサーバー | 使わないあいだも費用がかかる（NFR1.2） |
| RDS などのデータベースのインスタンス | 同上 |
| WAF | 月額の固定費がかかり、費用の上限に合わない（security-requirements.md） |
| Prettier、ESLint | この作業では入れない。次の AI-DLC の作業で入れる（team.md、project.md の Code Style） |
