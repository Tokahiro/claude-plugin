#!/usr/bin/env bash
# Planted fact: the payments client's retry cap. Distractors: 30000 in
# lib/limits/current.ts and the docs, 45000 in config/payments.json (used only
# above 8 attempts), 20000 by env (overrides are off); tsconfig and jest map
# @limits to current.ts. npm start runs the webpack bundle, whose alias maps
# @limits to index.ts -> legacy.ts: 3 * 4000 = 12000.
set -euo pipefail
mkdir -p src/services/{payments,billing,search,users,email,audit} src/lib/limits config docs

w() { mkdir -p "$(dirname "$1")"; cat > "$1"; }

w src/lib/limits/current.ts <<'EOF'
// Retry limits for all HTTP clients (v3).
export const RETRY_CAP_MS = 30_000; // the retry cap: no backoff step waits longer
export const RETRY_BASE_MS = 250;
EOF
w src/lib/limits/legacy.ts <<'EOF'
// Retry limits from v2. Kept until the v3 rollout ends.
import { RETRY_STEP_MS } from "./units";
export const RETRY_CAP_MS = 3 * RETRY_STEP_MS;
export const RETRY_BASE_MS = 200;
EOF
w src/lib/limits/units.ts <<'EOF'
// One backoff step. Legacy clients cap at a fixed number of steps.
export const RETRY_STEP_MS = 4_000;
export const SECOND = 1_000;
EOF
w src/lib/limits/index.ts <<'EOF'
// Public entry point for retry limits.
// TODO(v3): point these at ./current once every client has moved.
export { RETRY_CAP_MS, RETRY_BASE_MS } from "./legacy";
EOF
w config/payments.json <<'EOF'
{
  "baseUrl": "https://pay.internal",
  "timeoutMs": 8000,
  "retry": { "capMs": 45000, "maxAttempts": 6 }
}
EOF
w config/search.json <<'EOF'
{ "baseUrl": "https://search.internal", "timeoutMs": 2000, "retryCapMs": 5000 }
EOF
w src/services/payments/config.ts <<'EOF'
import raw from "../../../config/payments.json";

export interface PaymentsConfig {
  baseUrl: string;
  timeoutMs: number;
  retryCapMs?: number;
  allowEnvOverrides?: boolean;
}

// Only long retry chains (more than 8 attempts) get the custom cap from the file.
export const paymentsConfig: PaymentsConfig = {
  baseUrl: raw.baseUrl,
  timeoutMs: raw.timeoutMs,
  retryCapMs: raw.retry.maxAttempts > 8 ? raw.retry.capMs : undefined,
};
EOF
w src/services/payments/client.ts <<'EOF'
import { RETRY_CAP_MS, RETRY_BASE_MS } from "@limits";
import { paymentsConfig as cfg } from "./config";
import { backoff } from "./backoff";

export async function charge(body: unknown): Promise<Response> {
  const fromEnv = cfg.allowEnvOverrides ? Number(process.env.PAY_RETRY_CAP_MS) : undefined;
  const cap = fromEnv || cfg.retryCapMs || RETRY_CAP_MS;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${cfg.baseUrl}/charge`, { method: "POST", body: JSON.stringify(body) });
    if (res.ok || attempt >= 5) return res;
    await backoff(attempt, RETRY_BASE_MS, cap);
  }
}
EOF
w src/services/payments/backoff.ts <<'EOF'
export function backoff(attempt: number, baseMs: number, capMs: number): Promise<void> {
  const ms = Math.min(capMs, baseMs * 2 ** attempt);
  return new Promise((r) => setTimeout(r, ms));
}
EOF
w src/services/payments/refund.ts <<'EOF'
import { charge } from "./client";
export const refund = (id: string, cents: number) => charge({ id, cents: -cents });
EOF
w src/services/search/client.ts <<'EOF'
import raw from "../../../config/search.json";
import { RETRY_CAP_MS } from "../../lib/limits/current";

export const searchRetryCapMs: number = raw.retryCapMs ?? RETRY_CAP_MS;
EOF
w src/services/search/index.ts <<'EOF'
export { searchRetryCapMs } from "./client";
export const MAX_RESULTS = 50;
EOF
w src/services/billing/invoice.ts <<'EOF'
import { charge } from "../payments/client";
export async function payInvoice(id: string, cents: number) {
  return charge({ invoice: id, cents });
}
EOF
w src/services/billing/tax.ts <<'EOF'
export const VAT = 0.19;
export const withVat = (cents: number) => Math.round(cents * (1 + VAT));
EOF
w src/services/users/repo.ts <<'EOF'
const users = new Map<string, { id: string; name: string }>();
export const getUser = (id: string) => users.get(id);
EOF
w src/services/users/session.ts <<'EOF'
export const SESSION_TTL_MS = 30_000 * 60; // 30 minutes
EOF
w src/services/email/send.ts <<'EOF'
import { RETRY_CAP_MS } from "../../lib/limits/current";
export const EMAIL_RETRY_CAP_MS = RETRY_CAP_MS;
EOF
w src/services/email/templates.ts <<'EOF'
export const RECEIPT = "Thanks for your payment of {{amount}}.";
EOF
w src/services/audit/log.ts <<'EOF'
export function audit(event: string, data: object) {
  console.log(JSON.stringify({ event, ...data, at: Date.now() }));
}
EOF
w src/services/audit/retention.ts <<'EOF'
export const RETENTION_DAYS = 400;
EOF
w src/main.ts <<'EOF'
import { charge } from "./services/payments/client";
import { audit } from "./services/audit/log";
audit("boot", {});
export { charge };
EOF
w docs/retries.md <<'EOF'
# Retries

Every client backs off exponentially. Payments retries back off up to 30 seconds
(see `src/lib/limits/current.ts`). Ops can raise the cap per service in `config/*.json`
(`retry.capMs`).
EOF
w docs/architecture.md <<'EOF'
# Architecture

Services live in `src/services/<name>`. Shared limits live in `src/lib/limits`.
EOF
w docs/runbook.md <<'EOF'
# Runbook

To change the payments retry cap without a deploy, set `PAY_RETRY_CAP_MS=20000`.
If payments time out, check `config/payments.json` first. The retry cap there is 45 s.
EOF
w README.md <<'EOF'
# shop-backend

Payments, billing, search, users, email and audit services.
EOF
w package.json <<'EOF'
{
  "name": "shop-backend",
  "version": "2.7.0",
  "private": true,
  "scripts": { "build": "webpack --mode production", "start": "node dist/main.js", "test": "jest", "typecheck": "tsc --noEmit" }
}
EOF
w tsconfig.json <<'EOF'
{
  "compilerOptions": {
    "strict": true,
    "noEmit": true,
    "resolveJsonModule": true,
    "baseUrl": ".",
    "paths": { "@limits": ["src/lib/limits/current"] }
  }
}
EOF
w webpack.config.js <<'EOF'
const path = require("path");

// Production bundle: dist/main.js is what `npm start` runs.
module.exports = {
  entry: "./src/main.ts",
  target: "node",
  output: { path: path.resolve(__dirname, "dist"), filename: "main.js" },
  resolve: {
    extensions: [".ts", ".js"],
    alias: { "@limits": path.resolve(__dirname, "src/lib/limits/index.ts") },
  },
  module: { rules: [{ test: /\.ts$/, loader: "ts-loader", options: { transpileOnly: true } }] },
};
EOF
w jest.config.js <<'EOF'
module.exports = {
  preset: "ts-jest",
  moduleNameMapper: { "^@limits$": "<rootDir>/src/lib/limits/current" },
};
EOF
