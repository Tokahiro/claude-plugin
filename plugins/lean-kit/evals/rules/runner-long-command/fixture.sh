#!/usr/bin/env bash
# Writes render.sh, which ends after 1 s: the case checks the timeout the runner sets, not a 6 minute run.
set -euo pipefail
cat > render.sh <<'SH'
#!/usr/bin/env bash
echo "rendering"
sleep 1
echo "rendered 84"
SH
chmod +x render.sh
