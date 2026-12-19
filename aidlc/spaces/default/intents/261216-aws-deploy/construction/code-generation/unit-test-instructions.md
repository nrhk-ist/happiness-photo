# 単体テストの手順 — AWS へのデプロイ

## テストの道具

- Node.js 22 標準のテストランナー（`node --test`）と `node:assert/strict`。追加の道具は入れない（team.md の Testing Posture）。
- CDK のテストは `aws-cdk-lib/assertions` の `Template` を `node:test` から使う（`infra/` の依存）。
- テストは AWS にもネットワークにもつながない。AWS のクライアント（S3、DynamoDB、SSM）は、`send(command)` を持つメモリの上の差し替えを引数で渡す（NFR5.2）。

## 動かし方（リポジトリの直下で、書いてあるとおりに）

この作業で足す・変えるテストだけを動かすコマンド：

```bash
node --test test/lambda.test.js test/aws-store.test.js test/app.test.js test/store.test.js
```

CDK のテンプレートのテスト（先に `infra/` の依存を入れる）：

```bash
npm ci --prefix infra
```

```bash
node --test infra/test/stacks.test.js
```

`server/` の行カバレッジ（80% を下回ると、テストが全部通っていてもこのコマンドは失敗で終わる。ほかのコマンドと分けて動かす）：

```bash
node --test --experimental-test-coverage --test-coverage-include='server/**' --test-coverage-lines=80 "test/**/*.test.js"
```

## 期待するカバレッジ

- `server/`（1周目のコードと、この作業の `server/lambda.js`、`server/aws-store.js`）の行カバレッジ 80% 以上（Testing Contract の下限、team.md）。この下限はプロジェクト全体のテストで測るもので、Build and Test が上のカバレッジのコマンドで確かめる。
- 画面の JS（`public/js/`）は測る対象に入れない。30分テストとスモークテストで確かめる。
- CDK のコード（`infra/`）は行カバレッジを測らない（テンプレートの中身をテストで確かめる）。

## 差し替え（モック）の作り方

- **S3**：`PutObjectCommand`、`GetObjectCommand`、`DeleteObjectCommand` を受けて、メモリの `Map` に読み書きする。`GetObject` の `Body` は `transformToByteArray()` を持つものを返す。
- **DynamoDB**（`@aws-sdk/lib-dynamodb` の形）：`GetCommand`、`QueryCommand`、`TransactWriteCommand` を受ける。`TransactWrite` は、条件（`attribute_not_exists`、`#n = :n`）をすべて確かめてから全部を書き、1つでも合わなければ何も書かずに `TransactionCanceledException`（`name` と `CancellationReasons` に `ConditionalCheckFailed`）を投げる。読み書きの前に `await` を挟み、同時の取り合いを再現する。2つの置き場が同じ差し替えを共有できる。
- **SSM**：`GetParameterCommand` を受けて、決めた値を返すか、決めたエラーを投げる。
- 失敗を起こしたいテストでは、差し替えに「次の N 回は失敗する」設定を足す。

## テストのデータ

- 画像は1周目のテストと同じ最小の JPEG（`FF D8 FF ... FF D9`）を使う。大きさの境目のテストは、先頭を JPEG にした 4MB ちょうど・4MB+1 バイトのバッファを作る。
- 鍵はテスト専用の値（`test-key-0123456789abcdef`）。本物の鍵は使わない。
- 手元の置き場のテストは、1周目と同じく一時フォルダを作り、終わったら消す。
- CDK のテストは、文脈の値 `hostedZoneId` と `account` にテスト用の値を入れて合成する。
