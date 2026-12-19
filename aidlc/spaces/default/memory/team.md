# Team-Level Rules

> This team's affirmed practices and corrections. Loaded after `org.md` as
> strict-additive guidance.
> Populated by the practices-discovery affirmation gate. Edit at the gate,
> not directly.

## Way of Working

- 作業は `claude/*` などの作業ブランチで行い、pull request で `main` に入れます。`main` に直接 push はしません（Q1、Q7）。
- pull request はマージコミットで取り込みます。squash はしません（Q1。PR #1・#2 と同じやり方）。
- 長く残るリリース用のブランチは作らず、`main` ひとつを幹にします。
- 作っているのは一人です。pull request は、AI のレビューと本人の確認を経て、本人がマージします。

- **Integration branch**: main
- **Changes reach main**: by pull request

## Walking Skeleton

- 本物のアプリを載せる前に、まず端から端まで通る最小の版を作ります。GitHub Actions から最小の Lambda + S3 に配って、公開の URL で開けるところまでを先に通します（Q2）。
- これが通ったら、本物のアプリ（サーバー、画面、表情の判定のモデル）を載せていきます。認証（OIDC）や権限のつまずきを、最初に見つけるためです。

## Testing Posture

- **Methodology**: test-after
- **Methodology evidence**: 1周目は、層を作ってからその層のテストを書いて動かしました。今回もこの進め方を続けます（Q5）。
- **Ordering**: 試せる層ごとに、先に作ってから、その層のテストを書いて動かす。
- テストは Node.js 標準のテストランナー（`node --test`、`npm test`）で書きます。
- pull request でも CI で `npm test` を動かし、通ってからマージします（Q5）。
- 行カバレッジは 80% 以上にします。対象は `server/` と AWS 用の入口のコードです。画面の JS（カメラ、表情の判定、光る演出）はこの対象に入れず、スモークテストで確かめます（Q5）。
- テスト方針（Test Strategy）は Standard です。

## Guard Policy

<!-- Affirmed by the team. Mode: strict, relaxed, or off. Strict here holds for every intent, whatever one person asks in chat; relaxed or off here applies to every intent whose policy came from its scope, unless project.md or the person sets another; changing this line changes it. A section under the retired Change Control heading, written by an earlier release, is still read. -->

## Deployment

- 環境は本番の1つだけです。ステージングは作りません（Q3）。
- `main` にマージすると、GitHub Actions が自動で本番の AWS（Lambda + S3）に配ります。本番の前に人が承認する手順は置きません。pull request をマージすることが、そのまま「本番に出す」という判断になります（Q3）。
  - AI-DLC の既定（ステージングは自動、本番は人が承認してから）とは違います。家族のイベントのための小さな作品で、作っているのも一人なので、この形にしました。
  - そのため、マージする前に pull request の CI（`npm test`）が通っていることを必ず確かめます。
- 置き場所は、個人（検証用）の AWS アカウント1つ、東京リージョン（`ap-northeast-1`）です（Q4）。
- GitHub Actions は OIDC で一時的に IAM ロールを借りて AWS に入ります。長く使えるアクセスキーは GitHub に置きません（Q6、Q7）。
- 配ったあとは、公開の URL を開いて動いていることを確かめます（スモークテスト）。だめなときは、前の版に戻します。

## Code Style

- この作業（AWS へのデプロイ）では、Prettier や ESLint は入れません。今の書き方に合わせて書きます（Q8）。
- コードの書き方のチェック（フォーマッタやリンター）は、次の AI-DLC の作業で入れます（本人の指示）。
- 今の書き方：Node.js 22 の ES モジュール（`"type": "module"`）、Express、フレームワークなしの素の HTML・CSS・JavaScript。名前は JavaScript の慣習どおり camelCase です。
- コードの説明、README、コミットメッセージ、ワークフローの名前は日本語で書きます。
- 鍵などの秘密の値はリポジトリに書かず、環境変数や AWS・GitHub の秘密の置き場で渡します（Q7）。
## Forbidden

<!-- Team-specific forbidden patterns -->

## Mandated

<!-- Team-specific mandates -->

## Corrections

<!-- Self-learning loop appends here. -->
