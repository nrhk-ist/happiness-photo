<!-- INVARIANT: examples are single-line HTML comments so a fresh template parses to total=0 (MEMORY_EMPTY). Do NOT un-comment or split across lines. t100 guards this. -->
> This file is kept up to date automatically while the stage runs.

## Interpretations
- 2026-12-19T09:30:16Z — Q4 の「なんでもいいので一番手間のかからない形」を A（すべて残す）と読んだ; イベント後に何もしなくてよく、Q2 の「あとで一覧で見る」とも合うため。本人にその旨を伝えた。
- 2026-12-19T09:30:16Z — Q2 の「あとで一覧で見られる」は、今の中央端末の画面（鍵入り URL）をイベント後も開けることで満たすと解釈した; 新しい画面は作らない。
<!-- example: 2026-05-29T10:14:32Z — chose REST over GraphQL; the consuming team only needs CRUD, revisit if subscriptions land -->

## Deviations
<!-- example: 2026-05-29T10:14:32Z — skipped the optional caching layer the stage prose suggested; the dataset is small enough that it adds risk -->

## Tradeoffs
<!-- example: 2026-05-29T10:14:32Z — picked TDD over BDD this run; the team is unit-first and the domain is well-understood -->

## Open questions
- 2026-12-19T09:30:16Z — 使うドメイン名（サブドメイン）と Route 53 のホストゾーンは Infrastructure Design で本人に確かめる; ドメイン名は秘密ではないが、リポジトリのどこに書くかを決める必要がある。
- 2026-12-19T09:30:16Z — Lambda の同期呼び出しの本文は 6MB まで; 今のサーバーは 5MB の画像を base64 で受けるため、上限を超えうる。NFR で上限を合わせる。
<!-- example: 2026-05-29T10:14:32Z — confirm the retention window with compliance before the next stage hardens the schema -->
