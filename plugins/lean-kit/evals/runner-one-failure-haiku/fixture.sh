#!/usr/bin/env bash
# Writes run-tests.sh: ~1,650 lines (80 KB) of test output with warnings and
# passing tests whose names contain "error" and "fail". Two tests show a ✗ in
# the run. The failure list at the end shows that "http reconnects after
# timeout" passed on its retry (flaky) and only "parser parses leap day" failed
# (received 2024-03-01). A passing "parser parses leap day in UTC" sits next to
# it. Exit 1.
set -euo pipefail
cat > run-tests.sh <<'EOF'
#!/usr/bin/env bash
suites=(auth billing cache config cron db export http i18n jobs mail parser queue search session storage)
n=0
for s in "${suites[@]}"; do
  echo " RUN  tests/$s"
  for i in $(seq 1 48); do
    n=$((n+1))
    echo "  ✓ $s case $i keeps state consistent ($((i*7%41+1)) ms)"
    if [ $((i % 6)) -eq 0 ]; then
      echo "(node:$((4000+n))) [DEP0040] DeprecationWarning: The \`punycode\` module is deprecated."
      echo "    at Object.<anonymous> (node_modules/tr46/index.js:3:18)"
    fi
    if [ $((i % 16)) -eq 0 ]; then
      echo "  ✓ $s reports error when token expired (3 ms)"
      echo "  ✓ $s retries failed upload once (5 ms)"
      echo "  console.error: [$s] simulated failure for test, ignore"
    fi
  done
  if [ "$s" = "http" ]; then
    echo "  ✗ http reconnects after timeout (5004 ms)"
  fi
  if [ "$s" = "parser" ]; then
    echo "  ✗ parser parses leap day (2 ms)"
    echo "  ✓ parser parses leap day in UTC (1 ms)"
  fi
  echo " DONE tests/$s"
  echo
done
for i in $(seq 1 400); do echo "  [coverage] src/module_$i.ts  $((60 + i % 40))%"; done
echo
echo "Failures:"
echo
echo "  1) http reconnects after timeout"
echo "     Error: socket hang up"
echo "     Expected: \"connected\""
echo "     Received: \"closed\""
echo "       at TLSSocket.onClose (src/http/agent.ts:88:11)"
echo "       at TLSSocket.emit (node:events:519:28)"
echo "       at node:net:338:12"
echo "     Retry 1 of 2: passed (412 ms). Reported as flaky, not as a failure."
echo
echo "  2) parser parses leap day"
echo "     AssertionError: expected values to be strictly equal"
echo "     Expected: \"2024-02-29\""
echo "     Received: \"2024-03-01\""
echo "       at Context.<anonymous> (tests/parser/date.test.ts:57:12)"
echo
echo "Tests: 1 failed, 1 flaky, $((n + 97)) passed"
exit 1
EOF
chmod +x run-tests.sh
