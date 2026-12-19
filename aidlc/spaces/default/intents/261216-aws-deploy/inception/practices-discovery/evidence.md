# 根拠（Evidence）

この作業では支援エージェントは動かしていません（Collaborators: off）。リード（aidlc-pipeline-deploy-agent）が一人で下書きを作り、聞き取りで本人が答え、リードがまとめました。Reverse Engineering は飛ばしたので、その成果物はありません。代わりに下のものを直接見ました。

## リードが見たもの

| 見たもの | 読み取ったこと |
|---|---|
| `git log`（最近の約16件）と `git branch -a` | 作業は `claude/*` ブランチで行っている。PR #1・PR #2 は、どちらも「Merge pull request」のマージコミットで `main` に入っている（squash ではない）。マージしたのは毎回同じ人。コミットメッセージは日本語 |
| `package.json` | Node.js 22 以上、ES モジュール。依存は `express`・`@vladmandic/face-api`・`qrcode`。スクリプトは `start`、`test`（`node --test`）、`build:mock`。リンターやフォーマッタのスクリプトはない |
| `.github/workflows/pages-mock.yml` | `main` への push と手動実行で動く。`npm ci` → `npm test` → モックを作って GitHub Pages に公開する。`id-token: write` と `environment: github-pages` を使っている。pull request では動かない |
| `README.md` | 起動には `EVENT_KEY` が必須。写真と記録はサーバーの `data/`（ローカルのディスク）に残る。当日のサーバーの置き場所は決まっていない |
| `.env.example`、`.gitignore` | 秘密の値は環境変数で渡し、リポジトリには書かない |
| `test/`（4ファイル） | Node.js 標準のテストランナーだけを使っている。16件 |
| 前の作業の記録 `aidlc/spaces/default/intents/261216-happiness-photo-app/` | scope は `poc`、Test Strategy は Minimal。Testing Contract は `test-after`（出どころは `org`）。カバレッジは測っていない。Chromium でのスモークテストがある |
| `aidlc/spaces/default/memory/team.md`、`project.md` | `team.md` に決まった中身はない。`project.md` には、レビューの指摘の扱いについての決まりが1つある |
| `aidlc-state.md`（この作業） | scope は `infra`、Brownfield、Test Strategy は Standard。Unit を分ける段階は飛ばす |

## 読み取ったこと（下書きの時点の推測）

1. 進め方は、短いブランチ → pull request → `main`。長く残るリリース用のブランチはない。→ Q1 で確かめた。
2. 作っているのは一人で、マージも一人でしている。
3. テストは test-after だが、チームで選んだのではなく既定のままだった。→ Q5 で、チームの進め方として決めた。
4. CI は `main` に入ったあとでしか動かない。→ Q5 で、pull request でも動かすことに決めた。
5. GitHub Actions ではすでに OIDC（`id-token: write`）を使っている。→ Q6 で、AWS にも OIDC で入ることに決めた。
6. リンターもフォーマッタもない。→ Q8 で、今回は入れないことに決めた。

## 聞き取りで決まったこと（`practices-discovery-questions.md`、本人が「Looks correct」で確定）

| 質問 | 答え | 反映した場所 |
|---|---|---|
| Q1 `main` に入れる方法 | A：作業ブランチから pull request で入れる。取り込みはマージコミット | Way of Working |
| Q2 端から端まで通る最小の版 | A：Actions → 最小の Lambda + S3 → URL で開ける、までを先に通す | Walking Skeleton |
| Q3 環境の数と、いつ配るか | B：本番の1つだけ。`main` へのマージで自動で配る | Deployment |
| Q4 AWS アカウントとリージョン | A：個人（検証用）のアカウント1つ、`ap-northeast-1` | Deployment |
| Q5 テストとマージ前のチェック | A：test-after のまま。pull request でも `npm test` を動かす。行カバレッジ 80% は `server/` と AWS 用の入口のコードに当てる。画面はスモークテストで確かめる | Testing Posture |
| Q6 Actions から AWS に入る方法 | A：OIDC で IAM ロールを借りる。アクセスキーは置かない | Deployment |
| Q7 必ず守る決まり | A、B、C：OIDC で配る／鍵や秘密の値をリポジトリに書かない／`main` へは必ず pull request を通す | `discovered-rules.md` |
| Q8 コードの書き方のチェック | A：今回は入れない。今の書き方に合わせる | Code Style |
| 聞き取りのあとの本人の追加 | 「コードの書き方のチェックは次のAIDLCで導入するので覚えておいて」 | Code Style、下の「次の作業に渡すこと」 |

## AI-DLC の既定と違うところ

- 既定は「ステージングには `main` へのマージで自動で配り、本番は人が承認してから配る」です。このチームは、本番だけの1つの環境に、マージで自動で配ります（Q3）。
- そのため、pull request をマージすることが、そのまま本番に出す判断になります。代わりの安全策は、マージの前に pull request の CI（`npm test`）が通っていること（Q5）と、配ったあとのスモークテストと前の版に戻す手順です。
- カバレッジ 80% の対象は、`server/` と AWS 用の入口のコードに絞りました。画面の JS は対象にしていません（Q5）。

## 次の段階に渡すこと（ここでは聞いていない）

- GitHub Pages のモックの公開を続けるか → Requirements Analysis
- イベントのあと、AWS の資源を残すか消すか → Requirements Analysis
- 写真の保存先を、ローカルのディスク（`data/`）から S3 などに変える件。Lambda では再起動で消えるため → Requirements Analysis
- AWS の構成を書く道具（AWS SAM、AWS CDK、Terraform など）→ Infrastructure Design（2つ以上を比べて決める）

## 次の AI-DLC の作業に渡すこと

- コードの書き方のチェック（Prettier や ESLint などのフォーマッタとリンター）を入れる。この作業では入れない（Q8 と、聞き取りのあとの本人の追加）。

## まだ分からないこと

- なし。この段階で決めることは、すべて聞き取りで決まりました。上に書いた項目は、それぞれ次の段階や次の作業で扱います。
- 時刻の記録（`practices-discovery-timestamp.md`）の時点では、HEAD は `8b4e617` のままでした。`claude/project-thread-fieyl4` を取り込んだことは、このコミットにはまだ表れていません。取り込み方は指揮役が確かめてください。
