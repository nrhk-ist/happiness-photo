# 見つかった決まり（Discovered Rules）

聞き取りの Q7 で、本人が「必ず守る決まり」として選んだものです。

## Mandated

- ALWAYS GitHub Actions から AWS へ配るときは、OIDC で借りた IAM ロールを使う。
- ALWAYS `main` への変更は pull request を通して取り込む。

## Forbidden

- NEVER AWS の鍵や秘密の値をリポジトリに書かない。
