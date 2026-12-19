#!/usr/bin/env node
// CDK のアプリの入口（FR1、FR4、NFR1.2）
// 文脈の値（-c で渡す。GitHub Actions は GitHub の変数から渡す）:
//   hostedZoneId    必須。Route 53 の ntalab.foo のホストゾーンの ID（setup.sh が表示する）
//   account         AWS アカウントの番号。なければ CDK_DEFAULT_ACCOUNT
//   lambdaBuildDir  Lambda の荷物のフォルダ。初期値はリポジトリ直下の .lambda-build
//                   （先に `node scripts/build-lambda.js` で作る）
// ホストゾーンは fromLookup（AWS に問い合わせる）ではなく ID で参照するので、
// 合成（cdk synth）とテストのときに AWS に入らない（NFR5.2）。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { App } from 'aws-cdk-lib';
import { buildStacks } from '../lib/build.js';

const INFRA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(INFRA_DIR, '..');

const app = new App();

const hostedZoneId = app.node.tryGetContext('hostedZoneId');
if (!hostedZoneId) {
  throw new Error('文脈の値 hostedZoneId がありません。-c hostedZoneId=<ID> で渡してください（infra/README.md）。');
}
const account = app.node.tryGetContext('account') || process.env.CDK_DEFAULT_ACCOUNT;
if (!account) {
  throw new Error('AWS アカウントの番号が分かりません。-c account=<番号> で渡すか、AWS に入った状態で実行してください。');
}
const lambdaBuildDir = path.resolve(INFRA_DIR, app.node.tryGetContext('lambdaBuildDir') || path.join(REPO_ROOT, '.lambda-build'));

buildStacks(app, { account, hostedZoneId, lambdaBuildDir });
