# 見える化の設計（Observability Design）

出典：`construction/nfr-requirements/observability-requirements.md`（NFR6.x）、`scalability-requirements.md`（NFR1.5）、この段階の質問ファイル `nfr-design-questions.md`（DQ<n>）。

## ログ（NFR6.1、NFR6.2）

- Lambda の予期しないエラーは、1周目の書き方（`[時刻] メソッド パス: エラー`、パスの鍵は `<key>`）のまま `console.error` で書く。Lambda では自動で CloudWatch Logs に入り、AWS が付ける呼び出しの ID と一緒に残る。
- 4xx（入力の誤り、鍵の違い）はログに書かない（1周目どおり。鍵を当てようとする呼び出しで、ログと費用が増えないように）。
- 鍵と写真の中身はログに書かない（security-design.md）。
- 保管は 30日（scalability-design.md）。

## 知らせ（NFR6.3、NFR6.4）

- エラーのアラーム、通知先、監視の画面は作らない（NFR6.3）。
- 費用だけは AWS Budgets のメールで知らせる（scalability-design.md）。

## 配った記録（NFR6.5）

GitHub Actions の配るワークフローで、次をログに出す。

- 配ったコミットのハッシュ（`${{ github.sha }}`）
- スモークテストの2つの URL と、返ってきた状態（200 など）

## 30分テストの数え方（NFR6.6、指摘 R-06）

30分テストの記録には、次の3つを数えて残します。どれか1つでも 0 でなければ、原因を調べてから合否を決めます。

| 数えるもの | どこで見るか | 何が分かるか |
|---|---|---|
| Lambda のエラー | CloudWatch の Lambda の `Errors` と、ロググループのエラーの行 | アプリの不具合 |
| API Gateway の 4xx と 5xx | CloudWatch の API Gateway の `4xx`、`5xx`（無料の標準の数値） | Lambda の手前で断られたもの（413、429 など）。鍵の違いの 404 も入るので、テストでは鍵の違う URL を開かない |
| 撮影ページで「おくれなかったよ」が出た回数 | テストをする人が数える | ネットワークや配信の失敗を含め、子どもから見た失敗 |

CloudFront の 4xx と 5xx は、CloudFront の標準の数値（無料、`us-east-1` で見る）で見られますが、上の API Gateway の数値と撮影ページの回数で足りるので、記録には入れません。
