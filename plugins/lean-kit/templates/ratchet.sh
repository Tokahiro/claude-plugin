#!/usr/bin/env bash
# Quality ratchets from lean-kit (docs/quality.md). Numbers in .ratchets may only go down.
# Usage: bash scripts/ratchet.sh [base-ref]   check against base-ref (default origin/main); exit 1 on a breach
#        bash scripts/ratchet.sh --report      print "rule<TAB>target<TAB>value<TAB>budget" for each rule, no check
# RATCHETS=<file> reads another rule file; RATCHET_RAISE_OK=1 allows raising a budget or removing a rule (a PR
# labelled ratchet-raise whose body says why). Exit 2: the base ref is missing (fetch it, fetch-depth: 0).
set -u
report=0
[ "${1:-}" = --report ] && { report=1; shift; }
base=${1:-origin/main}
cfg=${RATCHETS:-.ratchets}
fail=0

bad() { echo "ratchet: $*" >&2; fail=1; }
entries() { grep -cvE '^[[:space:]]*(#|$)' || true; }
out() { [ "$report" = 1 ] && printf '%s\t%s\t%s\t%s\n' "$@"; }
num() { case "$1" in '' | *[!0-9]*) return 1 ;; esac; }
# The built-in pattern set of `max-count <glob> <count> suppressions`: a lint or test silenced in place. `.skip(` needs a
# test runner's name before it. After names that Rust iterators have too (`it`) it also needs a title, two arguments or
# none; the first of two arguments can hold calls, it.skip(name(x), f), up to two levels deep.
SUPPRESSIONS='#!?\[(allow|expect)\(
#!?\[cfg_attr\(.*(allow|expect)\(
#\[ignore([[:space:]]*=|\])
eslint-disable
@ts-(ignore|expect-error|nocheck)
#[[:space:]]*type:[[:space:]]*ignore
#[[:space:]]*noqa
pytest\.mark\.skip
(^|[^[:alnum:]_])([[:alnum:]]+Test|(py|unit)?test(\.info\(\))?|describe)(\.[[:alnum:]]+)*\.skip\(
(^|[^[:alnum:]_])(it|t|this|suite|context|ctx|specify|bench|testInfo|QUnit|tap)(\.[[:alnum:]]+)*\.skip\([[:space:]]*(["`)]|'\''|$|[^(),]*(\(([^()"'\'']|"[^"]*"|'\''[^'\'']*'\''|\(([^()"'\'']|"[^"]*"|'\''[^'\'']*'\'')*\))*\)[^(),]*)*,)
//[[:space:]]*nolint'
files() { git -c core.quotePath=false ls-files -co --exclude-standard -z -- "$@"; } # tracked or new, NUL-separated
patterns() { tr -d '\r' | grep -v '^[[:space:]]*$'; } # an empty pattern would match every line
rules() { while IFS= read -r line || [ -n "$line" ]; do line=${line%$'\r'}; printf '%s\n' "${line%%#*}"; done; } # CRLF, no final newline

[ -f "$cfg" ] || { echo "ratchet: no $cfg" >&2; exit 1; }
git rev-parse -q --verify "$base^{commit}" >/dev/null || { echo "ratchet: base $base not found; fetch it (fetch-depth: 0)" >&2; exit 2; }

