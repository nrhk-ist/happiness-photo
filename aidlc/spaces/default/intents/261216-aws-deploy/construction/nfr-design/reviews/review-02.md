## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-19T12:35:11Z
**Iteration:** 2
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Critical | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-design/reliability-design.md > 記録と番号の守り方（手順 1、手順 3）と「後片付け」 | 画像は手順 1 で `photos/pending/<ID>.jpg` に書かれ、手順 3 で記録の `file` にその名前がそのまま入ります。ところが「後片付け」は `photos/pending/` を S3 のライフサイクルで 1日後に消すとしています。ライフサイクルは接頭辞でしか対象を選べず、「参照されているものは消さない」という区別はできません。バージョニング有効のバケットでは、現在の版に削除マーカーが付くだけで GetObject は 404 になります。記録に載った写真も 1日後にはすべて取り出せなくなります。設計の目的（NFR3.5 写真が消えにくい、イベントの写真を残す）と正面から矛盾します。 | 記録が確定した写真は `pending/` の外へ移す（コピーして `file` を確定後のキーにするなど、確定の手順を `add` の流れに足す）、または一時的な画像と確定済みの画像を別の接頭辞に分けて、ライフサイクルは一時側にだけ掛ける。確定後の画像が消えないことを確かめるテスト（キー名の規約）も書く。 | Resolved (reviewer) |
| R-02 | Major | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-design/reliability-design.md > 配る処理（スモークテスト `/healthz`）と security-design.md > 写真を外に出さない（CloudFront の振り分け） | スモークテストが `https://<サブドメイン>/healthz` を使いますが、CloudFront の振り分けは `/e/*`、`/api/*`、`/static/*`、`/vendor/*` だけを定めていて、`/healthz` の行き先（API Gateway か S3 か）が定義されていません。logical-components.md の図にも出てきません。振り分けが定まらないと、Lambda の起動と DynamoDB の確認というスモークテストの目的が果たせず、デフォルトの振り分け先（S3）では常に 403 か 404 になって配るたびに失敗するおそれがあります。また鍵なしで DynamoDB に問い合わせる入口なので、外から叩かれたときの費用と流量の扱いも書かれていません。 | `/healthz` を API Gateway へ渡す振り分け（キャッシュなし）を CloudFront の設計に足す。デフォルトの振り分けの行き先も決めて書く。healthz の中身（SSM と DynamoDB のどこまで確かめるか、鍵も記録も返さないこと）と、流量の上限の対象に入ることを書く。 | Resolved (reviewer) |
| R-03 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-design/logical-components.md > アプリの中の分け方（`readImage()`）と security-design.md > 写真を外に出さない | 写真の画像（バイナリ）を Lambda から API Gateway 経由で返すときの扱い（`@codegenie/serverless-express` に画像の種類をバイナリとして渡す設定、応答の base64 化）が書かれていません。設定が漏れると画像が壊れて返ります。4MB の画像は base64 で約 5.6MB で、Lambda の応答の上限 6MB にも近い余裕しかありません。 | `image/jpeg` をバイナリとして扱う設定と、応答の大きさの上限の確認（上限に近いことの注記）を設計に足し、`GET /api/e/:key/photos/:id.jpg` の通しテストを Code Generation の項目に入れる。 | Resolved (reviewer) |
| R-04 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-design/reliability-design.md > 配る処理（失敗したら前の版） | 「構成の更新が成功してから部品の S3 に書く」順序では、スタックの更新が成功したあとに部品の書き込みが失敗した場合、新しい Lambda と古い画面の部品が混ざったまま残り、スタックのロールバックは働きません。スモークテストが失敗するだけで、前の版に戻る保証がありません（NFR3.8 の「中途半端な状態で公開しない」）。 | 部品の書き込みの失敗時の扱い（再実行で直る旨と、直らないときは戻しの手順を使うこと）を書く。または、部品の書き込みを先に行い、古い Lambda でも壊れない互換の条件を明記する。 | Resolved (reviewer) |

> R-01 Reviewer note: 画像は手順 1 で最終の名前 `photos/<UUID>.jpg` に書かれ、移し替えません。現在の版を消すライフサイクルは付けないと明記され、消すのはバージョニングの古い版（30日後）だけです。参照されない画像は失敗時にその場で消します。記録に載った写真が消える経路はなくなりました。

> R-02 Reviewer note: スモークテストの入口は `/api/healthz` に変わり、既定の振り分け（`/e/*`、`/api/*`、`/api/healthz` を含む）がキャッシュなしで API Gateway へ渡すことが security-design.md と logical-components.md に書かれました。中身（`{"ok":true}` のみ、DynamoDB の読み取り 1 回）と流量の上限の対象であることも書かれています。

> R-03 Reviewer note: performance-design.md に `isBase64Encoded` による返し方、`binarySettings` で `image/*` を指定すること、base64 で最大約 5.33MB が 6MB に収まること、通しテストの項目が書かれました。

> R-04 Reviewer note: 配る順序の各段階で失敗したときの状態を説明し、部品と Lambda が一時的に混ざっても動く前提と、その前提が成り立つ条件を明記しました。再実行と戻し方の手順も書かれています。

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| なし（この段階では検証ツールの指定なし） | 該当なし | 設計文書の相互参照を手で突き合わせた（healthz の振り分け、写真のキー名、バイナリ応答） |

### Summary

前回の指摘 4 件はすべて文書の中で解消されており、新しい Critical や Major は見つかりませんでした。開発者が追加の質問なしで実装に進める状態です。
