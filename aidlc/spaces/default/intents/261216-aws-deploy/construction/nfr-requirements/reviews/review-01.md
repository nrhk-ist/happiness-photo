## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-19T09:59:17Z
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-requirements/reliability-requirements.md > NFR3.6 | NFR3.6 が決めているのは「書き込み」の守り方だけです。1周目の `server/store.js` は、起動時に記録を読み込んでメモリに持ち（`records`、`nextId`）、`list()` と `get()` はそのメモリだけを見ます。Lambda では複数のインスタンスが同時に動くので、インスタンス A が書いた写真を、インスタンス B が返す `GET /photos?after=` に出せません。中央端末は3秒ごとに `after=<最後の番号>` で問い合わせるため、古いインスタンスに当たると新しい写真がしばらく出ません。番号を先に配って書き込みが遅れて確定した場合は、`after` の取りこぼしも起こりえます。いまの合格条件（4つ同時に送って4枚残る、送った枚数と中央端末の枚数が同じ）では、これを検出できないおそれがあります。 | 読み取りについての要件を足してください。たとえば「書き込みが成功したら、その後のどのインスタンスの一覧と取得にも反映される」「一覧は番号の順で、`after` で取りこぼさない」です。合格条件には、別々のインスタンスを想定した書き込みと読み取りの自動テストを入れてください。あわせて NFR5.2 に、記録の置き場の差し替えは読み取りも非同期になることを書いてください。 | New |
| R-02 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-requirements/security-requirements.md > NFR4.5 と tech-stack-decisions.md > 決めたこと（配信、HTTPS） | QR コードの URL は 1周目の `baseUrl(req)` が `req.protocol` と `req.get('host')` から作ります。CloudFront から Lambda に渡るときは、Host が自分のドメインではなく Lambda 側のものに書き換わる構成があります。そのとき QR に入るのは本番のドメインではなくなります。要件 FR3 の合格条件（QR が `https://<自分のドメイン>/e/<鍵>/team/<番号>` を開く）に、品質の要件側の裏づけがありません。 | QR と URL の組み立てには、設定で渡した公開の基準 URL を使う、という要件を足してください。合格条件は、本番で QR ページの QR コードを読むと、自分のドメインの URL になることです。 | New |
| R-03 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-requirements/scalability-requirements.md > NFR1.3 と observability-requirements.md > NFR6.4、traceability.json の NFR1.1 | 上流の要件 NFR1.1 は「月 500 円の予算」を合格条件にしていますが、ここでは月 3 ドルの予算に変わっています。この変更はレビューの指摘 R-03 への対応としては筋が通っていますが、traceability.json は NFR1.1 を単に `OK` としていて、上流の合格条件との差が記録されていません。予算がアカウント全体の請求か、このアプリのタグが付いた資源だけかも書かれていません。個人（検証用）のアカウントで他の資源も使っていると、アラートが的外れになります。 | 上流の要件を直すか、差を1行で記録してください。予算の対象（アカウント全体の請求）も明記してください。 | New |
| R-04 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-requirements/reliability-requirements.md > NFR3.4、security-requirements.md > NFR4.9 | 30分テストに合格できず、1周目の手元の PC とトンネルに戻す場合、公開の URL が変わります。配ってある QR コードも、鍵入りの URL も無効になります。NFR4.9 は鍵を変えたときだけ QR の作り直しを書いていて、戻したときの QR の作り直しと、トンネルの URL に鍵がそのまま付くことが、戻す手順の要件に入っていません。 | NFR3.4 の戻す手順に、QR ページで QR コードを作り直して配り直すことと、トンネルの URL の扱いを入れてください。 | New |
| R-05 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-requirements/reliability-requirements.md > NFR3.5 と scalability-requirements.md > NFR1.4 | バージョニングを有効にすると、記録の置き場のファイルを書き換えるたびに古い版が残り続けます。約300回の書き込みで版が増える計算になっていません。ライフサイクルの設定（古い版を消す期限）がないと、NFR1.4（イベントの2か月後も 500 円以下）の根拠が見積もりだけになります。 | 古い版を消す期限（例：30日）を要件に足すか、費用の目安にこの影響を含めてください。 | New |
| R-06 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-requirements/observability-requirements.md > NFR6.6 | 30分テストの合格は「Lambda のエラー0件」で記録しますが、本文が 6MB を超えて Lambda の手前で断られた場合（NFR2.2）や、CloudFront が返した 4xx/5xx は、アプリのログにも Lambda のエラーの数にも出ません。送るのに失敗した写真が、記録上は0件のまま合格になりえます。 | 30分テストの記録に、配信の側のエラー率（CloudFront の 4xx/5xx）か、撮影ページで失敗が出た回数も数えて残してください。 | New |
| R-07 | Minor | aidlc/spaces/default/intents/261216-aws-deploy/construction/nfr-requirements/nfr-requirements-questions.md > Q1 と tech-stack-decisions.md > DNS | Q1 で、Route 53 にホストゾーンがあることと、サブドメインが空いていることを作る前に確かめると約束しています（要件のレビューの指摘 R-02）。しかし成果物の要件には、この確認がどこで誰によって行われるかが書かれていません。ドメイン名はまだ決まっていません。 | 「Infrastructure Design の最初に、ホストゾーンの実在と、サブドメインが既存のレコードとぶつからないことを確かめる」という項目を、tech-stack-decisions.md の「あとで決めること」か reliability-requirements.md に足してください。 | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| 検証ツール（この段階の定義にはなし） | 実行なし | 成果物の主張を、1周目のコード（`server/app.js`、`server/store.js`、`public/js/team.js`）と、要件のレビューの指摘 R-01〜R-05 に突き合わせて確かめました。R-01（写真の大きさ。元の画像 4MB なら base64 で約 5.6MB となり、Lambda の 6MB と JSON の 5.8MB に収まる）、R-02〜R-05 は、成果物で受け止められています。R-02 は上記のとおり、確認の置き場が足りません。 |

### Summary

要件の R-01、R-03、R-04、R-05 はこの段階で数字と合格条件に落ちていて、出典の ID も上流に解決できます。実装の前に直したいのは、Lambda の複数インスタンスでの読み取りの整合です（NFR3.6）。ほかは、小さな抜けと記録の差です。Critical はなく、Major は1件なので READY とします。
