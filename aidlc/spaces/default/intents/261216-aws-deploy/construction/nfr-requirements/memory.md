<!-- INVARIANT: examples are single-line HTML comments so a fresh template parses to total=0 (MEMORY_EMPTY). Do NOT un-comment or split across lines. t100 guards this. -->
> This file is kept up to date automatically while the stage runs.

## Interpretations
<!-- example: 2026-05-29T10:14:32Z — chose REST over GraphQL; the consuming team only needs CRUD, revisit if subscriptions land -->
- 2026-12-19T10:10:00Z — infra の範囲で Unit 分けがないため、成果物は Unit の下ではなく construction/nfr-requirements/ の直下に置いた; 指示の出力先に合わせた。
- 2026-12-19T10:10:00Z — 要件のレビューの指摘 R-01〜R-05 を、この段階の要件として埋めた; R-01 は上限 4MB、R-04 は配る処理を1本ずつ・失敗時は前の版、R-05 は 12/28 までの30分テストと手元 PC に戻す手順。

## Deviations
<!-- example: 2026-05-29T10:14:32Z — skipped the optional caching layer the stage prose suggested; the dataset is small enough that it adds risk -->

## Tradeoffs
<!-- example: 2026-05-29T10:14:32Z — picked TDD over BDD this run; the team is unit-first and the domain is well-understood -->
- 2026-12-19T10:10:00Z — 鍵の置き場は Secrets Manager ではなく SSM パラメータストア（標準）にした; 月 0.4 ドル浮き、自動の入れ替えは使わないため。

## Open questions
<!-- example: 2026-05-29T10:14:32Z — confirm the retention window with compliance before the next stage hardens the schema -->
