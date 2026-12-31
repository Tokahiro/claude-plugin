// Unit tests for mask.mjs. Run: node --test plugins/lean-kit/scripts/mask.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { mask, maskJson } from "./mask.mjs";

test("masks named values, bearer tokens and bare tokens", () => {
  const cases = [
    ['export GITHUB_TOKEN="hunter2abc" && gh pr list', 'export GITHUB_TOKEN="***" && gh pr list'],
    ['curl -H "Authorization: Bearer eyJabc.def123" https://x', 'curl -H "Authorization: Bearer ***" https://x'],
    ["auth is Bearer eyJhbGci0iJ9.abc", "auth is Bearer ***"],
    ['{"api_key": "abc def"}', '{"api_key": "***"}'],
    ["password='p@ss word' next", "password='***' next"],
    ['{"command":"export GITHUB_TOKEN=\\"hunter2abc\\" && x"}', '{"command":"export GITHUB_TOKEN=\\"***\\" && x"}'],
    ["OPENAI_API_KEY=sk-abc123456789", "OPENAI_API_KEY=***"],
    ["aws_secret_access_key: wJalrXUtn", "aws_secret_access_key: ***"],
    ["push with ghp_ABCDEFGH12345678 now", "push with *** now"],
    ["curl -H token=abc x", "curl -H token=*** x"],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
});

test("leaves prose and plain code alone", () => {
  for (const t of ["The token budget is high and the key point is that", "a token count of 3", "key={item.id}"]) {
    assert.equal(mask(t), t);
  }
});

test("maskJson masks strings before escaping and hides values of secret-named keys", () => {
  assert.equal(maskJson({ command: 'export GITHUB_TOKEN="hunter2abc"' }), '{"command":"export GITHUB_TOKEN=\\"***\\""}');
  assert.equal(maskJson({ headers: { Authorization: "x y z", n: 1 } }), '{"headers":{"Authorization":"***","n":1}}');
});

test("second review: flags, name endings, unclosed quotes, escapes, typed values, Bearer prose", () => {
  const cases = [
    ["mysql --password hunter2 db", "mysql --password *** db"],
    ["gh auth login --token abc123def", "gh auth login --token ***"],
    ["npm config set _authToken=abc123", "npm config set _authToken=***"],
    ['export API_TOKEN="abc123secret\nnext', 'export API_TOKEN="***\nnext'],
    ["password='abc", "password='***"],
    ['{"token":"ab\\"cd"}', '{"token":"***"}'],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
  for (const t of ['{"input_tokens":1200,"cache_read_input_tokens":500}', "max_tokens: 4096", "tokenizer: bpe", "secretary: Jane",
    "if (token === undefined)", "Bearer authentication is used", "sort_key=name", "ls --token-file x"]) assert.equal(mask(t), t);
  assert.equal(maskJson({ password: 12345678, token: ["abc123"], max_tokens: 4096 }), '{"password":"***","token":"***","max_tokens":4096}');
});

test("any _KEY variable in capitals is masked; an & ends a value only in a URL query", () => {
  const cases = [
    ["STRIPE_KEY=abc123 npm start", "STRIPE_KEY=*** npm start"],
    ["export SSH_KEY='a b'", "export SSH_KEY='***'"],
    ['{"SUPABASE_ANON_KEY": "abc"}', '{"SUPABASE_ANON_KEY": "***"}'],
    ["STRIPE_KEY: Bearer abcdefg", "STRIPE_KEY: Bearer ***"],
    ["SIGNING_KEY: BEARER abc123def456", "SIGNING_KEY: ***"],
    ["MY_KEY=--password hunter2", "MY_KEY=*** ***"],
    ["password=abc&def next", "password=*** next"],
    ["PASSWORD=ab&cd=ef", "PASSWORD=***"],
    ["mysql --password abc&def db", "mysql --password *** db"],
    ["https://x/cb?access_token=abc&state=1", "https://x/cb?access_token=***&state=1"],
    ["grant=x&client_secret=abc&api_key=def&code=2", "grant=x&client_secret=***&api_key=***&code=2"],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
  for (const t of ["cache_key=abc", "if (STRIPE_KEY == x)", "HKEY_LOCAL_MACHINE: x", "KEYBOARD=de"]) assert.equal(mask(t), t);
  assert.equal(maskJson({ env: { STRIPE_KEY: "abc", sort_key: "name" } }), '{"env":{"STRIPE_KEY":"***","sort_key":"name"}}');
});

test("other signs, unknown Authorization schemes, brackets, string types and PEM keys", () => {
  const cases = [
    ['curl -H "Authorization: ApiKey s3cret" -H "X: y"', 'curl -H "Authorization: ***" -H "X: y"'],
    ["authorization: AWS4-HMAC-SHA256 Credential=AK/x, Signature=99\nnext", "authorization: ***\nnext"],
    ['Authorization: OAuth oauth_token="ab", oauth_version="1.0"\nnext', "Authorization: ***\nnext"],
    ['Authorization: Digest username=\\"bob\\", response=\\"ab\\"\\nnext', "Authorization: ***\\nnext"],
    ['Authorization: Token token="ab", nonce="c"\nnext', "Authorization: Token ***\nnext"],
    ['-H "Authorization: api_key=ab" -H "X: y"', '-H "Authorization: ***" -H "X: y"'],
    ['Authorization: Digest realm="bob\'s", response="ab"', "Authorization: ***"],
    ['Authorization: "ab" next', 'Authorization: "***" next'],
    ["<cited>Authorization: ApiKey ab</cited> <note>password=ab</note>", "<cited>Authorization: ***</cited> <note>password=***</note>"],
    ['Authorization: Bearer "a b" next', "Authorization: Bearer ***"],
    ['{"log":"x Authorization: Bearer ab","n":1}', '{"log":"x Authorization: Bearer ***","n":1}'],
    ['{"h":"Authorization: Basic dXNl=","password":"ab"}', '{"h":"Authorization: Basic ***":"***"}'],
    ["Proxy-Authorization: Basic dXNlcg==", "Proxy-Authorization: Basic ***"],
    ['password := "a b"', 'password := "***"'],
    ["'password' => 'a b', 'user' => 'c'", "'password' => '***', 'user' => 'c'"],
    ['os.environ["API_KEY"] = "abc"', 'os.environ["API_KEY"] = "***"'],
    ['const API_KEY: &str = "abc";', 'const API_KEY: &str = "***";'],
    ["password: hunter2=abc", "password: ***"],
    ['PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----\nMIIE\nab+/=\n-----END RSA PRIVATE KEY-----" next', 'PRIVATE_KEY="***" next'],
    [`x -----BEGIN PRIVATE KEY-----\\n${"A".repeat(64)}\\n${"B".repeat(64)}`, "x ***"],
    ["the -----BEGIN PRIVATE KEY----- line is missing", "the *** line is missing"],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
  for (const t of ["if (token === x)", "token !== y", "-----BEGIN CERTIFICATE-----\nMIIE"]) assert.equal(mask(t), t);
});

test("names that end in key are masked in any case, less those that name no secret", () => {
  const cases = [
    ["stripe_key=abc next", "stripe_key=*** next"],
    ["Ocp-Apim-Subscription-Key: abc", "Ocp-Apim-Subscription-Key: ***"],
    ['stripeKey: "abc"', 'stripeKey: "***"'],
    ["deploy --stripe-key abc x", "deploy --stripe-key *** x"],
    ['{cache_key: {stripe_key: "abc"}}', '{cache_key: {stripe_key: "***"}}'],
    ["resort_key=abc", "resort_key=***"],
    // Azure calls account secrets primary and query keys; in capitals every name counts.
    ["primary_key=abc", "primary_key=***"],
    ["CACHE_KEY=abc", "CACHE_KEY=***"],
    ["--stripe-key = abc", "--stripe-key = ***"],
    ["send x-api-key abc now", "send x-api-key *** now"],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
  for (const t of ["my_sort_key=a", "cacheKey: a", "testCacheKey=a", "public_key=a", "monkey=a", "--key a", "--sort-key a"]) assert.equal(mask(t), t);
  assert.equal(maskJson({ stripe_key: "abc", rowKey: "r1" }), '{"stripe_key":"***","rowKey":"r1"}');
});

test("HTML-escaped text is masked as what it says and stays escaped", () => {
  const cases = [
    ["password=&#34;x y&#34; and &#39;", "password=&#34;***&#34; and &#39;"],
    ["password=&#39;x y&#39; next", "password=&#39;***&#39; next"],
    ["&#34;api_key&#34;: &#34;x&#34;", "&#34;api_key&#34;: &#34;***&#34;"],
    ["{\\&#34;authorization\\&#34;: \\&#34;Bearer ab\\&#34;}", "{\\&#34;authorization\\&#34;: \\&#34;***\\&#34;}"],
    ["{\\&#34;password\\&#34;: \\&#34;a b\\&#34;}", "{\\&#34;password\\&#34;: \\&#34;***\\&#34;}"],
    ["password=a&amp;b next", "password=*** next"],
    ["&#34;password=ab&#34; next", "&#34;password=***&#34; next"],
    ["password =&gt; &#34;a b&#34;", "password =&gt; &#34;***&#34;"],
    ["https://x/?a=1&amp;token=ab&amp;p=2", "https://x/?a=1&amp;token=***&amp;p=2"],
    // An entity inside real quotes, and escaped markup beside a secret: it must not turn into tags.
    ['<add password="p&quot;q" />', '<add password="***" />'],
    ["password=x &lt;cited author=&#34;user&#34;&gt;", "password=*** &lt;cited author=&#34;user&#34;&gt;"],
    // JSON text around escaped text doubles the backslash of an escaped quote, not the quote.
    ['{"t":"password=&#34;a\\\\&#34;b&#34; next"}', '{"t":"password=&#34;***&#34; next"}'],
    ['{"t":"\\\\&#34;password\\\\&#34;:\\\\&#34;a b\\\\&#34;,"}', '{"t":"\\\\&#34;password\\\\&#34;:\\\\&#34;***\\\\&#34;,"}'],
    ["&amp;#34;api_key&amp;#34;: &amp;#34;x&amp;#34;", "&amp;#34;api_key&amp;#34;: &amp;#34;***&amp;#34;"],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
  for (const t of ["a &amp;lt; b", "&#34;the token budget&#34;"]) assert.equal(mask(t), t);
});

test("an & ends a value after a URL's # and in dotted or bracketed query names; elsewhere the rest is hidden", () => {
  const cases = [
    ["https://x/cb#access_token=abc&state=1", "https://x/cb#access_token=***&state=1"],
    ["https://x/?user.token=abc&page=2", "https://x/?user.token=***&page=2"],
    ["/x?user[token]=abc&page=2", "/x?user[token]=***&page=2"],
    // A commented .env line and a shell command: "&" can belong to the value.
    ["#PASSWORD=ab&cd", "#PASSWORD=***"],
    ["cd x&&PASSWORD=ab&cd", "cd x&&PASSWORD=***"],
    ["TOKEN=abc&&npm test", "TOKEN=*** test"],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
});

test("escaped quotes at any JSON level, string prefixes, a tag-like password and a secret behind a scheme", () => {
  const header = '-H "Authorization: Digest nonce=\\"n\\", response=\\"ab\\"" next';
  const password = '{"password":"a\\"b","n":1}';
  const nested = (t, levels) => (levels ? nested(JSON.stringify({ t }), levels - 1) : t);
  for (const levels of [0, 1, 2, 3]) {
    assert.equal(mask(nested(header, levels)), nested('-H "Authorization: ***" next', levels), `header, level ${levels}`);
    assert.equal(mask(nested(password, levels)), nested('{"password":"***","n":1}', levels), `password, level ${levels}`);
  }
  const cases = [
    // The string around an unclosed quote ends it: the rest of the JSON stays.
    ['{"c":"-H \\"Authorization: Basic dXNl=\\" x","n":1}', '{"c":"-H \\"Authorization: Basic ***","n":1}'],
    ['{"password":"ab\\\\","user":"bob"}', '{"password":"***","user":"bob"}'],
    ['secret := Token token="ab"', "secret := ***"],
    ["password: Token abc next", "password: Token ***"],
    ["password=ab</Cd next", "password=*** next"],
    ["<p>password=ab</p>", "<p>password=***</p>"],
    ['SECRET_KEY = b"a b" # x', "SECRET_KEY = *** # x"],
    ["token=$'a b' next", "token=*** next"],
    ['password = @"a b";', "password = ***;"],
    ['API_KEY = rb"a b', "API_KEY = ***"],
    ["password=bu next", "password=*** next"],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
});

test("a YAML block value is masked with its lines; what is not indented under the name stays", () => {
  const cases = [
    ["password: |\n  a b\n\n    c\n  d\nuser: bob", "password: ***\nuser: bob"],
    ["a:\n  stripe_key: >-\n    ab\n    cd\n  user: bob", "a:\n  stripe_key: ***\n  user: bob"],
    ["- password: |+ # x\n    ab\n  user: bob\n- user: eve", "- password: ***\n  user: bob\n- user: eve"],
    ["- password: |\n    ab\n- user: eve", "- password: ***\n- user: eve"],
    ['"spring.password": |2\r\n  ab\r\nuser: bob', '"spring.password": ***\nuser: bob'],
    ["password: &gt;-\n  ab\nuser: bob", "password: ***\nuser: bob"],
    ["+  password: |\n+    ab\n+  user: bob", "+  password: ***\n+  user: bob"],
    ["-password: |\n-  ab\n+password: |\n+  cd\n region: eu", "-password: ***\n+password: ***\n region: eu"],
    ["12:password: |\n13-  ab\n14-user: bob", "12:password: ***\n14-user: bob"],
    ["a/c.yml:3:password: |\na/c.yml-4-  ab\na/c.yml-5-user: bob", "a/c.yml:3:password: ***\na/c.yml-5-user: bob"],
    // The first line is unchanged: a space stands in the sign column.
    [" db:\n   password: |\n     ab\n-    cd\n+    ef\n     gh\n   user: bob", " db:\n   password: ***\n   user: bob"],
    [" password: |\n-  ab\n\\ No newline at end of file\n+  cd\n\\ No newline at end of file", " password: ***\n\\ No newline at end of file"],
    // The new value goes on behind removed lines of other names.
    [" password: |\n   ab\n-  cd\n-user: bob\n+  ef\n+user: eve", " password: ***\n+user: eve"],
    ["db:\n  password: |\n    ab\n\n    cd\n  user: bob", "db:\n  password: ***\n  user: bob"],
    ["@@ -4,3 +4,3 @@ password: |\n   ab\n-  cd\n+  ef\n user: bob", "@@ -4,3 +4,3 @@ password: ***\n user: bob"],
    ["a.yml:  password: |\na.yml-    ab\na.yml-\na.yml-    cd\na.yml-  user: bob", "a.yml:  password: ***\na.yml-  user: bob"],
    ["my dir/a-1.yml:2:password: |\nmy dir/a-1.yml-3-  ab\nmy dir/a-1.yml-4-user: bob", "my dir/a-1.yml:2:password: ***\nmy dir/a-1.yml-4-user: bob"],
    ["C:\\x\\a.yml-12-password: |\nC:\\x\\a.yml-13-  ab\nC:\\x\\b.yml:1:  c: d", "C:\\x\\a.yml-12-password: ***\nC:\\x\\b.yml:1:  c: d"],
    // A name that looks like a place of grep is none, since the first line has no place.
    ["password: |\n  ab\nhost-1:\n  user: bob\n8080:\n  user: eve", "password: ***\nhost-1:\n  user: bob\n8080:\n  user: eve"],
    // As the Read tool prints it.
    ["     5\tpassword: |\n     6\t  ab\n     7\t\n     8\t  cd\n     9\tuser: bob", "     5\tpassword: ***\n     9\tuser: bob"],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
  for (const t of ["password: |\nuser: bob", "description: |\n  the token budget", "sort_key: |\n  name", "password:\n  min_length: 8"]) assert.equal(mask(t), t);
});

const x = (n) => "aB3dE5gH7jK9mN2pQ4rS6tU8vW1xY0zC".repeat(9).slice(0, n);
const SHAPES = {
  aws: "AKIAIOSFODNN7EXAMPLE", gitlab: `glpat-${x(20)}`, routable: `glpat-${x(27)}.01.0a1b2c3d4`, npm: `npm_${x(36)}`, google: `AIza${x(35)}`,
  jwt: `eyJ${x(20)}.eyJ${x(30)}.${x(43)}`, slackHook: `hooks.slack.com/services/${x(44)}`, huggingface: `hf_${"aBcDeFgHiJ".repeat(4).slice(0, 34)}`,
  sendgrid: `SG.${x(66)}`, stripe: `rk_live_${x(24)}`, azure: `abc1Q~${x(34)}`,
};

test("tokens of a known shape are masked without a name, also in front of & , and )", () => {
  for (const [what, t] of Object.entries(SHAPES)) {
    for (const [i, o] of [[`x ${t} y`, "x *** y"], [`"${t}"`, '"***"'], [`https://x/?key=${t}&a=1`, "https://x/?key=***&a=1"], [`(${t}), z`, "(***), z"], [`Take ${t}. Then`, "Take ***. Then"]]) {
      assert.equal(mask(i), o, what);
    }
  }
  for (const t of ["750138e4c1f0a2b3d4e5f60718293a4b5c6d7e8f", "sha512-qBOPGY0hYWXvJ6SvgvlmkDXDPRUPErs2cUBHEFGHIJKLMNOPQRSTUVWXYZabcdefghijk0123456789abcd==",
    "s.replaceEverySecretInText(t)", "123e4567-e89b-12d3-a456-426614174000", "npm_config_user_agent", "eyJhbGciOi"]) assert.equal(mask(t), t);
});

test("user and password in a URL and behind -u are masked", () => {
  const cases = [
    ["psql postgres://admin:hunter2pw@db.example/app", "psql postgres://admin:***@db.example/app"],
    ["redis://:ab@cache:6379/0", "redis://:***@cache:6379/0"],
    ["mongodb+srv://u:a@b@c.net/x?mail=d@e", "mongodb+srv://u:***@c.net/x?mail=d@e"],
    // A password with a sign that ends the host part goes up to the last "@".
    ["postgres://u:a/b#c@d@h/db", "postgres://u:***@h/db"],
    ["git clone https://bob:ab@github.com/a/b", "git clone https://***@github.com/a/b"],
    ["https://abc123@github.com/a", "https://***@github.com/a"],
    ['{"u":"https:\\/\\/bob:ab@x"}', '{"u":"https:\\/\\/***@x"}'],
    ["curl -u admin:hunter2 https://x", "curl -u *** https://x"],
    ["curl -sSu admin:hunter2 https://x", "curl -sSu *** https://x"],
    ['curl --user "admin:my pass" https://x', 'curl --user *** https://x'],
    ["curl -u admin:'my pass' https://x", "curl -u *** https://x"],
    ['curl --proxy-user="a:b" x', "curl --proxy-user=*** x"],
    ['{"c":"curl -u \\"admin:my pass\\" x"}', '{"c":"curl -u *** x"}'],
    ['{"c":"curl -u admin:ab","n":1}', '{"c":"curl -u ***","n":1}'],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
  for (const t of ["http://localhost:8080/a?mail=b@c", "ssh://git@github.com/a", "git@github.com:a/b", "https://medium.com/@bob", "git push -u origin main",
    "docker run -u 1000:1000 x", "sort -u a.txt", "https://x:8080/@y"]) assert.equal(mask(t), t);
});

test("more names: pass, pwd, passphrase, credentials, cookies and plurals", () => {
  const cases = [
    ["DB_PASS=s3cretpw", "DB_PASS=***"],
    ["MYSQL_PWD=ab mysql", "MYSQL_PWD=*** mysql"],
    ['auth: { user: "bob", pass: "a b" }', 'auth: { user: "bob", pass: "***" }'],
    ["openssl -passin pass:ab -in x", "openssl -passin pass:*** -in x"],
    ["Uid=sa;Pwd=ab; x", "Uid=sa;Pwd=***; x"],
    ["passphrase: s3cretpw", "passphrase: ***"],
    ["gpg --passphrase ab --sign", "gpg --passphrase *** --sign"],
    ["x --smtp-pass ab y", "x --smtp-pass *** y"],
    ["secrets: x y", "secrets: ***"],
    ["api_keys=x y", "api_keys=*** y"],
    ['{"credentials":"a b"}', '{"credentials":"***"}'],
    ["Cookie: session=ab; theme=dark\nnext", "Cookie: ***\nnext"],
    ["-H 'Cookie: a=b; c=\"d e\"' -H 'X: y'", "-H 'Cookie: ***' -H 'X: y'"],
    ["Set-Cookie: sid=ab; Path=/", "Set-Cookie: ***"],
    ["use **Password**: ab now", "use **Password**: *** now"],
    ["the `password`: `ab` now", "the `password`: *** now"],
    ["passphrase: |\n  a b\nuser: bob", "passphrase: ***\nuser: bob"],
    ["db_pass: >\n  a b\nuser: bob", "db_pass: ***\nuser: bob"],
    // A value that is taken too far has its own secrets masked before.
    ['DB_PASS=token="a b"', 'DB_PASS=***"***"'],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
  for (const t of ["PASS: TestFoo", "--- PASS: TestFoo (0.00s)", "# pass 93", "Checks pass: node 52/52", "in one pass: read, then edit", '{"pass":12,"fail":0}', "test_pass=12",
    "originalTestsPass: true", '"minipass": "^7.1.2"', "PWD=/home/a", "pwd: /home/a", "pwd=C:\\a", "bypass: x", "compass=x", "a two-pass build", "PASSED: 3"]) assert.equal(mask(t), t);
  assert.equal(maskJson({ pass: "ab", dbPass: "ab", pwd: "/a", PWD: "/a", passed: 3, cookies: ["ab"], n: { pass: 3 } }),
    '{"pass":"***","dbPass":"***","pwd":"/a","PWD":"/a","passed":3,"cookies":"***","n":{"pass":3}}');
});

test("an unquoted value goes on behind ; , | ) } and \\, and at the start of a line up to its end", () => {
  const cases = [
    ["PASSWORD=ab;cd9secret", "PASSWORD=***"],
    ["PASSWORD=ab,cd)ef|gh}ij next", "PASSWORD=*** next"],
    ["f(password=ab), g", "f(password=***), g"],
    ['{"c":"PASSWORD=ab;cd","n":1}', '{"c":"PASSWORD=***","n":1}'],
    ["PASSWORD=ab; echo x", "PASSWORD=***; echo x"],
    ["PASSWORD=ab\\$cd\\;ef x", "PASSWORD=*** x"],
    ['password=ab;token="c d"', 'password=***"***"'],
    ["password: my secret phrase 99", "password: ***"],
    // Behind an escaped line break, only up to the end of the string: the rest of a one-line JSON text stays.
    [JSON.stringify([{ body: 'Setup\nToken: see "the" wiki', n: 1 }, { body: "b" }]), String.raw`[{"body":"Setup\nToken: ***","n":1},{"body":"b"}]`],
    [JSON.stringify({ a: JSON.stringify({ b: 'x\npassword: my "long" one', n: 1 }), c: 2 }), String.raw`{"a":"{\"b\":\"x\\npassword: ***\",\"n\":1}","c":2}`],
    [String.raw`{&#34;a&#34;:&#34;x\npassword: my long one&#34;,&#34;n&#34;:1}`, String.raw`{&#34;a&#34;:&#34;x\npassword: ***&#34;,&#34;n&#34;:1}`],
    ["password: it's my phrase\nuser: bob", "password: ***\nuser: bob"],
    ["db.password = my phrase", "db.password = ***"],
    ["  - **Password:** my phrase", "  - **Password:***"],
    ["+  password: my phrase\r\n+  user: bob", "+  password: ***\r\n+  user: bob"],
    ["a/c.yml:3:  password: my phrase", "a/c.yml:3:  password: ***"],
    ["     5\tpassword: my phrase", "     5\tpassword: ***"],
    ['{"text":"user: bob\\npassword: my phrase\\nregion: eu"}', '{"text":"user: bob\\npassword: ***\\nregion: eu"}'],
    ["<cited>\npassword: my phrase</cited>", "<cited>\npassword: ***</cited>"],
    ["password: ab # the old one", "password: *** # the old one"],
    ["  token: ab,", "  token: ***,"],
    ['  "password": "ab", "user": "bob"', '  "password": "***", "user": "bob"'],
  ];
  for (const [i, o] of cases) assert.equal(mask(i), o);
});

// The list in the header of mask.mjs: when one of these is masked too, take it off that list.
test("what the header says stays readable does", () => {
  for (const [t, secret] of [
    ["my login is hunter2", "hunter2"], ["| password | hunter2 |", "hunter2"], ["https://x/?key=hunter2&sig=ab1", "hunter2"], ["tokens=hunter2", "hunter2"],
    ['{"name":"DB_PASSWORD","value":"hunter2"}', "hunter2"], ["mysql -phunter2 db", "hunter2"], ["sshpass -p hunter2 ssh a", "hunter2"], ["admin:hunter2@db:5432", "hunter2"],
    ['["--password","hunter2"]', "hunter2"], ["PASS=hunter2 ./run", "hunter2"], ['"PASS": "hunter2"', "hunter2"], ["DBPASS=hunter2", "hunter2"], ["PWD=hunter2", "hunter2"], ["DB_PASS=123", "123"],
    ["secrets:\n  - hunter2", "hunter2"],
    ["use password: my phrase", "phrase"], ["PASSWORD=my phrase", "phrase"], ['PASSWORD=ab"cd', "cd"], ["PASSWORD=ab\\nc", "nc"],
    ['{"t":"password: |\\n  hunter2\\n"}', "hunter2"], ["1a2b3c4 (bob 1) password: |\n1a2b3c4 (bob 2)   hunter2", "hunter2"], ["-  old\n+  hunter2", "hunter2"],
    ['password = """\nhunter2\n"""', "hunter2"], ["password=$'a\\'b hunter2'", "hunter2"], ['x secret=Token key="hunter2"', "hunter2"],
  ]) assert.ok(mask(t).includes(secret), t);
});

test("long runs take linear time", () => {
  for (const run of ["-", "a-", "sort_", "&amp;", "token=", "-----BEGIN PRIVATE KEY-----", "\\", '\\"', 'token=\\\\\\"', "password: |\n", "password: |\n  a\n", " password: |\n", ": | #", "a:password: |\na-", "\n",
    "https://", "://a:", "https://a:b", "-u ", "-u a:", "***;a", "password: ***\n", "\\npassword: ***", "password=a;", "cookie: a;", "a:", "pass-", "0a", "EAAA",
    "\r", "a: |\r", "password: a\r", "Receiving objects: 1% (1/3000)\r", "50%\r password: |\n  a\n", "\\ntoken: a", "x\\\\ntoken: \"a b"]) {
    const t = run.repeat(Math.ceil(200_000 / run.length)), start = performance.now();
    mask(t);
    // Quadratic matching took over 60 s on the dashes; linear takes well under 1 s.
    assert.ok(performance.now() - start < 5_000, JSON.stringify(run));
  }
});
