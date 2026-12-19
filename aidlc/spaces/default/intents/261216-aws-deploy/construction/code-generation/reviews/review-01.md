## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-19T14:26:36Z
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major | infra/bootstrap/github-oidc.yaml > DeployRole の happiness-photo-deploy-base と infra/lib/app-stack.js > budgetEmail（valueForStringParameter） | 予算の宛先は CloudFormation の SSM パラメータ型（`AWS::SSM::Parameter::Value<String>`）で `/happiness-photo/budget-email` を参照している。この型は、変更セットを作る呼び出し側（cdk の deploy ロール経由）の権限で解決されると考えられる。しかし配る用のロールの権限は `cdk-hnb659fds-*` を借りることと DescribeStacks だけで、cdk の deploy ロールにも SSM の読み取りはブートストラップのバージョン用のパラメータしかない。ssm:GetParameter を持つのは cfn-exec ポリシー（SsmRead）だけなので、初回のデプロイで「パラメータを取得できない」で止まるおそれがある。テストは合成だけで、この解決は AWS 上でしか確かめられない。 | 初回の本番デプロイで失敗する前提で手当てする。配る用のロールに `/happiness-photo/budget-email` 1つだけの ssm:GetParameter を足すか、cdk の deploy ロールで解決できることを確かめた根拠を infra/README.md に残す。 | New |
| R-02 | Major | infra/bootstrap/setup.sh > 手順3（npx aws-cdk bootstrap --cloudformation-execution-policies） | cdk bootstrap は既定の識別子 `hnb659fds` で、アカウントとリージョンに共通の CDKToolkit スタックを上書きする。すでに別の CDK アプリを置いているアカウントで実行すると、実行ロールの権限が `happiness-photo-cfn-exec`（このアプリのサービスだけ）に置き換わり、他のアプリの次のデプロイが権限不足で失敗する。実行前の確認も警告もない。同じ理由で、配る用のロールの `cdk-hnb659fds-*` も他のアプリ向けのロールまで借りられる範囲になっている。 | 手順3の前に CDKToolkit スタックがすでにあるか確かめ、あれば現在の実行ポリシーを表示して続けるかを聞く（または専用の識別子 `--qualifier` を使う）。README に、検証用アカウントを専用にする前提を明記する。 | New |
| R-03 | Minor | infra/bootstrap/github-oidc.yaml > CfnExecPolicy の IamAppRoles | HappinessPhoto* のロールに、管理ポリシーを含む任意のポリシーを付けられ、権限境界もない。main にマージされたテンプレートからだけ使われるので実害は小さいが、実行ポリシー自体が昇格の経路になる。 | 権限境界を付けるか、AttachRolePolicy を AWS 管理の AWSLambdaBasicExecutionRole などに限る。しないなら、一人運用で許容するリスクとして記録する。 | New |
| R-04 | Minor | .github/workflows/deploy-aws.yml > 部品の S3 がもうあるか確かめる | 初回のスタック作成が失敗して ROLLBACK_COMPLETE で残ると、Outputs がないので「初回」と判定され、cdk deploy がその状態のスタックを更新できずに止まる。 | README の「戻し方」に、ROLLBACK_COMPLETE のスタックを削除してから配り直す手順を足す。 | New |
| R-05 | Minor | .github/workflows/test.yml と deploy-aws.yml | main への push で test.yml が単独で動き、deploy-aws.yml からも呼ばれるので、同じテストが2回動く。 | test.yml の push: main を外すか、重複を許容すると README に書く。 | New |
| R-06 | Minor | infra/bootstrap/setup.sh > 手順3 | `npx -y aws-cdk@2` はバージョンを固定しておらず、CloudShell で実行するたびに最新を取る。リポジトリの infra/package.json の CLI と食い違うことがある。 | infra/package.json と同じバージョンに固定する。 | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| node --test test/lambda.test.js test/aws-store.test.js test/app.test.js test/store.test.js | 35 件、pass 35、fail 0 | 通った。画像の isBase64Encoded: true と、SSM 失敗時に鍵がログにも返事にも出ないことのテストを含む。 |
| node --test --experimental-test-coverage --test-coverage-include='server/**' --test-coverage-lines=80 "test/\*\*/\*.test.js" | 42 件、pass 42、fail 0。server/ の行カバレッジは全体 95.73%（app.js 96.98、aws-store.js 98.83、lambda.js 93.07、store.js 89.47） | 80% の下限を満たす。 |
| node --test infra/test/stacks.test.js | 10 件、pass 10、fail 0 | 構成のテストは通った。合成だけで、AWS 上の権限の解決は確かめていない。 |
| bash -n infra/bootstrap/setup.sh | SYNTAX_OK | 構文は正しい。 |
| npx cdk synth（テスト用の値、ワークフローと同じ引数） | 3 スタックを合成できた | CI の合成の手順は動く。 |

### Summary

DynamoDB の番号の取り方は、数え上げの条件付き更新と記録の書き込みを 1 つのトランザクションにしてあり、取り合いに負けたら読み直すので、同時に書いても番号がぶつかったり飛んだりしません。画像のバイナリ返却、鍵の扱い、OIDC の信頼の条件（main の push だけ）、concurrency、Pages のモックのワークフロー（変更なしでテストも通る）にも問題は見つかりませんでした。Critical はなく、Major は 2 件（初回デプロイで SSM の解決が通るかの未確認と、cdk bootstrap が共通のブートストラップを上書きする点）で、基準の範囲内なので READY です。ただし 2 件とも本番の初回デプロイ前に手当てすることをすすめます。