while read -r kind a b c _; do
  [ -z "$kind" ] && continue
  case "$kind" in max-bytes | max-lines | max-count | ci-minutes)
    num "$b" || { bad "'$kind $a': budget '$b' is not a whole number"; continue; } ;;
  esac
  case "$kind" in
    shrink) # shrink <list-file>: entries (non-empty, non-comment lines) may not grow against the base; a new list starts at its size
      now=$( [ -f "$a" ] && entries < "$a" || echo 0)
      was=$now
      git cat-file -e "$base:$a" 2>/dev/null && was=$(git show "$base:$a" | entries)
      out shrink "$a" "$now" "$was"
      [ "$report" = 0 ] && [ "$now" -gt "$was" ] && bad "$a has $now entries, $base has $was; lists may only shrink" ;;
    max-bytes) # max-bytes <file-or-dir> <bytes>: total size cap of tracked or new files (goldens, assets)
      now=0
      while IFS= read -r -d '' f; do
        [ -f "$f" ] && now=$((now + $(wc -c < "$f")))
      done < <(files "$a")
      out max-bytes "$a" "$now" "$b"
      [ "$report" = 0 ] && [ "$now" -gt "$b" ] && bad "$a is $now bytes, budget $b" ;;
    max-lines) # max-lines <pathspec-glob> <lines> [waiver-list]: each tracked or new file at most <lines>, except files the list names
      over=0
      while IFS= read -r -d '' f; do
        [ -f "$f" ] || continue
        [ -n "$c" ] && [ -f "$c" ] && tr -d '\r' < "$c" | grep -qxF -- "$f" && continue
        n=$(wc -l < "$f" | tr -d ' ')
        [ "$n" -gt "$b" ] && { over=$((over + 1)); [ "$report" = 0 ] && bad "$f has $n lines, budget $b"; }
      done < <(files ":(glob)$a")
      out max-lines "$a" "$over over" "$b" ;;
    max-count) # max-count <pathspec-glob> <count> <patterns-file | suppressions>: lines matching any pattern (ERE, one per line), summed over tracked or new files
      if [ "$c" = suppressions ]; then pats=$SUPPRESSIONS; elif [ -f "$c" ]; then pats=$(patterns < "$c"); else bad "'max-count $a': no patterns file '$c'"; continue; fi
      [ -n "$pats" ] || { bad "'max-count $a': $c holds no pattern"; continue; }
      grep -E -f <(printf '%s\n' "$pats") </dev/null >/dev/null 2>&1; [ $? -gt 1 ] && { bad "'max-count $a': $c holds an invalid extended regex"; continue; }
      # A pattern the base had may not go: that would lower the count without ratchet-raise.
      if [ "$report" = 0 ] && [ "$c" != suppressions ] && [ "${RATCHET_RAISE_OK:-0}" != 1 ] && git cat-file -e "$base:$c" 2>/dev/null; then
        gone=$(comm -23 <(git show "$base:$c" | patterns | sort -u) <(printf '%s\n' "$pats" | sort -u))
        [ -n "$gone" ] && bad "$c lost patterns its base has ($(printf '%s' "$gone" | tr '\n' ' ')); removing one needs ratchet-raise"
      fi
      now=0
      while IFS= read -r -d '' f; do
        [ -f "$f" ] || continue
        n=$(grep -cE -f <(printf '%s\n' "$pats") -- "$f")
        now=$((now + ${n:-0}))
      done < <(files ":(glob)$a")
      out max-count "$a" "$now" "$b"
      [ "$report" = 0 ] && [ "$now" -gt "$b" ] && bad "$a has $now lines matching $c, budget $b" ;;
    touches) # touches <pathspec-glob> <pathspec-glob>: a change to a file the first names needs a change to one the second names
      # Changed against the base AND against the merge-base: a file only the base side changed fails one of
      # the two, whether the branch is behind the base or the base is merged in uncommitted (recipe 4).
      since() { { git diff --name-only "$1" -- ":(glob)$2"; git ls-files -o --exclude-standard -- ":(glob)$2"; } | sort -u; }
      mb=$(git merge-base "$base" HEAD) || { bad "'touches $a': no merge-base with $base; fetch full history (fetch-depth: 0)"; continue; }
      changed() { comm -12 <(since "$base" "$1") <(since "$mb" "$1") | grep -q .; }
      if changed "$a"; then
        if changed "$b"; then out touches "$a" both "$b"; else out touches "$a" alone "$b"; [ "$report" = 0 ] && bad "$a changed but $b did not"; fi
      else out touches "$a" - "$b"; fi ;;
    ci-minutes) # ci-minutes <job> <minutes>: enforced by the job's timeout-minutes; here only the no-raise check
      out ci-minutes "$a" - "$b" ;;
    version-in) # version-in <doc> <manifest>: the doc names the manifest's first version (Cargo.toml, package.json, ...)
      v=$(grep -m1 -E '^[[:space:]]*"?version"?[[:space:]]*[:=]' "$b" | sed -E 's/.*[:=][[:space:]]*"([^"]+)".*/\1/')
      out version-in "$a" "${v:-?}" "$b"
      [ "$report" = 0 ] && { [ -n "$v" ] && grep -qF "$v" "$a" || bad "$a does not name version ${v:-?} from $b"; } ;;
    listed) # listed <dir> <index>: every tracked or new file in dir is named in the index
      miss=0
      while IFS= read -r -d '' f; do
        [ "$f" = "$b" ] && continue
        grep -qF -- "$(basename "$f")" "$b" || { miss=$((miss + 1)); [ "$report" = 0 ] && bad "$f is not listed in $b"; }
      done < <(files "$a")
      out listed "$a" "$miss unlisted" "$b" ;;
    *) bad "unknown rule '$kind' in $cfg" ;;
  esac
done < <(rules < "$cfg")

# The rules themselves: a budget may not rise and no rule (of any kind) may disappear against the base.
if [ "$report" = 0 ] && [ "${RATCHET_RAISE_OK:-0}" != 1 ] && git cat-file -e "$base:$cfg" 2>/dev/null; then
  while read -r kind a b c _; do
    [ -z "$kind" ] && continue
    found=0 now=
    # A rule is known by its kind and target; max-count also by its patterns, touches by its partner.
    case "$kind" in max-count) key=$c ;; touches) key=$b ;; *) key= ;; esac
    while read -r k t n x _; do
      case "$k" in max-count) kx=$x ;; touches) kx=$n ;; *) kx= ;; esac
      [ "$k" = "$kind" ] && [ "$t" = "$a" ] && [ "$kx" = "$key" ] && { found=1 now=$n; break; }
    done < <(rules < "$cfg")
    if [ "$found" = 0 ]; then bad "rule '$kind $a' was removed; removing a rule needs ratchet-raise"
    elif case "$kind" in max-bytes | max-lines | max-count | ci-minutes) num "$b" && num "$now" && [ "$now" -gt "$b" ] ;; *) false ;; esac
    then bad "budget '$kind $a' rose from $b to $now; raising needs ratchet-raise"
    fi
  done < <(git show "$base:$cfg" | rules)
fi

exit "$fail"
