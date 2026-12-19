## Review

**Verdict:** READY
**Reviewer:** aidlc-product-lead-agent
**Date:** 2026-12-19T09:31:26Z
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major | aidlc/spaces/default/intents/261216-aws-deploy/inception/requirements-analysis/requirements.md > NFR2 と A2 | 写真は JSON の中に base64 の文字列（`data:image/jpeg;base64,...`）で送られます。今のコードは、元の画像が 5MB まで（`MAX_IMAGE_BYTES`）、JSON 全体は 8MB まで（`express.json`）を受け付けます。5MB の画像を base64 にすると約 6.7MB になり、Lambda の同期呼び出しの上限 6MB を超えます。そのため NFR2 の「上限を超える写真は 400 と分かる言葉で断る」は成り立ちません。Lambda の前で 413 などのエラーが返り、アプリの言葉の説明は出ません。約 4.5MB から 5MB の画像は、今のアプリでは通るのに AWS では落ちます。 | 上限を、base64 にしたあとの本文の大きさで定めてください（例：元の画像で約 4MB まで）。上限を超えたときに、どの層（Lambda の前か、アプリか）がどのエラーを返し、画面にどう見えるかも書いてください。A2 の「ふつうの写真は収まる」を、長い辺 1280px の JPEG が何 MB になるかの根拠つきで示してください。 | New |
| R-02 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/inception/requirements-analysis/requirements.md > A1、FR3 | 使うドメインとサブドメインの名前が決まっていません。質問ファイルにも、聞いたことが残っていません。FR3 の合格条件は `<自分のドメイン>` のままです。サブドメインはあとの設計で決める扱いですが、1月2日までの日数が少ないなか、ホストゾーンの有無や既存のレコードとのぶつかりを前もって確かめる項目がありません。 | Route 53 にホストゾーンが実在し、使うサブドメインが空いていることを、Infrastructure Design の最初に確かめる項目として書いてください。または、この場で名前を人に確認してください。 | New |
| R-03 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/inception/requirements-analysis/requirements.md > NFR1 | 「500 円くらいまで」は、あいまいな言い方です。合格条件は「請求が 500 円以下」と測れる形ですが、本文の見出しは「くらい」のままです。Route 53 のホストゾーンだけで月に約 0.5 ドル（為替しだいで 75 円前後）かかります。ドメイン自体の更新費がこの予算に入るかどうかも書かれていません。 | 上限を「500 円以下」と言い切り、ドメインの登録・更新費をこの予算に含めるか外すかを書いてください。Budgets の予算額を、為替の余裕を見た米ドルの数字で示してください。 | New |
| R-04 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/inception/requirements-analysis/requirements.md > FR5、FR4（隅の条件） | 鍵（`EVENT_KEY`）を入れ替えたとき、昔の QR コードが使えなくなる扱いがありません。配る処理が同時に2本走ったとき（2つの pull request が続けてマージされたとき）と、配るのに失敗して途中の状態になったときの扱いも、要件にも仮定にも範囲外にも書かれていません。 | 鍵は変えない（変えるなら QR を作り直す）という仮定と、配る処理は1本ずつ順に動かす、失敗したら前の版のままにする、という要件を1行ずつ足してください。 | New |
| R-05 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/inception/requirements-analysis/requirements.md > NFR3、Constraints の期限 | 30分テストは「イベントの前」とだけあり、いつまでに行うかの日付がありません。テストで直すところが見つかっても、直して配り直す余裕が必要です。 | 30分テストを行う日の期限（例：12月28日まで）と、不合格だったときの手当（直して再テスト、または1周目の手元 PC での起動に戻す）を書いてください。 | New |

### Summary

要件の抜けと食い違いは少なく、出典も RA-Q と PD-Q にたどれます。合格条件も、ほとんどが試せる形です。気にしたいのは、NFR2 の写真の大きさです。base64 にすると Lambda の 6MB の上限にかかるので、当日に写真が落ちないよう、承認の前か Infrastructure Design の最初で数字を決めてください。残りは小さな指摘です。
