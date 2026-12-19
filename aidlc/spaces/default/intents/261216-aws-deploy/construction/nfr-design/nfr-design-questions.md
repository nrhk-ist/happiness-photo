# NFR Design の質問

品質の目標（`construction/nfr-requirements/`）を、どの仕組みで満たすかを決めます。本人の指示「判断不要なところはドンドン進めて」（2026-12-19）を受けて、技術的に答えが一つに決まる問いは、こちらで選んで理由を書きました。違うと思うものがあれば、承認のときに言ってください。

## Q1. [アーキテクト] Lambda の前に何を置くか

自分のドメインの HTTPS（NFR4.5）、本文 6MB まで（NFR2.1）、使っていないときの費用ほぼ 0（NFR1.2）を満たす置き方です。

A. CloudFront の後ろに API Gateway の HTTP API を置き、その後ろに Lambda を置く。画面の部品とモデルは CloudFront から S3 を直接読む
B. CloudFront の後ろに Lambda の関数 URL を置く（CloudFront だけが呼べるように署名で守る）
C. CloudFront を使わず、API Gateway に自分のドメインを付ける
X. Other (please specify)

[Answer]: A（こちらで選んだもの。B は、CloudFront の署名で関数 URL を守ると、POST の本文のハッシュをスマホ側で計算して送る必要があり、撮影ページの変更が増える。C は、モデルなど数 MB のファイルを CDN でキャッシュできず、毎回 Lambda を通る。A は HTTP API が100万回あたり約1ドルで、今回の量なら月 0.01 ドル未満）

## Q2. [アーキテクト] 写真の記録と番号の置き場（レビューの指摘 R-01）

複数の Lambda が同時に動いても、書いた写真がどの Lambda の一覧にもすぐ出て、番号の順に取りこぼさないこと（NFR3.6）を満たす置き方です。

A. 記録は DynamoDB（オンデマンド）。番号の付け直しと記録の書き込みを1つのトランザクションでまとめ、番号が確定した順に記録が見えるようにする。画像は S3
B. 記録も S3。1件ずつ別のファイルにし、番号は条件付きの書き込みで決める
X. Other (please specify)

[Answer]: A（こちらで選んだもの。DynamoDB は強い整合の読み取りで「番号 N より後」をすぐ正しく返せる。番号と記録を同じトランザクションで書くので、番号の大きい記録が先に見えて小さい記録を取りこぼすことがない。オンデマンドなら使わないあいだの費用は 0、保管も無料の枠に収まる。B は一覧のたびに S3 のファイル一覧を読むので、3秒ごとの問い合わせで読み取りの回数と遅れが増える）

## Q3. [開発者] Express を Lambda で動かす方法

1周目の Express のアプリとテストをそのまま使うための入口です（tech-stack-decisions.md）。

A. `@codegenie/serverless-express` で、Express のアプリを Lambda の形に変える
B. AWS Lambda Web Adapter（Lambda の拡張機能）で、Express をそのままポートで動かす
C. 自分で変換の処理を書く
X. Other (please specify)

[Answer]: A（こちらで選んだもの。Node.js のテストの中で Lambda の入口をそのまま呼べるので、カバレッジ 80%（NFR5.1）を手元で確かめやすい。B は Lambda の外側の部品になり、手元のテストで入口を確かめにくい。C は書く量とまちがいが増える）

## Q4. [アーキテクト] QR に入れる URL（レビューの指摘 R-02）

CloudFront と API Gateway を通ると、アプリが受け取る Host が自分のドメインではなくなります。

A. 公開の基準 URL（`https://<サブドメイン>`）を Lambda の環境変数 `PUBLIC_BASE_URL` で渡し、QR と URL はそれで作る。手元の `npm start` では、これまでどおり受け取った Host で作る
B. CloudFront から Host を API Gateway に渡すように設定する
X. Other (please specify)

[Answer]: A（こちらで選んだもの。B は API Gateway が自分のドメイン以外の Host を受け付けない作りのため、うまく動かない。A なら設定1つで確実）

## Q5. [アーキテクト] 同時に動く数の上限（NFR3.2）

新しい AWS アカウントは、Lambda の同時に動く数がアカウント全体で 10 に限られていることがあり、その場合は関数ごとの予約ができません。

A. Lambda の予約は使わず、API Gateway の流量の上限（1秒に 20 件、一時的に 40 件まで）で抑える
B. Lambda の予約で 10 にする
X. Other (please specify)

[Answer]: A（こちらで選んだもの。アカウントの上限に左右されず、無料で設定できる。見積もりの量（1秒に数件）より十分に大きい）

## Consolidated Summary Confirmation

Does this all look correct before I generate the artifact?

- Lambda の前は CloudFront → API Gateway（HTTP API）。画面の部品とモデルは CloudFront から S3 を直接読む（Q1）
- 写真の記録と番号は DynamoDB（オンデマンド）。番号と記録を1つのトランザクションで書き、番号の順に取りこぼさない。画像は S3（Q2、R-01）
- Express は `@codegenie/serverless-express` で Lambda に載せ、1周目のテストを使い続ける（Q3）
- QR の URL は環境変数 `PUBLIC_BASE_URL` で作る（Q4、R-02）
- 同時に動く数は API Gateway の流量の上限（1秒に 20 件、一時的に 40 件）で抑える（Q5）

- Looks correct
- Request changes

[Answer]: Looks correct
