// Token shapes for mask.mjs, copied from gitleaks v8.30.1, config/gitleaks.toml (github.com/gitleaks/gitleaks). One is
// changed: vault-service-token lost its old form, s.<24 letters or digits>, which takes code (s.replaceEverySecretInText).
// Taken: each rule whose regex knows a token by its own shape. Left out:
// - the rules that need a name and a sign in front (their regex holds "(?:=|>|:{1,3}="): the names in mask.mjs do that job;
// - private-key, curl-auth-header, curl-auth-user and sidekiq-sensitive-url: mask.mjs has a wider pattern for each;
// - nuget-config-password, freemius-secret-key and kubernetes-secret-yaml: they need the text around the value;
// - sourcegraph-access-token, which takes every commit SHA, and flutterwave-public-key, which is no secret.
// To update: replace the rows with those of the newer gitleaks.toml by the same rule, then run mask.test.mjs.
//
// MIT License
//
// Copyright (c) 2019 Zachary Rice
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

const RULES = [
  ["1password-secret-key", String.raw`\bA3-[A-Z0-9]{6}-(?:(?:[A-Z0-9]{11})|(?:[A-Z0-9]{6}-[A-Z0-9]{5}))-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}\b`],
  ["1password-service-account-token", String.raw`ops_eyJ[a-zA-Z0-9+/]{250,}={0,3}`],
  ["adobe-client-secret", String.raw`\b(p8e-(?i)[a-z0-9]{32})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["age-secret-key", String.raw`AGE-SECRET-KEY-1[QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L]{58}`],
  ["airtable-personnal-access-token", String.raw`\b(pat[[:alnum:]]{14}\.[a-f0-9]{64})\b`],
  ["alibaba-access-key-id", String.raw`\b(LTAI(?i)[a-z0-9]{20})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["anthropic-admin-api-key", String.raw`\b(sk-ant-admin01-[a-zA-Z0-9_\-]{93}AA)(?:[\x60'"\s;]|\\[nr]|$)`],
  ["anthropic-api-key", String.raw`\b(sk-ant-api03-[a-zA-Z0-9_\-]{93}AA)(?:[\x60'"\s;]|\\[nr]|$)`],
  ["artifactory-api-key", String.raw`\bAKCp[A-Za-z0-9]{69}\b`],
  ["artifactory-reference-token", String.raw`\bcmVmd[A-Za-z0-9]{59}\b`],
  ["authress-service-client-access-key", String.raw`\b((?:sc|ext|scauth|authress)_(?i)[a-z0-9]{5,30}\.[a-z0-9]{4,6}\.(?-i:acc)[_-][a-z0-9-]{10,32}\.[a-z0-9+/_=-]{30,120})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["aws-access-token", String.raw`\b((?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16})\b`],
  ["aws-amazon-bedrock-api-key-long-lived", String.raw`\b(ABSK[A-Za-z0-9+/]{109,269}={0,2})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["aws-amazon-bedrock-api-key-short-lived", String.raw`bedrock-api-key-YmVkcm9jay5hbWF6b25hd3MuY29t`],
  ["azure-ad-client-secret", String.raw`(?:^|[\\'"\x60\s>=:(,)])([a-zA-Z0-9_~.]{3}\dQ~[a-zA-Z0-9_~.-]{31,34})(?:$|[\\'"\x60\s<),])`],
  ["clickhouse-cloud-api-secret-key", String.raw`\b(4b1d[A-Za-z0-9]{38})\b`],
  ["clojars-api-token", String.raw`(?i)CLOJARS_[a-z0-9]{60}`],
  ["cloudflare-origin-ca-key", String.raw`\b(v1\.0-[a-f0-9]{24}-[a-f0-9]{146})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["databricks-api-token", String.raw`\b(dapi[a-f0-9]{32}(?:-\d)?)(?:[\x60'"\s;]|\\[nr]|$)`],
  ["digitalocean-access-token", String.raw`\b(doo_v1_[a-f0-9]{64})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["digitalocean-pat", String.raw`\b(dop_v1_[a-f0-9]{64})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["digitalocean-refresh-token", String.raw`(?i)\b(dor_v1_[a-f0-9]{64})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["doppler-api-token", String.raw`dp\.pt\.(?i)[a-z0-9]{43}`],
  ["duffel-api-token", String.raw`duffel_(?:test|live)_(?i)[a-z0-9_\-=]{43}`],
  ["dynatrace-api-token", String.raw`dt0c01\.(?i)[a-z0-9]{24}\.[a-z0-9]{64}`],
  ["easypost-api-token", String.raw`\bEZAK(?i)[a-z0-9]{54}\b`],
  ["easypost-test-api-token", String.raw`\bEZTK(?i)[a-z0-9]{54}\b`],
  ["facebook-access-token", String.raw`(?i)\b(\d{15,16}(\||%)[0-9a-z\-_]{27,40})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["facebook-page-access-token", String.raw`\b(EAA[MC](?i)[a-z0-9]{100,})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["flutterwave-encryption-key", String.raw`FLWSECK_TEST-(?i)[a-h0-9]{12}`],
  ["flutterwave-secret-key", String.raw`FLWSECK_TEST-(?i)[a-h0-9]{32}-X`],
  ["flyio-access-token", String.raw`\b((?:fo1_[\w-]{43}|fm1[ar]_[a-zA-Z0-9+\/]{100,}={0,3}|fm2_[a-zA-Z0-9+\/]{100,}={0,3}))(?:[\x60'"\s;]|\\[nr]|$)`],
  ["frameio-api-token", String.raw`fio-u-(?i)[a-z0-9\-_=]{64}`],
  ["gcp-api-key", String.raw`\b(AIza[\w-]{35})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["github-app-token", String.raw`(?:ghu|ghs)_[0-9a-zA-Z]{36}`],
  ["github-fine-grained-pat", String.raw`github_pat_\w{82}`],
  ["github-oauth", String.raw`gho_[0-9a-zA-Z]{36}`],
  ["github-pat", String.raw`ghp_[0-9a-zA-Z]{36}`],
  ["github-refresh-token", String.raw`ghr_[0-9a-zA-Z]{36}`],
  ["gitlab-cicd-job-token", String.raw`glcbt-[0-9a-zA-Z]{1,5}_[0-9a-zA-Z_-]{20}`],
  ["gitlab-deploy-token", String.raw`gldt-[0-9a-zA-Z_\-]{20}`],
  ["gitlab-feature-flag-client-token", String.raw`glffct-[0-9a-zA-Z_\-]{20}`],
  ["gitlab-feed-token", String.raw`glft-[0-9a-zA-Z_\-]{20}`],
  ["gitlab-incoming-mail-token", String.raw`glimt-[0-9a-zA-Z_\-]{25}`],
  ["gitlab-kubernetes-agent-token", String.raw`glagent-[0-9a-zA-Z_\-]{50}`],
  ["gitlab-oauth-app-secret", String.raw`gloas-[0-9a-zA-Z_\-]{64}`],
  ["gitlab-pat", String.raw`glpat-[\w-]{20}`],
  ["gitlab-pat-routable", String.raw`\bglpat-[0-9a-zA-Z_-]{27,300}\.[0-9a-z]{2}[0-9a-z]{7}\b`],
  ["gitlab-ptt", String.raw`glptt-[0-9a-f]{40}`],
  ["gitlab-rrt", String.raw`GR1348941[\w-]{20}`],
  ["gitlab-runner-authentication-token", String.raw`glrt-[0-9a-zA-Z_\-]{20}`],
  ["gitlab-runner-authentication-token-routable", String.raw`\bglrt-t\d_[0-9a-zA-Z_\-]{27,300}\.[0-9a-z]{2}[0-9a-z]{7}\b`],
  ["gitlab-scim-token", String.raw`glsoat-[0-9a-zA-Z_\-]{20}`],
  ["gitlab-session-cookie", String.raw`_gitlab_session=[0-9a-z]{32}`],
  ["grafana-api-key", String.raw`(?i)\b(eyJrIjoi[A-Za-z0-9]{70,400}={0,3})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["grafana-cloud-api-token", String.raw`(?i)\b(glc_[A-Za-z0-9+/]{32,400}={0,3})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["grafana-service-account-token", String.raw`(?i)\b(glsa_[A-Za-z0-9]{32}_[A-Fa-f0-9]{8})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["harness-api-key", String.raw`(?:pat|sat)\.[a-zA-Z0-9_-]{22}\.[a-zA-Z0-9]{24}\.[a-zA-Z0-9]{20}`],
  ["hashicorp-tf-api-token", String.raw`(?i)[a-z0-9]{14}\.(?-i:atlasv1)\.[a-z0-9\-_=]{60,70}`],
  ["heroku-api-key-v2", String.raw`\b((HRKU-AA[0-9a-zA-Z_-]{58}))(?:[\x60'"\s;]|\\[nr]|$)`],
  ["huggingface-access-token", String.raw`\b(hf_(?i:[a-z]{34}))(?:[\x60'"\s;]|\\[nr]|$)`],
  ["huggingface-organization-api-token", String.raw`\b(api_org_(?i:[a-z]{34}))(?:[\x60'"\s;]|\\[nr]|$)`],
  ["infracost-api-token", String.raw`\b(ico-[a-zA-Z0-9]{32})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["intra42-client-secret", String.raw`\b(s-s4t2(?:ud|af)-(?i)[abcdef0123456789]{64})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["jwt", String.raw`\b(ey[a-zA-Z0-9]{17,}\.ey[a-zA-Z0-9\/\\_-]{17,}\.(?:[a-zA-Z0-9\/\\_-]{10,}={0,2})?)(?:[\x60'"\s;]|\\[nr]|$)`],
  ["jwt-base64", String.raw`\bZXlK(?:(?P<alg>aGJHY2lPaU)|(?P<apu>aGNIVWlPaU)|(?P<apv>aGNIWWlPaU)|(?P<aud>aGRXUWlPaU)|(?P<b64>aU5qUWlP)|(?P<crit>amNtbDBJanBi)|(?P<cty>amRIa2lPaU)|(?P<epk>bGNHc2lPbn)|(?P<enc>bGJtTWlPaU)|(?P<jku>cWEzVWlPaU)|(?P<jwk>cWQyc2lPb)|(?P<iss>cGMzTWlPaU)|(?P<iv>cGRpSTZJ)|(?P<kid>cmFXUWlP)|(?P<key_ops>clpYbGZiM0J6SWpwY)|(?P<kty>cmRIa2lPaUp)|(?P<nonce>dWIyNWpaU0k2)|(?P<p2c>d01tTWlP)|(?P<p2s>d01uTWlPaU)|(?P<ppt>d2NIUWlPaU)|(?P<sub>emRXSWlPaU)|(?P<svt>emRuUWlP)|(?P<tag>MFlXY2lPaU)|(?P<typ>MGVYQWlPaUp)|(?P<url>MWNtd2l)|(?P<use>MWMyVWlPaUp)|(?P<ver>MlpYSWlPaU)|(?P<version>MlpYSnphVzl1SWpv)|(?P<x>NElqb2)|(?P<x5c>NE5XTWlP)|(?P<x5t>NE5YUWlPaU)|(?P<x5ts256>NE5YUWpVekkxTmlJNkl)|(?P<x5u>NE5YVWlPaU)|(?P<zip>NmFYQWlPaU))[a-zA-Z0-9\/\\_+\-\r\n]{40,}={0,2}`],
  ["linear-api-key", String.raw`lin_api_(?i)[a-z0-9]{40}`],
  ["maxmind-license-key", String.raw`\b([A-Za-z0-9]{6}_[A-Za-z0-9]{29}_mmk)(?:[\x60'"\s;]|\\[nr]|$)`],
  ["microsoft-teams-webhook", String.raw`https://[a-z0-9]+\.webhook\.office\.com/webhookb2/[a-z0-9]{8}-([a-z0-9]{4}-){3}[a-z0-9]{12}@[a-z0-9]{8}-([a-z0-9]{4}-){3}[a-z0-9]{12}/IncomingWebhook/[a-z0-9]{32}/[a-z0-9]{8}-([a-z0-9]{4}-){3}[a-z0-9]{12}`],
  ["notion-api-token", String.raw`\b(ntn_[0-9]{11}[A-Za-z0-9]{32}[A-Za-z0-9]{3})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["npm-access-token", String.raw`(?i)\b(npm_[a-z0-9]{36})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["octopus-deploy-api-key", String.raw`\b(API-[A-Z0-9]{26})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["openai-api-key", String.raw`\b(sk-(?:proj|svcacct|admin)-(?:[A-Za-z0-9_-]{74}|[A-Za-z0-9_-]{58})T3BlbkFJ(?:[A-Za-z0-9_-]{74}|[A-Za-z0-9_-]{58})\b|sk-[a-zA-Z0-9]{20}T3BlbkFJ[a-zA-Z0-9]{20})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["openshift-user-token", String.raw`\b(sha256~[\w-]{43})(?:[^\w-]|\z)`],
  ["perplexity-api-key", String.raw`\b(pplx-[a-zA-Z0-9]{48})(?:[\x60'"\s;]|\\[nr]|$|\b)`],
  ["planetscale-api-token", String.raw`\b(pscale_tkn_(?i)[\w=\.-]{32,64})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["planetscale-oauth-token", String.raw`\b(pscale_oauth_[\w=\.-]{32,64})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["planetscale-password", String.raw`(?i)\b(pscale_pw_(?i)[\w=\.-]{32,64})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["postman-api-token", String.raw`\b(PMAK-(?i)[a-f0-9]{24}\-[a-f0-9]{34})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["prefect-api-token", String.raw`\b(pnu_[a-zA-Z0-9]{36})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["pulumi-api-token", String.raw`\b(pul-[a-f0-9]{40})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["pypi-upload-token", String.raw`pypi-AgEIcHlwaS5vcmc[\w-]{50,1000}`],
  ["readme-api-token", String.raw`\b(rdme_[a-z0-9]{70})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["rubygems-api-token", String.raw`\b(rubygems_[a-f0-9]{48})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["scalingo-api-token", String.raw`\b(tk-us-[\w-]{48})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["sendgrid-api-token", String.raw`\b(SG\.(?i)[a-z0-9=_\-\.]{66})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["sendinblue-api-token", String.raw`\b(xkeysib-[a-f0-9]{64}\-(?i)[a-z0-9]{16})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["sentry-org-token", String.raw`\bsntrys_eyJpYXQiO[a-zA-Z0-9+/]{10,200}(?:LCJyZWdpb25fdXJs|InJlZ2lvbl91cmwi|cmVnaW9uX3VybCI6)[a-zA-Z0-9+/]{10,200}={0,2}_[a-zA-Z0-9+/]{43}(?:[^a-zA-Z0-9+/]|\z)`],
  ["sentry-user-token", String.raw`\b(sntryu_[a-f0-9]{64})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["settlemint-application-access-token", String.raw`\b(sm_aat_[a-zA-Z0-9]{16})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["settlemint-personal-access-token", String.raw`\b(sm_pat_[a-zA-Z0-9]{16})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["settlemint-service-access-token", String.raw`\b(sm_sat_[a-zA-Z0-9]{16})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["shippo-api-token", String.raw`\b(shippo_(?:live|test)_[a-fA-F0-9]{40})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["shopify-access-token", String.raw`shpat_[a-fA-F0-9]{32}`],
  ["shopify-custom-access-token", String.raw`shpca_[a-fA-F0-9]{32}`],
  ["shopify-private-app-access-token", String.raw`shppa_[a-fA-F0-9]{32}`],
  ["shopify-shared-secret", String.raw`shpss_[a-fA-F0-9]{32}`],
  ["slack-app-token", String.raw`(?i)xapp-\d-[A-Z0-9]+-\d+-[a-z0-9]+`],
  ["slack-bot-token", String.raw`xoxb-[0-9]{10,13}-[0-9]{10,13}[a-zA-Z0-9-]*`],
  ["slack-config-access-token", String.raw`(?i)xoxe.xox[bp]-\d-[A-Z0-9]{163,166}`],
  ["slack-config-refresh-token", String.raw`(?i)xoxe-\d-[A-Z0-9]{146}`],
  ["slack-legacy-bot-token", String.raw`xoxb-[0-9]{8,14}-[a-zA-Z0-9]{18,26}`],
  ["slack-legacy-token", String.raw`xox[os]-\d+-\d+-\d+-[a-fA-F\d]+`],
  ["slack-legacy-workspace-token", String.raw`xox[ar]-(?:\d-)?[0-9a-zA-Z]{8,48}`],
  ["slack-user-token", String.raw`xox[pe](?:-[0-9]{10,13}){3}-[a-zA-Z0-9-]{28,34}`],
  ["slack-webhook-url", String.raw`(?:https?://)?hooks.slack.com/(?:services|workflows|triggers)/[A-Za-z0-9+/]{43,56}`],
  ["square-access-token", String.raw`\b((?:EAAA|sq0atp-)[\w-]{22,60})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["stripe-access-token", String.raw`\b((?:sk|rk)_(?:test|live|prod)_[a-zA-Z0-9]{10,99})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["twilio-api-key", String.raw`SK[0-9a-fA-F]{32}`],
  ["vault-batch-token", String.raw`\b(hvb\.[\w-]{138,300})(?:[\x60'"\s;]|\\[nr]|$)`],
  ["vault-service-token", String.raw`\b((?:hvs\.[\w-]{90,120}))(?:[\x60'"\s;]|\\[nr]|$)`],
];

// Go's regex syntax in JavaScript's. A mask may hide too much, so a rule with a case-insensitive part ignores case as a
// whole, and the character that must follow a token goes: "AIza...&x=1" and "AIza...," are masked too, with any rest of
// the token behind the shape.
const REST = String.raw`(?:[\w=-]|\.(?=\w))*`;
export const TOKEN_SHAPES = RULES.map(([, re]) => new RegExp(re
  .replace(/^\(\?:\^\|/, "(?<=^|")
  .replace(/\(\?:(?:\$\|)?\[[^\]]*\](?:\|\\\\\[nr\]|\|\\z|\|\$|\|\\b)*\)$/, "")
  .replaceAll("[[:alnum:]]", "[A-Za-z0-9]")
  .replaceAll("(?P<", "(?<")
  .replace(/\(\?-?i\)/g, "")
  .replace(/\(\?-?i:/g, "(?:") + REST, /\(\?i/.test(re) ? "gi" : "g"));
