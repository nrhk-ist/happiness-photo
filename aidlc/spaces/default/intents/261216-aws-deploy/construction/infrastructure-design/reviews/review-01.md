## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-19T14:00:47Z
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major | aidlc/spaces/default/intents/261216-aws-deploy/construction/infrastructure-design/infrastructure-specification.md > IAM 表 `happiness-photo-github-deploy` の「許すこと」 | 配る用のロールの S3 書き込みと CloudFront 無効化を、タグ `Project=happiness-photo` の条件で絞るとしている。S3 のオブジェクト操作（`s3:PutObject` など）は、バケットのタグによる条件（`aws:ResourceTag`）が既定では効かない（バケットのタグ条件には S3 側の設定が別に要る）。条件が効かないと、初回の配る処理の手順3（`aws s3 sync`）が AccessDenied で止まり、最初の1回の流れが通らない。逆に、条件を外すと「最小の権限」（NFR4.8）から外れる。 | 部品の S3 と CloudFront の絞り込みを、タグの条件ではなく ARN で書く。たとえば部品のバケットと CloudFront のディストリビューションを、CDK で名前または ID が決まる形にする（バケット名を固定する、またはスタックの出力の ARN を準備のロールの方針に渡す）。どちらにするかを仕様に書き、IAM 表を直す。 | New |
| R-02 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/construction/infrastructure-design/infrastructure-specification.md > IAM 表 Lambda の実行のロール、および 最初の準備 手順5 | (1) Lambda のロールを `grantReadWrite`（写真の S3 の `photos/*`）としているが、CDK の既定ではバケット全体への読み書きと削除になり、`photos/*` に限る記述と食い違う。(2) 予算アラートの宛先を「GitHub の変数 `BUDGET_EMAIL`」とするか「setup.sh が Budgets を直接作る」か決めておらず、traceability.json の NFR6.4 と cicd-pipeline.md は前者を前提にしている。 | (1) `grantReadWrite` にキーのパターン `photos/*` を渡すと書く（削除が要らなければ書き込み専用の許可にする）。(2) どちらかに決めて仕様と traceability.json をそろえる。 | New |
| R-03 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/construction/infrastructure-design/cicd-pipeline.md > AWS に配る 手順6（スモークテスト） | 配った直後に `curl` を1回だけ打つ書き方になっている。初回は Route 53 の新しいレコードと CloudFront の反映が間に合わず、アプリが正しくても失敗して Actions が赤くなり、本人が戻し方を迷う恐れがある。 | 手順6に、数十秒ごとに数回やり直す（上限時間つき）と書く。失敗したときの最初の確認先（DNS の反映待ちか）も1行添える。 | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| （この段階に検証ツールの指定なし） | 該当なし | 手で確かめた：traceability.json の NFR ID は nfr-requirements の各表と対応し、`/static/js/team.js` は `public/js/team.js` として実在。`/api/healthz` は現在の `server/` に未実装で、cicd-pipeline.md が「最小の Lambda」で作る前提のため、Code Generation の範囲として許容。リポジトリは公開（`gh api` で `private: false`）で、setup.sh の `curl` での取得は成り立つ。 |

### Summary

構成（CloudFront → S3 と API Gateway → Lambda、準備と配る仕組みの分担、NFR の対応）は、実装者が迷わずに組み立てられる水準です。直すべき点は、配る用のロールを絞るタグ条件が S3 では効かない恐れがあることで、これは初回の配る処理を止めかねないため、Code Generation の前に ARN での絞り込みに直してください。
