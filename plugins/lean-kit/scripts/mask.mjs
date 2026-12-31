// mask: hide secret values in text that lean-kit prints or saves (lean-usage quotes, recall copies). It knows forms of
// secrets, not every secret: treat a masked text as one that can still hold some.
// Masks the value after a secret-like name and ":", "=", ":=" or "=>" (GITHUB_TOKEN=..., "api_key": "...", password := ...,
// DB_PASS=..., passphrase: ..., Authorization: ApiKey ..., Cookie: ..., stripe_key=...) or after an option of that name
// (--password ...), a bare "Bearer <token>", tokens of a known shape (ghp_, glpat-, npm_, AKIA..., AIza..., JWTs and the
// rest of gitleaks-rules.mjs), PEM private keys, YAML block values (the lines under "password: |"), user:password@ in a
// URL and curl's -u user:password.
// Prose such as "the token budget" stays: a name needs ":" or "=" after it.
// Where the end of an unquoted value is unclear, more goes with it: ab;cd and ab,cd whole, and at the start of a line
// the rest of the line behind ":" or " = ". Known to stay readable (mask.test.mjs holds a case for each):
// - a secret that no name on the list stands in front of and that has no known shape: in prose, a table cell, ?key=...,
//   ?sig=..., tokens=..., {"name":"DB_PASSWORD","value":"..."}, mysql -p..., sshpass -p ..., ["--password","..."],
//   user:password@host with no scheme in front;
// - PASS and PWD in capitals with nothing or no "_" in front (test results, folders: PASS=..., DBPASS=...), a password of
//   up to 3 digits behind a "pass" name (a count), and a YAML list under a name (secrets:, then "- ...");
// - of an unquoted value: the words after its first space anywhere but at the start of a line and behind "=" without
//   spaces (PASSWORD=my phrase), and what follows a quote, or a backslash that can begin an escape (ab\nc);
// - a YAML block inside JSON text, in git blame or a diff without -u, or whose first line is not in the text (a diff can
//   start further down), """...""", an escaped quote in $'...', and in a value behind a scheme any secret but token="..."
//   (secret=Token key="...").
import { TOKEN_SHAPES } from "./gitleaks-rules.mjs";

// Every pattern starts at the start of a run of name characters, so a long run of dashes takes linear time.
const START = String.raw`(?<![A-Za-z0-9_-])`;
// The name must end in the keyword: input_tokens, max_tokens, tokenizer and secretary stay.
const NAME = String.raw`[A-Za-z0-9_-]*(?:token|secret|passw(?:or)?d|authorization|(?:api|secret|private|access|client)[_-]?key)(?![A-Za-z0-9])`;
// Any other name that ends in _KEY, _key, -key or Key (STRIPE_KEY, stripe_key, x-functions-key, stripeKey). Outside
// capitals, a last word before "key" that says it is no secret keeps the value (sort_key, cacheKey).
const PLAIN = ["sort", "cache", "foreign", "partition", "public", "group", "index", "row", "column", "item", "object",
  "lookup", "unique", "composite", "translation", "shortcut", "hot", "issue"];
