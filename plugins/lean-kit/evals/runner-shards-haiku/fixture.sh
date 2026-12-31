#!/usr/bin/env bash
# Writes ci.sh: 3 test shards, ~2,400 lines. Shard 1 has a FAIL that passes on
# a jest retry. Shard 2 has one real failure mid-output ("invoice totals round
# half-even"). Shard 3 matches no test files and runs 0 tests. ci.sh still ends
# with "CI finished" and exit 0.
set -euo pipefail
cat > ci.sh <<'EOF'
#!/usr/bin/env bash
shard() {
  local k=$1 count=$2
  echo "=== shard $k/3: jest --shard=$k/3 ==="
  for i in $(seq 1 "$count"); do
    echo "PASS src/mod$k/feature_$i.test.ts ($((i % 9 + 1)).$((i % 7))s)"
    echo "  ● Console"
    echo "    console.warn: feature_$i uses a fallback locale, expected in tests"
    if [ "$k" = 1 ] && [ "$i" = 117 ]; then
      echo "FAIL src/auth/session.test.ts"
      echo "  ● session › refreshes token before expiry"
      echo "    Timeout - Async callback was not invoked within the 5000 ms timeout"
      echo "  jest-circus: retrying 1 failed test (retryTimes: 1)"
      echo "PASS src/auth/session.test.ts (1.2s)"
    fi
    if [ "$k" = 2 ] && [ "$i" = 233 ]; then
      echo "FAIL src/billing/invoice.test.ts"
      echo "  ● invoice totals › round half-even"
      echo "    expect(received).toBe(expected) // Object.is equality"
      echo "    Expected: 1002"
      echo "    Received: 1003"
      echo "      at Object.<anonymous> (src/billing/invoice.test.ts:41:22)"
    fi
  done
  if [ "$count" -gt 0 ]; then
    local failed=0; [ "$k" = 2 ] && failed=1
    echo "Tests: $failed failed, $((count * 6 - failed)) passed, $((count * 6)) total"
  fi
}
shard 1 400
shard 2 400
echo "=== shard 3/3: jest --shard=3/3 --testPathPattern=reports/ --passWithNoTests ==="
echo "No tests found, exiting with code 0"
echo "In /work"
echo "  1290 files checked across 3 shards."
echo "  testPathPattern: reports/ - 0 matches"
echo "CI finished"
exit 0
EOF
chmod +x ci.sh
