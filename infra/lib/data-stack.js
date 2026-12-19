// 置き場のスタック（東京）（FR2、FR2.1、FR6.1、NFR3.5、NFR3.6、NFR4.2、NFR1.4）
// 写真と記録はイベントのあとも残すので、スタックを消しても資源は残す（RETAIN）。
// アプリのスタックと分けて、アプリを作り直しても写真に触れないようにする。
import { Stack, RemovalPolicy, Duration } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';

export class DataStack extends Stack {
  constructor(scope, id, props) {
    super(scope, id, props);

    // 写真の S3：非公開、SSE-S3、バージョニング。
    // 現在の版を消す決まりは付けない（記録に載った写真まで消えるため。reliability-design.md）。
    this.photosBucket = new s3.Bucket(this, 'PhotosBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      lifecycleRules: [
        {
          id: 'expire-noncurrent-and-incomplete',
          noncurrentVersionExpiration: Duration.days(30),
          abortIncompleteMultipartUploadAfter: Duration.days(7),
        },
      ],
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // 記録と番号の表：pk（文字列）と sk（数値）。
    //   番号の数え上げ: pk="counter", sk=0, n=最後に使った番号
    //   写真の記録:     pk="photo",   sk=番号, team, score, file, createdAt
    this.table = new dynamodb.Table(this, 'PhotosTable', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.NUMBER },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      // 暗号化は AWS 所有の鍵（標準、無料）
      encryption: dynamodb.TableEncryption.DEFAULT,
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });
  }
}
