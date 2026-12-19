// アプリのスタック（東京）（FR1、FR1.2、FR3、FR3.1、FR5、NFR1.2〜NFR1.5、NFR2.4、NFR2.6、
// NFR3.1、NFR3.2、NFR3.8、NFR4.2、NFR4.5、NFR4.6、NFR4.8、NFR6.1、NFR6.3、NFR6.4）
//
// photo.ntalab.foo → CloudFront
//   /static/*、/vendor/*  → 部品の S3（OAC、キャッシュする）
//   それ以外すべて         → API Gateway HTTP API → Lambda（キャッシュしない）
import { Stack, Duration, CfnOutput, Fn, RemovalPolicy } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import { HttpApi } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { config } from '../config.js';

export class AppStack extends Stack {
  constructor(scope, id, props) {
    super(scope, id, props);
    const { hostedZone, domainName, certificate, photosBucket, table, lambdaBuildDir } = props;

    // ---- 部品の S3（画面の JS・CSS と face-api のモデル）----
    // 非公開。CloudFront の OAC だけが読める。中身は GitHub Actions が aws s3 sync で書く。
    const assetsBucket = new s3.Bucket(this, 'AssetsBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // ---- Lambda（1周目の Express を載せたもの）----
    const logGroup = new logs.LogGroup(this, 'FnLogGroup', {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const eventKeyParamArn = this.formatArn({
      service: 'ssm',
      resource: 'parameter',
      resourceName: config.eventKeyParam.replace(/^\//, ''),
    });

    const fn = new lambda.Function(this, 'Fn', {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(15),
      handler: 'server/lambda.handler',
      code: lambda.Code.fromAsset(lambdaBuildDir),
      logGroup,
      environment: {
        EVENT_KEY_PARAM: config.eventKeyParam,
        PUBLIC_BASE_URL: `https://${domainName}`,
        PHOTOS_BUCKET: photosBucket.bucketName,
        TABLE_NAME: table.tableName,
      },
      description: 'happiness-photo app (Express on Lambda)',
    });

    // 写真の S3 は photos/* だけを読み書き・削除できる（R-02）。バケット全体には許さない
    fn.addToRolePolicy(new iam.PolicyStatement({
      sid: 'PhotosObjects',
      actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
      resources: [photosBucket.arnForObjects('photos/*')],
    }));
    // 記録と番号の表（この表だけ）
    table.grantReadWriteData(fn);
    // 鍵の SSM パラメータ（この1つだけ。名前だけを知っていて、値は構成に残らない）
    fn.addToRolePolicy(new iam.PolicyStatement({
      sid: 'EventKeyParameter',
      actions: ['ssm:GetParameter'],
      resources: [eventKeyParamArn],
    }));

    // ---- API Gateway HTTP API ----
    const api = new HttpApi(this, 'HttpApi', {
      description: 'happiness-photo API (behind CloudFront)',
      createDefaultStage: false,
      defaultIntegration: new HttpLambdaIntegration('LambdaIntegration', fn, {
        timeout: Duration.seconds(15),
      }),
    });
    // 流量の上限：1秒に 20 件、一時的に 40 件まで（NFR3.2）
    api.addStage('DefaultStage', {
      stageName: '$default',
      autoDeploy: true,
      throttle: { rateLimit: 20, burstLimit: 40 },
    });
    // https://<id>.execute-api.<region>.amazonaws.com からホストの部分を取り出す
    const apiDomain = Fn.select(2, Fn.split('/', api.apiEndpoint));

    // ---- CloudFront ----
    const assetsOrigin = origins.S3BucketOrigin.withOriginAccessControl(assetsBucket);
    // 部品：CloudFront は 1日持つ（ブラウザへは S3 のオブジェクトの Cache-Control: max-age=300）
    const staticCachePolicy = new cloudfront.CachePolicy(this, 'StaticCachePolicy', {
      comment: 'happiness-photo /static/* (1 day)',
      minTtl: Duration.days(1),
      defaultTtl: Duration.days(1),
      maxTtl: Duration.days(1),
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });
    // face-api の JS とモデル：7日
    const vendorCachePolicy = new cloudfront.CachePolicy(this, 'VendorCachePolicy', {
      comment: 'happiness-photo /vendor/* (7 days)',
      minTtl: Duration.days(7),
      defaultTtl: Duration.days(7),
      maxTtl: Duration.days(7),
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });

    const distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: 'happiness-photo',
      domainNames: [domainName],
      certificate,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      // 既定（/e/*、/api/*、/api/healthz、それ以外）：鍵入りの URL の返事を残さないため、キャッシュしない
      defaultBehavior: {
        origin: new origins.HttpOrigin(apiDomain, {
          protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
        }),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        compress: true,
      },
      additionalBehaviors: {
        '/static/*': {
          origin: assetsOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
          cachePolicy: staticCachePolicy,
          compress: true,
        },
        '/vendor/*': {
          origin: assetsOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
          cachePolicy: vendorCachePolicy,
          compress: true,
        },
      },
    });

    // ---- Route 53：photo.ntalab.foo を CloudFront へ ----
    const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', hostedZone);
    const aliasTarget = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
    new route53.ARecord(this, 'AliasA', { zone, recordName: domainName, target: aliasTarget });
    new route53.AaaaRecord(this, 'AliasAAAA', { zone, recordName: domainName, target: aliasTarget });

    // ---- 配る用のロールに、この部品の S3 とこの配信だけを許す（R-01：名前で絞る）----
    const deployRole = iam.Role.fromRoleName(this, 'GitHubDeployRole', config.deployRoleName);
    new iam.Policy(this, 'GitHubDeployAssetsPolicy', {
      roles: [deployRole],
      statements: [
        new iam.PolicyStatement({
          sid: 'ListAssetsBucket',
          actions: ['s3:ListBucket'],
          resources: [assetsBucket.bucketArn],
        }),
        new iam.PolicyStatement({
          sid: 'WriteAssets',
          actions: ['s3:PutObject', 's3:GetObject'],
          resources: [assetsBucket.arnForObjects('*')],
        }),
        new iam.PolicyStatement({
          sid: 'InvalidateDistribution',
          actions: ['cloudfront:CreateInvalidation', 'cloudfront:GetInvalidation'],
          resources: [distribution.distributionArn],
        }),
      ],
    });

    // ---- AWS Budgets：アカウント全体で月 3 ドル（NFR1.3、NFR6.4）----
    // 宛先は setup.sh が SSM に入れた値を、配るときに参照する（リポジトリに書かない。R-02）
    const budgetEmail = ssm.StringParameter.valueForStringParameter(this, config.budgetEmailParam);
    const subscribers = [{ subscriptionType: 'EMAIL', address: budgetEmail }];
    new budgets.CfnBudget(this, 'MonthlyBudget', {
      budget: {
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: config.budgetUsd, unit: 'USD' },
      },
      notificationsWithSubscribers: [
        {
          notification: {
            notificationType: 'ACTUAL',
            comparisonOperator: 'GREATER_THAN',
            threshold: 80,
            thresholdType: 'PERCENTAGE',
          },
          subscribers,
        },
        {
          notification: {
            notificationType: 'FORECASTED',
            comparisonOperator: 'GREATER_THAN',
            threshold: 100,
            thresholdType: 'PERCENTAGE',
          },
          subscribers,
        },
      ],
    });

    // ---- 出力（GitHub Actions が読む）----
    new CfnOutput(this, 'AssetsBucketName', { value: assetsBucket.bucketName });
    new CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
    new CfnOutput(this, 'FunctionName', { value: fn.functionName });

    this.assetsBucket = assetsBucket;
    this.distribution = distribution;
    this.fn = fn;
  }
}
