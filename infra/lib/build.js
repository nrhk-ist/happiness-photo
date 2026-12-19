// 3つのスタックを組み立てる（bin/app.js とテストで同じものを使う）
// ①HappinessPhotoCert（us-east-1）②HappinessPhotoData（東京）③HappinessPhotoApp（東京）
import { Tags } from 'aws-cdk-lib';
import { config } from '../config.js';
import { CertStack } from './cert-stack.js';
import { DataStack } from './data-stack.js';
import { AppStack } from './app-stack.js';

export function buildStacks(app, { account, hostedZoneId, lambdaBuildDir }) {
  if (!account) throw new Error('buildStacks: account がありません');
  if (!hostedZoneId) throw new Error('buildStacks: hostedZoneId がありません');
  if (!lambdaBuildDir) throw new Error('buildStacks: lambdaBuildDir がありません');

  const hostedZone = { hostedZoneId, zoneName: config.hostedZoneName };

  const cert = new CertStack(app, config.stackNames.cert, {
    env: { account, region: config.certRegion },
    crossRegionReferences: true,
    hostedZone,
    domainName: config.domainName,
    description: 'happiness-photo: CloudFront certificate (us-east-1)',
  });

  const data = new DataStack(app, config.stackNames.data, {
    env: { account, region: config.region },
    description: 'happiness-photo: photos bucket and table',
  });

  const appStack = new AppStack(app, config.stackNames.app, {
    env: { account, region: config.region },
    crossRegionReferences: true,
    hostedZone,
    domainName: config.domainName,
    certificate: cert.certificate,
    photosBucket: data.photosBucket,
    table: data.table,
    lambdaBuildDir,
    description: 'happiness-photo: CloudFront, API, Lambda, budget',
  });
  appStack.addStackDependency(cert);
  appStack.addStackDependency(data);

  for (const [key, value] of Object.entries(config.tags)) {
    Tags.of(app).add(key, value);
  }

  return { cert, data, app: appStack };
}