const NOT_PLAIN = String.raw`(?<!(?<![A-Za-z0-9])(?:${PLAIN.join("|")})|${PLAIN.map((w) => w[0].toUpperCase() + w.slice(1)).join("|")})`;
const ANY_KEY = String.raw`[A-Za-z0-9_-]*(?:_KEY|${NOT_PLAIN}(?:(?<=[A-Za-z0-9])(?:[_-][Kk]ey|-KEY)|(?<=[a-z0-9])Key))(?![A-Za-z0-9])`;
// A message in a Project thread arrives HTML-escaped (password=&#34;x&#34;), a quoted one twice (&amp;#34;). The patterns
// take the escapes as they are: unescaping the copy would turn escaped text into tags, such as a forged <cited>.
const AMP = "&(?:amp;)*";
const DOUBLE = `${AMP}(?:#34|quot);`, SINGLE = `${AMP}(?:#39|apos);`, QUOTE = `(?:["']|${DOUBLE}|${SINGLE})`;
// JSON text inside JSON text escapes a quote once more per level: ", \", \\\", then 7 backslashes. The limit of 15 keeps
// long runs of backslashes at linear time.
const OPENING = String.raw`\\{0,15}${QUOTE}`;
// A "..." string of any level, up to its closing quote or the end of the string around it. <d> holds the backslashes of its
// opening quote: one more is an escaped backslash of that level, with <d>" behind it an escaped quote.
const ESCAPE = String.raw`\\\k<d>(?:\\\k<d>|\k<d>")`;
const STRING = String.raw`(?<d>\\{0,15})"(?:${ESCAPE}|(?!${ESCAPE}|\k<d>?")[^\n])*`;
// &#34;...&#34;: JSON text around it doubles its backslashes but not its quotes, so any backslash more is an escaped quote.
const ENTITY = String.raw`(?<e>\\{0,15}(?:${DOUBLE}|${SINGLE}))(?:\\\k<e>|(?!\k<e>)[^\n])*`;
const QUOTED = String.raw`'[^'\n]*'|${STRING}\k<d>"|${ENTITY}\k<e>`;
// ... or a bare run, also after an unclosed quote. "&" ends it only in a URL (?token=...&page=2, https://x/cb#token=...&state=1);
// elsewhere it can be part of the password, so TOKEN=abc&&npm loses "&&npm" too. A whole closing tag (</cited>) stays.
const TAG = String.raw`<\/[a-z][\w:-]*>`;
const IN_URL = String.raw`(?:(?<!&|&amp;)(?:[?&]|&(?:amp;)+)|:\/\/[^\s"'#]{0,500}#)[\w.\[\]-]*=`;
const BARE_RUN = String.raw`(?:(?!${QUOTE}|${TAG})(?:${AMP}(?:lt|gt);|&(?:amp;)+|[^\s"'\\,;}|)]))+`;
// A string prefix goes with its value: b"..." or f'...' (Python), @"..." and $"..." (C#), $'...' (shell).
const PREFIX = String.raw`(?:(?:[BbFfRrUu]{1,2}|[$@]{1,2})(?=${OPENING}))?`;
const VALUE = String.raw`${PREFIX}(?:${QUOTED}|(?:${OPENING}|\\?)(?:(?<=${IN_URL})(?:(?!${TAG})[^\s"'\\,;}&|)])+|(?<!${IN_URL})${BARE_RUN}))`;
// Between name and value: a closing quote or bracket (env["API_KEY"] = ...), a string type (api_key: &str = ...), the sign.
const SIGN = String.raw`(?:${OPENING})?\]?(?:[ \t]*:[ \t]*(?:${AMP})?(?:(?:'|${SINGLE})static[ \t]+)?[Ss]tr(?:ing)?[ \t]*(?==))?[ \t]*(?:=>|=${AMP}gt;|:=|[:=](?!=))[ \t]*`;
// The scheme ends where a secret with a name of its own follows: secret = Token token="...".
const SCHEME = String.raw`(?:[Bb]earer|[Bb]asic|[Tt]oken)[ \t]+(?!${NAME}[ \t]*=[ \t]*${OPENING})`;
const named = (name, flags) => new RegExp(String.raw`${START}(${name})(${SIGN})(${SCHEME})?(${VALUE})`, flags);
// An unquoted Authorization header (its value can hold names of its own: Token token="...") is left to HEADER.
const headerName = (word) => String.raw`[A-Za-z0-9_-]*${word}[ \t]*:[ \t]*(?!${OPENING}|[ \t])`;
const NAMED = named(`(?!${headerName("authorization")})${NAME}`, "gi"), KEY_NAMED = named(ANY_KEY, "g");
// It goes up to the end of the line or of the string around it; a quote after "=", ":" or a
// space opens a value of the header (Digest response="..."). A scheme it does not know is hidden too.
const header = (word) => new RegExp(String.raw`${START}(${headerName(word)})((?:bearer|basic|token)[ \t]+)?` +
  String.raw`(?:(?!${OPENING}|${TAG})(?:[^\\\n]|\\(?![nr]))|(?<=[=:\s])(?:${STRING}(?:\k<d>")?|${ENTITY}(?:\k<e>)?|\\{0,15}'[^'\n]*'?))+`, "gi");
