// 構成の決まった値を1か所にまとめる（FR3、FR4、NFR1.2）
// ドメインやリージョンを変えるときは、ここだけを直す。
// 秘密の値（鍵、メールの宛先）はここに書かない。SSM の名前だけを持つ。

export const config = {
  // GitHub のリポジトリ（OIDC の信頼の条件で使う。infra/bootstrap/github-oidc.yaml と同じ値）
  githubRepo: 'nrhk-ist/happiness-photo',
  // 公開の URL のドメインと、既存の Route 53 のホストゾーン
  domainName: 'photo.ntalab.foo',
  hostedZoneName: 'ntalab.foo',
  // 置き場所：東京。CloudFront の証明書だけ us-east-1（AWS の決まり）
  region: 'ap-northeast-1',
  certRegion: 'us-east-1',
  // スタックの名前
  stackNames: {
    cert: 'HappinessPhotoCert',
    data: 'HappinessPhotoData',
    app: 'HappinessPhotoApp',
  },
  // 最初の準備（setup.sh）で作るもの。CDK は名前だけを参照する
  eventKeyParam: '/happiness-photo/event-key',
  budgetEmailParam: '/happiness-photo/budget-email',
  deployRoleName: 'happiness-photo-github-deploy',
  // 費用の目安（月 3 ドル、約 450 円。NFR1.3）
  budgetUsd: 3,
  // すべての資源に付けるタグ
  tags: { Project: 'happiness-photo' },
};
