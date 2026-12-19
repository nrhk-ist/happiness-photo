<!-- INVARIANT: examples are single-line HTML comments so a fresh template parses to total=0 (MEMORY_EMPTY). Do NOT un-comment or split across lines. t100 guards this. -->
> This file is kept up to date automatically while the stage runs.

## Interpretations
<!-- example: 2026-05-29T10:14:32Z — chose REST over GraphQL; the consuming team only needs CRUD, revisit if subscriptions land -->

## Deviations
<!-- example: 2026-05-29T10:14:32Z — skipped the optional caching layer the stage prose suggested; the dataset is small enough that it adds risk -->

## Tradeoffs
<!-- example: 2026-05-29T10:14:32Z — picked TDD over BDD this run; the team is unit-first and the domain is well-understood -->
- 2026-12-19T12:40:00Z — 関数 URL + OAC ではなく HTTP API を選んだ; OAC は POST の本文のハッシュをスマホ側で付ける必要があり、撮影ページの変更が増えるため。HTTP API の費用は今回の量で月 0.01 ドル未満。
- 2026-12-19T12:40:00Z — 番号はカウンタ項目の条件付きトランザクションで決めた; 番号と記録を同時に確定させ、after の取りこぼしを起こさないため（NFR Requirements のレビュー R-01）。

## Open questions
<!-- example: 2026-05-29T10:14:32Z — confirm the retention window with compliance before the next stage hardens the schema -->