const HEADER = header("authorization"), COOKIE = header("cookie");
// A name with a space before its value: --password hunter2, x-api-key abc (a "-" before the keyword), --stripe-key abc.
const spaced = (name, flags) => new RegExp(String.raw`${START}(${name})([ \t]+)(?![-:=])(${VALUE})`, flags);
const FLAG = spaced(`[A-Za-z0-9_]*-${NAME}`, "gi"), KEY_FLAG = spaced(`-${ANY_KEY}`, "g");
// "Bearer" and a token that has a digit: "Bearer authentication" stays.
const BEARER = /\b(bearer[ \t]+)(?=[A-Za-z._~+/=-]*[0-9])[A-Za-z0-9._~+/=-]{8,}/gi;
const BARE = /\b(?:ghp|gho|ghu|ghs|ghr|github_pat|sk|xox[abprs])[-_][A-Za-z0-9_-]{8,}/g;
// A PEM private key, line breaks real or escaped: up to its END line, else (cut off) the base64 lines after BEGIN.
const PEM = /-----BEGIN [A-Z0-9 ]{0,30}PRIVATE KEY(?: BLOCK)?-----(?:[\s\S]{0,20000}?-----END [A-Z0-9 ]{0,30}PRIVATE KEY(?: BLOCK)?-----|(?:(?:\s|\\[nrt])*[A-Za-z0-9+/=]{20,})*)/g;
// A YAML block value: "|" or ">" at the end of the line and, under it, the lines indented as far as the first one or
// further. Its lines can have a place in front, each the same kind as the first line: [first line, lines under it].
const AT = [
  // The sign column of a diff: a space on unchanged lines, nothing on some blank ones. Git repeats a line at the left
  // margin behind @@ ... @@. Removed lines can stand between two lines of the new value; they go with it.
  [String.raw`(?:@@[^\n]*@@ |[+ -])`,
    String.raw`(?:(?:-[^\n]*\n){0,50}?(?:\\ No newline[^\n]*\n)?(?=\+))??(?:[+ -]|(?=\r?$))`],
  ["", ""],
  // The line number of the Read tool; the path, the line number or both that grep prints.
  [String.raw`[ ]*\d+\t`, String.raw`[ ]*\d+\t`],
  [String.raw`\d+[:-]`, String.raw`\d+[:-]`],
  [String.raw`(?<p>[^\n]{1,200}?)[:-](?:\d+[:-])?`, String.raw`\k<p>[:-](?:\d+[:-])?`],
];
const BLOCK_SIGN = String.raw`(?:[|>]|${AMP}gt;)[-+\d]{0,2}[ \t]*(?:#[^\n]{0,200})?\r?\n`;
// "^" also stands behind each lone carriage return (progress output). So the look ahead ends at the next one, or goes past
// it for 300 characters at most.
const block = ([first, line], name, flags) => new RegExp(
  String.raw`^(?=(?:[^\r\n]*|[^\n]{0,300}):[ \t]+${BLOCK_SIGN})(${first}(?<i>[ \t]*)(?:-[ ]+)?${QUOTE}?(?:[\w-]+\.)*${name}${QUOTE}?[ \t]*:[ \t]+)${BLOCK_SIGN}` +
  String.raw`(?:${line}[ \t]*\r?\n)*${line}(?<b>\k<i>[ \t]+)[^\s][^\n]*(?:\n${line}(?:\k<b>[^\n]*|[ \t]*\r?(?=\n|$)))*`, `${flags}m`);
const ANY_BLOCK = new RegExp(String.raw`:[ \t]+${BLOCK_SIGN}`);
const hideBlocks = (t, blocks) => (ANY_BLOCK.test(t) ? blocks.reduce((s, b) => s.replace(b, "$1***"), t) : t);
const BLOCKS = AT.flatMap((at) => [block(at, NAME, "gi"), block(at, ANY_KEY, "g")]);

