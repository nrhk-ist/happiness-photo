# Infrastructure Design の質問

設計（`construction/nfr-design/`）を、AWS の具体的な資源と配る仕組みに落とします。project.md の決まり（技術的に答えが一つに決まる問いは聞かずに決めて理由を書く）に従い、Q4〜Q6 はこちらで選んで理由を書きました。Q1〜Q3 は、あなたの環境や好みで答えが変わるので聞きます。

## Q1. [リリース担当] ドメイン名をリポジトリに書くか

QR に入る URL のドメイン名です。秘密の値ではありませんが、このリポジトリを公開する予定があるなら、家族のイベントの URL が分かってしまいます。

A. リポジトリに書いてよい（構成のコードに直接書く。ドメイン名とサブドメインを、続けて教える）
B. リポジトリに書かない。GitHub の「変数」（Actions の Variables）に入れて、配るときに渡す。名前は Environment Provisioning のときに自分で入れる
X. Other (please specify)

[Answer]: A

## Q2. [セキュリティ担当] AWS アカウントに GitHub の OIDC の設定がもうあるか

GitHub Actions が OIDC で AWS に入るには、アカウントに「GitHub を信頼する ID プロバイダー」が1つ必要です（1アカウントに1つだけ作れる）。ほかの作業ですでに作っていると、同じものをもう一度は作れません。

A. ない（このアカウントで GitHub Actions から AWS に入ったことはない）
B. ある（ほかのリポジトリで使っている）
C. わからない（Environment Provisioning のときに、IAM の画面で一緒に確かめる）
X. Other (please specify)

[Answer]: A

## Q3. [リリース担当] 最初に一度だけ行う準備をどこで行うか

GitHub Actions が配れるようになる前に、一度だけ、あなたの権限で AWS に準備をする必要があります（CDK の準備のコマンドと、配る用のロールを作るコマンド。手順は Environment Provisioning で書きます）。

A. AWS CloudShell（AWS のコンソールの中で動く画面。何も入れなくてよい）
B. 自分の PC（AWS CLI と Node.js が入っていて、管理者の権限でログインできる）
X. Other (please specify)

[Answer]: X. 「あんまりわかってない あなたに権限委譲してやって欲しいが、この端末が起動していない状態にも色々と進めてほしい」

→ 設計への反映：人の手で行う準備を「AWS CloudShell に、用意した1行を貼って実行する」1回だけにする（訂正：最初は CloudFormation のクイック作成のリンクにしていたが、クイック作成はテンプレートを S3 に置いておく必要があり、最初の準備の時点では置き場がないため。この1行のスクリプト `infra/bootstrap/setup.sh` が、東京と `us-east-1` の CDK の準備、OIDC の ID プロバイダーと配る用のロールの作成、イベントの鍵の作成と SSM への保存、予算アラートの宛先の入力を行う）。これは AWS アカウントの持ち主の権限がないとできないので、ここだけは本人に行ってもらう。そのあとの CDK の準備（`cdk bootstrap`）と、すべての配布は GitHub Actions が行う。GitHub Actions はクラウドで動くので、本人の端末が止まっていても進む。AWS の管理者の鍵を私（AI）や GitHub に預ける方法はとらない（project.md の Forbidden と Mandated、また鍵を預けると漏れたときの被害が大きいため）。

## Q7. [リリース担当] ドメイン名とサブドメイン（Q1 の続き）

Q1 で「リポジトリに書いてよい」となったので、使うドメイン名とサブドメインを教えてください（例：ドメイン `example.com`、サブドメイン `photo` → `https://photo.example.com`）。Route 53 にそのドメインのホストゾーンがあることと、サブドメインがほかのレコードとぶつからないことを、作る前に確かめます。

A. サブドメインは `photo`（ドメイン名は Other に書く）
X. Other (please specify)

[Answer]: A（サブドメインは `photo`。ドメイン名はまだ聞いていない → Q8）

## Q8. [リリース担当] ドメイン名（Q7 の続き）

サブドメインは `photo` に決まりました。`photo.` のあとに続くドメイン名（Route 53 で管理しているもの）を教えてください。

A. あとで伝える（構成のコードではドメイン名を1か所の設定にまとめておき、Environment Provisioning のときに入れる）
X. Other (please specify)（ここにドメイン名を書く）

