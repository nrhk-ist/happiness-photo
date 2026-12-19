// 証明書のスタック（us-east-1）（FR3、NFR4.5）
// CloudFront は us-east-1 の証明書しか使えない。東京のアプリのスタックへは
// crossRegionReferences で渡す。
import { Stack } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as route53 from 'aws-cdk-lib/aws-route53';

export class CertStack extends Stack {
  constructor(scope, id, props) {
    super(scope, id, props);
    const { hostedZone, domainName } = props;

    const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', hostedZone);

    // DNS で確認する（確認のレコードを CDK が Route 53 に足す）。自動で更新される
    this.certificate = new acm.Certificate(this, 'Certificate', {
      domainName,
      validation: acm.CertificateValidation.fromDns(zone),
    });
  }
}