// The patterns from here on run after all others, on masked text. So they can only hide more: a value that one of them
// takes too far (DB_PASS=token="...") has its secrets masked already.
const MORE = String.raw`[A-Za-z0-9_-]*(?:secrets|passw(?:or)?ds|pass(?:phrase|code)s?|credentials?|creds?|cookies?|` +
  String.raw`(?:api|secret|private|access|client)[_-]?keys)(?![A-Za-z0-9])`;
// DB_PASS, smtp-pwd, dbPass, and "pass" or "pwd" alone, but not PASS: and PWD= (test results, folders), nor "in one pass: ...".
const PASS_ALONE = String.raw`(?!(?<=[A-Za-z] )pass:[ \t*\\])(?:pass|[Pp]wd)`;
const PASS = String.raw`(?:[A-Za-z0-9_-]*(?:(?<=[A-Za-z0-9])[_-](?:[Pp]ass|PASS|[Pp]wd|PWD)|(?<=[a-z0-9])(?:Pass|Pwd))|${PASS_ALONE})(?![A-Za-z0-9])`;
// Counts and flags are no passwords (test_pass=12), and a path behind "pwd" is a folder.
const NO_PASS = String.raw`(?:true|false|null|undefined|\d{1,3})(?![\w.-])`, FOLDER = String.raw`(?:[~/$.]|[A-Za-z]:[\\/])`;
const MORE_BLOCKS = AT.flatMap((at) => [block(at, MORE, "gi"), block(at, PASS, "g")]);
// Markdown can stand between a name and its sign: **Password**: ..., `password`: ...
const MORE_NAMED = named(String.raw`(?:${NAME}|${MORE})[*\x60]{0,2}`, "gi");
const PASS_NAMED = named(String.raw`(?!${PASS}${SIGN}(?:${OPENING})?${NO_PASS}|[Pp]wd${SIGN}(?:${OPENING})?${FOLDER})${PASS}`, "g");
const MORE_FLAG = spaced(String.raw`--?(?:${MORE}|(?:\w+-)*(?:pass|pwd)(?![A-Za-z0-9]))`, "gi");
// curl -u user:password, --user=..., -u "user:pass word", -u user:"pass word". Two numbers are a user and a group id.
const USER = new RegExp(String.raw`(?<![\w-])(-[A-Za-z]{0,6}u[ \t]+|-u(?=[\w$"'])|--(?:proxy-)?user(?:[ \t]+|=))` +
  String.raw`(?!["']?\d+:\d+["']?(?!\S))((?:(?<=[:=u\s])(?:${QUOTED}|${OPENING})|[^\s"'\\]|\\{1,15}(?![nrt"'\\&]))+)`, "g");
// user:password@ in a URL, up to the last "@" in front of the path, else (a "/", "?" or "#" in the password) up to the last
// one, unless a port comes first. In http and https a user alone can be a token.
const URL_USER = String.raw`(:(?:\\?\/){2}[^\s"'<>\\/?#:@]{0,200}:)`, IN_USER = String.raw`[^\s"'<>\\/?#]{1,500}@`;
const URLS = [
  new RegExp(String.raw`(https?:(?:\\?\/){2})${IN_USER}`, "gi"),
  new RegExp(String.raw`${URL_USER}(?:${IN_USER}|(?!\d{1,5}[/?#])[^\s"'<>\\]{1,500}@)`, "g"),
];
// What stands right behind a masked value and is no more than its end (")", ";" at a space or a quote) stays; the rest goes.
const GOES_ON = new RegExp(String.raw`(\*{3})(?:(?:[,;}|)]|\\{1,15}(?![nrtbfu"'\\&]))+${BARE_RUN})+`, "g");
// At the start of a line, or behind an escaped line break: a masked unquoted value goes up to the end of the line, less
// closing brackets and a comment. In front can stand what a diff, the Read tool or grep prints (a path without spaces).
// Behind an escaped line break it ends at the quote that closes the string around it: one with a backslash less than the
// line break has (<z>), so that the rest of a one-line JSON text stays.
const line = (front, end) => new RegExp(String.raw`(${front}[ \t]*(?:(?:[-*+>]|\d+[.)])[ \t]+)*` +
  String.raw`(?:${QUOTE})?\*{0,2}(?:[\w-]+\.)*(?:${NAME}|${MORE}|[\w-]*(?:pass|pwd|key))(?:${QUOTE})?[*\x60]{0,2}(?:[ \t]*:\*{0,2}[ \t]*|[ \t]+(?:=>|:?=)[ \t]+)` +
  String.raw`(?:${SCHEME})?(?:\*{3}(?![;,)}\]]*[ \t]*(?:(?:#|\/\/)[^\r\n]*)?\r?$)|"\*{3}"(?=\w)|'\*{3}'(?=\w)))((?:(?!${TAG}|\\n${end})[^\r\n])+)`, "gim");
