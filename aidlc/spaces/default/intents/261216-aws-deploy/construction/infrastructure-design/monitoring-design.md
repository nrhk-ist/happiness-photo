# 見張りの設計（Monitoring Design）

出典：`construction/nfr-design/observability-design.md`、`scalability-design.md`、`construction/nfr-requirements/observability-requirements.md`。エラーのメールの知らせは作らない方針です（NFR6.3）。

## Metrics & KPIs

| Metric | Source | Threshold | Why it matters |
|---|---|---|---|
| Lambda `Errors` | CloudWatch（AWS/Lambda、標準・無料） | 30分テストの時間帯で 0 | アプリの不具合（NFR6.6） |
| Lambda `Throttles` | CloudWatch（AWS/Lambda） | 0 | アカウントの同時実行の上限に当たっていないか |
| Lambda `Duration`（最大） | CloudWatch（AWS/Lambda） | 15秒未満 | 時間切れ（NFR2.6） |
| API Gateway `4xx`、`5xx` | CloudWatch（AWS/ApiGateway、標準・無料） | 30分テストで 0（鍵の違う URL を開かない前提） | Lambda の手前で断られたもの（413、429）（NFR6.6） |
| 撮影ページで「おくれなかったよ」が出た回数 | テストをする人が数える | 0 | 子どもから見た失敗（NFR6.6） |
| 月の請求 | AWS Budgets | 3 ドル | 費用の上限（NFR1.3） |

## Alerts

| Alert | Condition | Severity | Routes to |
|---|---|---|---|
| 予算 80% | 月の実額が 2.4 ドルを超えた | 注意 | 本人のメール（AWS Budgets） |
| 予算の見込み 100% | 月末の見込みが 3 ドルを超えた | 注意 | 本人のメール（AWS Budgets） |
| （エラーの知らせ） | 作らない（NFR6.3） | — | — |

## SLIs / SLOs

| SLI | SLO target | Measurement window |
|---|---|---|
| 30分テストでのアプリの不具合による中断の回数 | 0 回 | 12月28日までの30分テスト1回（NFR3.3） |
| 当日の中断の回数 | 0 回 | 2027年1月2日の30分 |

いつも動いていることの数字の約束（例：月 99.9%）は置きません。止まって困るのは当日の30分だけだからです（reliability-requirements.md）。

## Logs & Tracing

- Lambda のログは CloudWatch Logs のロググループ（CDK で作る、保管 30日）。書くのは予期しないエラーだけ（1周目の形式、鍵は `<key>`）。
- API Gateway のアクセスログ、CloudFront のログ、X-Ray のトレースは使わない（費用と、URL に鍵が入るため）。
- 監視の画面（ダッシュボード）は作らない。30分テストのあとは、CloudWatch の「すべてのメトリクス」で上の表の数値を、テストの時間帯に絞って見る。見方は Observability Setup で手順にする。
