#!/usr/bin/env bash
# 幸せ度フォトの最初の準備（FR4.1、NFR4.3、NFR4.7、NFR4.8、NFR6.4）
# 本人が AWS CloudShell で一度だけ実行する（何度実行しても同じ結果になる。すでにあるものは作らない）:
#
#   curl -fsSL https://raw.githubusercontent.com/nrhk-ist/happiness-photo/main/infra/bootstrap/setup.sh | bash
#
# ブランチのものを使うときは、URL の main をブランチ名にして、REF も渡す:
#
#   curl -fsSL https://raw.githubusercontent.com/nrhk-ist/happiness-photo/<ブランチ>/infra/bootstrap/setup.sh | REF=<ブランチ> bash
#
# 環境変数（なくてよい）:
#   REF           github-oidc.yaml を読むブランチ（初期値 main）
#   BUDGET_EMAIL  予算アラートの宛先。なければ画面で聞く
#
# すること:
#   1. Route 53 の ntalab.foo のホストゾーンと、photo.ntalab.foo のレコードがないことを確かめる
#   2. GitHub の OIDC と配る用のロール（github-oidc.yaml）を CloudFormation で配る
#   3. cdk bootstrap を東京と us-east-1 で実行する（実行の権限は 2 の管理ポリシーに限る）
#   4. イベントの鍵がなければ作って SSM に SecureString で保存する（値は画面に出さない）
#   5. 予算アラートの宛先のメールを SSM に保存する
#   6. GitHub の変数に入れる値を表示する
#   7. 鍵入りの QR ページの URL を見るコマンドを案内する
set -euo pipefail

REPO="nrhk-ist/happiness-photo"
REF="${REF:-main}"
REGION="ap-northeast-1"
CERT_REGION="us-east-1"
DOMAIN="photo.ntalab.foo"
ZONE_NAME="ntalab.foo"
OIDC_STACK="HappinessPhotoGitHubOidc"
APP_STACK="HappinessPhotoApp"
EVENT_KEY_PARAM="/happiness-photo/event-key"
BUDGET_EMAIL_PARAM="/happiness-photo/budget-email"
OIDC_URL_HOST="token.actions.githubusercontent.com"

step() { printf '\n== %s\n' "$1"; }
fail() { printf '\n止まりました: %s\n' "$1" >&2; exit 1; }

command -v aws >/dev/null || fail "aws コマンドがありません。AWS CloudShell で実行してください。"
command -v npx >/dev/null || fail "npx（Node.js）がありません。AWS CloudShell で実行してください。"
command -v openssl >/dev/null || fail "openssl がありません。"

ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)" \
  || fail "AWS に入れていません。CloudShell を開き直してください。"
printf 'AWS アカウント: %s、リージョン: %s\n' "$ACCOUNT_ID" "$REGION"

stack_exists() {
  aws cloudformation describe-stacks --region "$1" --stack-name "$2" >/dev/null 2>&1
}