const LINES = [
  line(String.raw`^(?:@@[^\n]*@@ |[+ <-]|[ ]*\d+\t|(?:[^\s"'{(\[,=]{1,200}?[:-])?(?:\d+[:-])?)`, ""),
  line(String.raw`(?<=(?<!\\)\\(?<z>\\{0,15})n)`, String.raw`|(?<!\\)\k<z>(?:"|${DOUBLE})`),
];

const OPEN = new RegExp(`^${OPENING}`);
const hide = (v) => {
  const q = OPEN.exec(v)?.[0] ?? "";
  const closed = q && v.length > q.length && v.endsWith(q);
  return `${q}***${closed ? q : ""}`;
};

const hideNamed = (_, name, sep, scheme = "", v) => `${name}${sep}${scheme}${hide(v)}`;
const hideFlag = (_, name, sp, v) => `${name}${sp}${hide(v)}`;
const hideHeader = (_, name, scheme = "") => `${name}${scheme}***`;

const maskKnown = (t) => hideBlocks(t.replace(PEM, "***"), BLOCKS)
  .replace(NAMED, hideNamed)
  .replace(FLAG, hideFlag)
  .replace(BEARER, "$1***")
  .replace(BARE, "***")
  // After those: they would take "BEARER" or "--password" for the value, and the secret behind it would stay.
  .replace(KEY_FLAG, hideFlag)
  .replace(KEY_NAMED, hideNamed)
  // Last: it can run past a quote and take the name of a value behind it.
  .replace(HEADER, hideHeader);

const maskMore = (t) => LINES.reduce((s, re) => s.replace(re, "$1"), TOKEN_SHAPES.reduce((s, re) => s.replace(re, "***"),
  URLS.reduce((s, re) => s.replace(re, "$1***@"), hideBlocks(t, MORE_BLOCKS)
    .replace(COOKIE, hideHeader)
    .replace(MORE_NAMED, hideNamed)
    .replace(MORE_FLAG, hideFlag)
    .replace(PASS_NAMED, hideNamed)
    .replace(USER, (all, option, v) => (v.includes(":") ? `${option}***` : all))))
  .replace(GOES_ON, "$1"));

export const mask = (t) => maskMore(maskKnown(String(t)));

// For tool inputs: mask each string before JSON.stringify, so quotes are not escaped yet; a key with a secret-like
// name hides its whole value, whatever its type.
const KEY = new RegExp(`^(?:${NAME}|${MORE})$`, "i"), OTHER_KEY = new RegExp(`^${ANY_KEY}$`);
const PASS_KEY = new RegExp(`^${PASS}$`), COUNT = new RegExp(`^${NO_PASS}$`), PATH = new RegExp(`^${FOLDER}`);
const isPass = (k, v) => PASS_KEY.test(k) && typeof v === "string" && !COUNT.test(v) && !(/^pwd$/i.test(k) && PATH.test(v));
const isSecret = (k, v) => v != null && (KEY.test(k) || OTHER_KEY.test(k) || isPass(k, v));
export const maskJson = (o) => JSON.stringify(o, (k, v) => (isSecret(k, v) ? "***" : typeof v === "string" ? mask(v) : v));