[Answer]: X. 「ドメイン名が必要ならntalab.fooでお願いします」→ 公開の URL は `https://photo.ntalab.foo`。Route 53 に `ntalab.foo` の公開のホストゾーンがあることと、`photo.ntalab.foo` にほかのレコードがないことは、Environment Provisioning の最初に確かめる（ここからは AWS に入れないため）。

## Consolidated Summary Confirmation

Does this all look correct before I generate the artifact?

- 公開の URL は `https://photo.ntalab.foo`。ドメイン名は構成のコードに書く（Q1、Q7、Q8）。ホストゾーンとレコードのぶつかりは Environment Provisioning の最初に確かめる
- AWS アカウントにはまだ GitHub の OIDC の ID プロバイダーがないので、新しく作る（Q2）
- 人の手で行うのは「AWS CloudShell に、用意した1行を貼って実行する」1回だけ（東京と `us-east-1` の CDK の準備、OIDC の ID プロバイダーと `main` の Actions だけが借りられる配る用のロールの作成、イベントの鍵の作成と保存、予算アラートの宛先の入力）。そのあとの CDK の準備とすべての配布は GitHub Actions が行い、端末が止まっていても進む。AWS の管理者の鍵は誰にも預けない（Q3）
- 構成を書く道具は AWS CDK（JavaScript、`infra/`）（Q4）
- スタックは、証明書（`us-east-1`）、データ（写真の S3 と DynamoDB、消さない設定）、アプリの3つと、最初の1回だけの準備のスタックに分ける（Q5）
- Lambda には `server/`、`config/`、HTML のページ、本番に要る依存だけを入れる。face-api と画面の部品は S3 から配る（Q6）

- Looks correct
- Request changes

[Answer]: Looks correct

## Q4. [プラットフォーム担当] 構成を書く道具

A. AWS CDK（JavaScript で書く。`infra/` に置く）
B. AWS SAM（YAML）
C. Terraform
X. Other (please specify)

[Answer]: A（こちらで選んだもの。CloudFront に付ける証明書は `us-east-1` に作る決まりがあり、CDK はリージョンをまたぐ参照（`crossRegionReferences`）で、東京のスタックと証明書のスタックを1つのアプリで扱える。SAM は1つのテンプレートが1つのリージョンに限られ、証明書を別に手で作る必要がある。Terraform は状態のファイルを置く S3 とロックを別に用意する必要があり、手間と費用が増える。CDK はアプリと同じ JavaScript（Node.js 22）で書けるので、新しい言語がいらない。最後は CloudFormation で配るので、失敗したら前の状態に戻る（NFR3.8））

## Q5. [プラットフォーム担当] スタックの分け方

A. 3つに分ける：①証明書（`us-east-1`）②データ（写真の S3、DynamoDB。消さない設定）③アプリ（Lambda、API Gateway、CloudFront、部品の S3、DNS のレコード、予算）。ほかに、最初に一度だけ手で配る④準備（OIDC の ID プロバイダーと配る用のロール）
B. 全部を1つにまとめる
X. Other (please specify)

[Answer]: A（こちらで選んだもの。写真と記録を持つデータのスタックを分けておくと、アプリのスタックを作り直したり失敗したりしても写真が消えない（NFR3.5）。証明書はリージョンが違うので分けるしかない。準備のスタックは、Actions が自分自身の権限を作れないので、人が一度だけ配る）

## Q6. [プラットフォーム担当] Lambda に入れるもの

A. `server/`、`config/`、`node_modules` の本番に要るもの（express、qrcode、`@codegenie/serverless-express`、AWS SDK の S3・DynamoDB・SSM）。face-api と `public/` は入れない（S3 から配る）。HTML のページ（`public/*.html`）は Lambda が返すので入れる
B. リポジトリ全体を入れる
X. Other (please specify)

[Answer]: A（こちらで選んだもの。face-api の `model/` は数 MB あり、Lambda に入れると起動が遅くなる。部品は S3 と CloudFront から配るので Lambda には要らない（performance-design.md）。AWS SDK v3 は Node.js 22 のランタイムに入っているが、版を固定するために依存に入れて一緒に配る）
