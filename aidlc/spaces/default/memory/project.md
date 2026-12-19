# Project-Level Rules

> Project-specific specialisation and corrections. Loaded after `org.md` and
> `team.md` as strict-additive guidance.
> Populated by practices-discovery and the self-learning loop.
>
> Use sparingly: most teams don't need a project layer. Reach for it
> only when this specific project needs stable, durable guidance beyond the
> team practice (for example, package-specific release checks or an additional
> regression suite for a legacy component).

## Way of Working

<!-- Project-specific specialisation. Example: -->
<!-- This monorepo requires package-scoped branch names and a package owner -->
<!-- review in addition to the team's normal merge policy. -->
<!-- A project that merges into another branch than team.md names says so on its own line, read before team.md's: -->
<!-- - **Integration branch**: develop -->

## Walking Skeleton

<!-- Project-specific specialisation. Example: -->
<!-- The walking skeleton must exercise the legacy service adapter as well -->
<!-- as the new service boundary. -->

## Testing Posture

<!-- Project-specific specialisation. -->

## Guard Policy

<!-- Project-specific. Mode: strict, relaxed, or off. Strict here holds for every intent, whatever one person asks in chat; relaxed or off here applies to every intent whose policy came from its scope, unless the person sets another; changing this line changes it. A section under the retired Change Control heading, written by an earlier release, is still read. -->

## Deployment

<!-- Project-specific specialisation. -->

## Code Style

<!-- Project-specific specialisation. -->

- コードの書き方のチェック（Prettier や ESLint などのフォーマッタ・リンター）は、次の AI-DLC の作業で導入する。 (learned 2026-12-19) <!-- cid:261216-aws-deploy:practices-discovery:0bf07b54ac3841bb931302c437fee0561df018587b27b9764cc829c91ae26437 -->

## Tech Stack

<!-- Technology choices locked for this project. -->

## Decided

<!-- Decisions made in earlier stages that should not be re-asked. -->
<!-- Format: DECIDED: [decision] (Stage [slug], [date]) -->

## Scope Overrides

<!-- Custom scope rules for this project. -->

## Forbidden

<!-- Populated by practices-discovery affirmation gate. -->
<!-- Format: - NEVER [behavior] (affirmed [date]) -->
<!-- Example: - NEVER throw exceptions across service layer boundaries (affirmed 2026-05-17) -->

- NEVER AWS の鍵や秘密の値をリポジトリに書かない。 (affirmed 2026-12-19)

## Mandated

<!-- Populated by practices-discovery affirmation gate. -->
<!-- Format: - ALWAYS [behavior] (affirmed [date]) -->
<!-- Example: - ALWAYS use Result<T,E> for fallible operations in service layer (affirmed 2026-05-17) -->

- ALWAYS GitHub Actions から AWS へ配るときは、OIDC で借りた IAM ロールを使う。 (affirmed 2026-12-19)

- ALWAYS `main` への変更は pull request を通して取り込む。 (affirmed 2026-12-19)

## Corrections

<!-- Project-specific corrections from human feedback. -->
<!-- Format: NEVER/ALWAYS [behavior] (learned [date]) -->
- レビューの指摘のうち、作りながら調整しても困らないものはリスクとして許容し、人に聞かずに先に進む。承認の場面そのものは、これまでどおり人に確かめる。 (learned 2026-12-16) <!-- cid:261216-happiness-photo-app:code-generation:15e80c9d0b0082acef2a380dc51da2ece7b070fa1aa7f241aadd69c827bd88c1 -->
- 技術的に答えが一つに決まる問いは、人に聞かずに決めて理由を質問ファイルに書く。人に聞くのは、本人の環境や好みで答えが変わることと、承認の場面だけにする。 (learned 2026-12-19) <!-- cid:261216-aws-deploy:nfr-design:1009ea6d28c5bc8885841a0b6ddd6433cbeaf82eec1b5de300a8247498b9458e -->