# ---- 1. ホストゾーンとレコードの確認 ----
step "1. Route 53 の ${ZONE_NAME} を確かめます"
ZONE_ID="$(aws route53 list-hosted-zones-by-name --dns-name "$ZONE_NAME" \
  --query "HostedZones[?Name=='${ZONE_NAME}.' && Config.PrivateZone==\`false\`].Id | [0]" --output text)"
if [ -z "$ZONE_ID" ] || [ "$ZONE_ID" = "None" ]; then
  fail "Route 53 に公開のホストゾーン ${ZONE_NAME} がありません。ドメインの設定を確かめてください。"
fi
ZONE_ID="${ZONE_ID#/hostedzone/}"
printf 'ホストゾーン: %s（ID %s）\n' "$ZONE_NAME" "$ZONE_ID"

EXISTING_RECORDS="$(aws route53 list-resource-record-sets --hosted-zone-id "$ZONE_ID" \
  --query "ResourceRecordSets[?Name=='${DOMAIN}.' && (Type=='A' || Type=='AAAA' || Type=='CNAME')].Type" --output text)"
if [ -n "$EXISTING_RECORDS" ] && [ "$EXISTING_RECORDS" != "None" ]; then
  if stack_exists "$REGION" "$APP_STACK"; then
    printf '%s のレコード（%s）は、すでに配ったアプリのものです。そのまま進みます。\n' "$DOMAIN" "$EXISTING_RECORDS"
  else
    fail "${DOMAIN} にすでにレコード（${EXISTING_RECORDS}）があります。ほかの用途で使っていないか確かめてください。"
  fi
else
  printf '%s のレコードはまだありません（ぶつかりません）。\n' "$DOMAIN"
fi

# ---- 2. GitHub の OIDC と配る用のロール ----
step "2. GitHub の OIDC と配る用のロールを用意します（スタック ${OIDC_STACK}）"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT
TEMPLATE="${WORK_DIR}/github-oidc.yaml"
curl -fsSL "https://raw.githubusercontent.com/${REPO}/${REF}/infra/bootstrap/github-oidc.yaml" -o "$TEMPLATE" \
  || fail "github-oidc.yaml を読めませんでした（REF=${REF}）。"

# ID プロバイダーは1つのアカウントに1つだけ。すでにこのスタックが持っていればそのまま、
# ほかで作ったものがあればそれを使う。
if stack_exists "$REGION" "$OIDC_STACK"; then
  CREATE_PROVIDER="$(aws cloudformation describe-stacks --region "$REGION" --stack-name "$OIDC_STACK" \
    --query "Stacks[0].Parameters[?ParameterKey=='CreateOidcProvider'].ParameterValue | [0]" --output text)"
  EXISTING_PROVIDER_ARN="$(aws cloudformation describe-stacks --region "$REGION" --stack-name "$OIDC_STACK" \
    --query "Stacks[0].Parameters[?ParameterKey=='ExistingOidcProviderArn'].ParameterValue | [0]" --output text)"
  [ "$EXISTING_PROVIDER_ARN" = "None" ] && EXISTING_PROVIDER_ARN=""
else
  EXISTING_PROVIDER_ARN="$(aws iam list-open-id-connect-providers \
    --query "OpenIDConnectProviderList[?ends_with(Arn, '/${OIDC_URL_HOST}')].Arn | [0]" --output text)"
  if [ -n "$EXISTING_PROVIDER_ARN" ] && [ "$EXISTING_PROVIDER_ARN" != "None" ]; then
    CREATE_PROVIDER="false"
    printf '既存の ID プロバイダーを使います: %s\n' "$EXISTING_PROVIDER_ARN"
  else
    CREATE_PROVIDER="true"
    EXISTING_PROVIDER_ARN=""
  fi
fi

aws cloudformation deploy --region "$REGION" --stack-name "$OIDC_STACK" \
  --template-file "$TEMPLATE" \
  --capabilities CAPABILITY_NAMED_IAM \
  --no-fail-on-empty-changeset \
  --tags Project=happiness-photo \
  --parameter-overrides \
    "GitHubRepo=${REPO}" \
    "HostedZoneId=${ZONE_ID}" \
    "CreateOidcProvider=${CREATE_PROVIDER}" \
    "ExistingOidcProviderArn=${EXISTING_PROVIDER_ARN}"

stack_output() {
  aws cloudformation describe-stacks --region "$REGION" --stack-name "$OIDC_STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue | [0]" --output text
}
DEPLOY_ROLE_ARN="$(stack_output DeployRoleArn)"
EXEC_POLICY_ARN="$(stack_output CfnExecPolicyArn)"

# ---- 3. cdk bootstrap ----
step "3. CDK の準備（cdk bootstrap）を東京と ${CERT_REGION} で実行します"
# 実行の権限は、管理者ではなく 2 の管理ポリシーに限る。--trust は付けない（同じアカウントだけ）。
npx -y aws-cdk@2 bootstrap \
  "aws://${ACCOUNT_ID}/${REGION}" "aws://${ACCOUNT_ID}/${CERT_REGION}" \
  --cloudformation-execution-policies "$EXEC_POLICY_ARN" \
  --tags Project=happiness-photo

# ---- 4. イベントの鍵 ----
step "4. イベントの鍵（SSM ${EVENT_KEY_PARAM}）を確かめます"
if aws ssm get-parameter --region "$REGION" --name "$EVENT_KEY_PARAM" --query Parameter.Name --output text >/dev/null 2>&1; then
  printf '鍵はすでにあります。変えません。\n'
else
  # 16 バイトの乱数を 16進の 32 文字にする（英数字だけなので URL に入れられる）。値は画面に出さない。
  EVENT_KEY_VALUE="$(openssl rand -hex 16)"
  aws ssm put-parameter --region "$REGION" --name "$EVENT_KEY_PARAM" --type SecureString \
    --value "$EVENT_KEY_VALUE" --description "happiness-photo event key" >/dev/null
  unset EVENT_KEY_VALUE
  printf '鍵を作って保存しました（値は表示しません）。\n'
fi

# ---- 5. 予算アラートの宛先 ----
step "5. 予算アラートの宛先（SSM ${BUDGET_EMAIL_PARAM}）を確かめます"
if aws ssm get-parameter --region "$REGION" --name "$BUDGET_EMAIL_PARAM" --query Parameter.Name --output text >/dev/null 2>&1; then
  printf '宛先はすでにあります。変えるときは、SSM の値を書きかえてから配り直してください。\n'
else
  if [ -z "${BUDGET_EMAIL:-}" ]; then
    # curl | bash で動かすと標準入力はこのスクリプト自身なので、画面（/dev/tty）から読む
    if [ -r /dev/tty ]; then
      read -r -p '予算アラート（月 3 ドル）を受け取るメールアドレス: ' BUDGET_EMAIL < /dev/tty
    else
      fail "メールアドレスを聞けませんでした。BUDGET_EMAIL=<アドレス> を付けて実行してください。"
    fi
  fi
  if ! printf '%s' "$BUDGET_EMAIL" | grep -Eq '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'; then
    fail "メールアドレスの形が正しくありません: ${BUDGET_EMAIL}"
  fi
  aws ssm put-parameter --region "$REGION" --name "$BUDGET_EMAIL_PARAM" --type String \
    --value "$BUDGET_EMAIL" --description "happiness-photo budget alert email" >/dev/null
  printf '宛先を保存しました。\n'
fi

# ---- 6. GitHub の変数 ----
step "6. GitHub の変数に入れる値（リポジトリの Settings → Secrets and variables → Actions → Variables）"
printf '  AWS_ACCOUNT_ID       %s\n' "$ACCOUNT_ID"
printf '  AWS_DEPLOY_ROLE_ARN  %s\n' "$DEPLOY_ROLE_ARN"
printf '  HOSTED_ZONE_ID       %s\n' "$ZONE_ID"
printf '（どれも秘密の値ではありません。Secrets ではなく Variables に入れてください）\n'

# ---- 7. QR ページの URL ----
step "7. 配り終わったら、QR ページの URL（鍵入り）は次のコマンドで表示できます"
cat <<EOF
  printf 'https://${DOMAIN}/e/%s/qr\n' "\$(aws ssm get-parameter --region ${REGION} --name ${EVENT_KEY_PARAM} --with-decryption --query Parameter.Value --output text)"
（鍵の入った URL です。人に見せたり、どこかに貼ったりしないでください）
EOF

printf '\n準備が終わりました。\n'
