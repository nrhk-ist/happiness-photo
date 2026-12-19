# Practices Discovery の質問

これまでの記録（git の履歴、PR #1・#2、`.github/workflows/pages-mock.yml`、1周目の記録）から下書きを作りました。下書きでは分からなかったことと、チームとして決める必要があることだけを聞きます。詳しい根拠は `evidence.md` にあります。

## Q1. [リリース担当] 変更を `main` に入れる方法

これまでは `claude/*` の作業ブランチから pull request を作り、マージコミットで `main` に入れてきました（PR #1・#2）。今回もこの方法で進めますか？

A. これまでどおり、作業ブランチから pull request で `main` に入れる。取り込みはマージコミットのまま
B. pull request で入れるが、取り込みは squash（1つのコミットにまとめる）に揃える
C. `main` に直接 push してよい
X. Other (please specify)

[Answer]: A

## Q2. [リリース担当] 最初に端から端まで通す

Build a thin end-to-end slice first? A walking skeleton is a minimal version that runs the whole way through, built first to prove the pieces connect before the real features go in.
（日本語で言うと：まず「GitHub Actions から最小の Lambda + S3 に1回配って、URL で開ける」ところまで通してから、本物の中身を載せますか？）

A. はい。最小の版で Actions → Lambda + S3 → URL で開ける、までを先に通す
B. いいえ。最初からアプリ全体を配る形で作る
X. Other (please specify)

[Answer]: A

## Q3. [リリース担当] 環境の数と、いつ配るか

AI-DLC の既定は「ステージングには `main` へのマージで自動で配る。本番は人が承認してから配る」です。この作品ではどうしますか？

A. ステージングと本番の2つ。ステージングはマージで自動、本番は自分が GitHub 上で承認してから配る
B. 本番だけの1つ。`main` へのマージで自動で配る
C. 本番だけの1つ。配るのは手で実行したときだけ（Actions の手動実行）
X. Other (please specify)

[Answer]: B

## Q4. [リリース担当] AWS のアカウントとリージョン

どの AWS アカウントの、どのリージョンに置きますか？

A. 個人（または検証用）のアカウント1つ、東京リージョン（`ap-northeast-1`）
B. 会社のアカウント、東京リージョン（`ap-northeast-1`）
C. まだ決まっていない。あとの段階で決める
X. Other (please specify)

[Answer]: A

## Q5. [品質担当] テストの進め方と、マージ前のチェック

1周目は「作ってからテストを書く（test-after）」で進めました。今の CI は `main` への push のときしか動かず、pull request では `npm test` が動きません。infra の既定は「マージ前に CI でテストを動かす」「行カバレッジ 80% 以上」です。

A. test-after のまま。pull request でも `npm test` を動かし、カバレッジ 80% は `server/` と AWS 用の入口のコードに当てる。画面はこれまでどおりスモークテストで確かめる
B. test-after のまま。pull request でテストは動かすが、カバレッジの下限は設けない
C. テストを先に書く（TDD）に切り替え、カバレッジ 80% も守る
X. Other (please specify)

[Answer]: A

## Q6. [セキュリティ担当] GitHub Actions から AWS に入る方法

GitHub Actions が AWS に配るには、AWS に入る手段が要ります。

A. OIDC で一時的に IAM ロールを借りる。長く使えるアクセスキーは GitHub に置かない（おすすめ）
B. IAM ユーザーのアクセスキーを GitHub の Secrets に置く
X. Other (please specify)

[Answer]: A

## Q7. [セキュリティ担当] 必ず守る決まりにするもの (select all that apply)

ここで選んだものは、このプロジェクトの「必ず守る／してはいけない」決まりとして残り、あとの段階でも毎回確かめられます。

A. AWS への配布は OIDC で借りたロールで行う
B. AWS の鍵や秘密の値をリポジトリに書かない
C. `main` へは必ず pull request を通す
X. Other (please specify)

[Answer]: A, B, C

## Q8. [開発者] コードの書き方のチェック

今のリポジトリには Prettier や ESLint の設定がありません。

A. 今回は入れない。今の書き方に合わせて書く
B. Prettier と ESLint を入れ、CI でも動かす
X. Other (please specify)

[Answer]: A

## Consolidated Summary Confirmation

Does this all look correct before I generate the artifact?

- 変更は作業ブランチから pull request で `main` に入れる。取り込みはマージコミットのまま（Q1）
- 最初に、Actions → 最小の Lambda + S3 → URL で開ける、までを先に通す（Q2）
- 環境は本番の1つだけ。`main` へのマージで自動で配る（Q3）
- 個人（検証用）の AWS アカウント1つ、東京リージョン `ap-northeast-1`（Q4）
- test-after のまま。pull request でも `npm test` を動かし、行カバレッジ 80% は `server/` と AWS 用の入口のコードに当てる。画面はスモークテストで確かめる（Q5）
- GitHub Actions は OIDC で IAM ロールを借りて AWS に入る。アクセスキーは置かない（Q6）
- 決まりにする：OIDC で配る／鍵や秘密の値をリポジトリに書かない／`main` へは必ず pull request を通す（Q7）
- Prettier や ESLint は今回は入れない（Q8）

- Looks correct
- Request changes

[Answer]: Looks correct
