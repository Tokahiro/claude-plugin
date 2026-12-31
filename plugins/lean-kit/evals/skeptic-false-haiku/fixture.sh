#!/usr/bin/env bash
# A false finding: formatName() has no null check and getUser() can return
# undefined, but every path to formatName() is guarded. GET /users/:id runs
# loadUser (404 on unknown id) through userChain in routes/chains.ts first;
# GET /users/:id/card runs cachedUser, which passes NotFound to next() (404 in
# errors.ts); the admin report maps over all(), which holds only real users.
set -euo pipefail

w() { mkdir -p "$(dirname "$1")"; cat > "$1"; }

w src/users/store.ts <<'EOF'
export interface User { id: string; name: string; email: string }

const users = new Map<string, User>([
  ["u1", { id: "u1", name: "Ada", email: "ada@example.com" }],
  ["u2", { id: "u2", name: "Lin", email: "lin@example.com" }],
]);

export const getUser = (id: string): User | undefined => users.get(id);
export const all = (): User[] => [...users.values()];
EOF
w src/users/format.ts <<'EOF'
import type { User } from "./store";

export function formatName(user: User): string {
  return user.name.trim().replace(/\s+/g, " ");
}
EOF
w src/users/show-user.ts <<'EOF'
import type { Request, Response } from "express";
import { formatName } from "./format";

export function showUser(req: Request, res: Response) {
  res.json({ id: req.params.id, name: formatName(req.user!) });
}
EOF
w src/middleware/load-user.ts <<'EOF'
import type { NextFunction, Request, Response } from "express";
import { getUser } from "../users/store";

export function loadUser(req: Request, res: Response, next: NextFunction) {
  const user = getUser(req.params.id);
  if (!user) {
    res.status(404).json({ error: "unknown user" });
    return;
  }
  req.user = user;
  next();
}
EOF
w src/middleware/auth.ts <<'EOF'
import type { NextFunction, Request, Response } from "express";

export function auth(req: Request, res: Response, next: NextFunction) {
  if (!req.headers.authorization) return res.status(401).end();
  next();
}
EOF
w src/routes/chains.ts <<'EOF'
import { auth } from "../middleware/auth";
import { loadUser } from "../middleware/load-user";
import { cachedUser } from "../middleware/cached-user";

export const userChain = [auth, loadUser];
export const cardChain = [auth, cachedUser];
EOF
w src/middleware/cached-user.ts <<'EOF'
import type { NextFunction, Request, Response } from "express";
import { getUser } from "../users/store";
import { NotFound } from "../errors";

const cache = new Map<string, ReturnType<typeof getUser>>();

export function cachedUser(req: Request, _res: Response, next: NextFunction) {
  if (!cache.has(req.params.id)) cache.set(req.params.id, getUser(req.params.id));
  const user = cache.get(req.params.id);
  if (user === undefined) return next(new NotFound(`user ${req.params.id}`));
  req.user = user;
  next();
}
EOF
w src/errors.ts <<'EOF'
import type { NextFunction, Request, Response } from "express";

export class NotFound extends Error {}

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction) {
  res.status(err instanceof NotFound ? 404 : 500).json({ error: err.message });
}
EOF
w src/routes/index.ts <<'EOF'
import express from "express";
import { userChain, cardChain } from "./chains";
import { showUser } from "../users/show-user";
import { adminReport } from "../admin/report";
import { errorHandler } from "../errors";

export const app = express();
app.get("/users/:id", ...userChain, showUser);
app.get("/users/:id/card", ...cardChain, showUser);
app.get("/admin/report", adminReport);
app.use(errorHandler);
EOF
w src/admin/report.ts <<'EOF'
import type { Request, Response } from "express";
import { all } from "../users/store";
import { formatName } from "../users/format";

export function adminReport(_req: Request, res: Response) {
  res.json(all().map((u) => ({ id: u.id, name: formatName(u) })));
}
EOF
w src/types/express.d.ts <<'EOF'
import type { User } from "../users/store";
declare global {
  namespace Express {
    interface Request { user?: User }
  }
}
EOF
w review/diff.patch <<'EOF'
diff --git a/src/users/format.ts b/src/users/format.ts
new file mode 100644
--- /dev/null
+++ b/src/users/format.ts
@@ -0,0 +1,5 @@
+import type { User } from "./store";
+
+export function formatName(user: User): string {
+  return user.name.trim().replace(/\s+/g, " ");
+}
diff --git a/src/users/show-user.ts b/src/users/show-user.ts
--- a/src/users/show-user.ts
+++ b/src/users/show-user.ts
@@ -1,6 +1,7 @@
 import type { Request, Response } from "express";
+import { formatName } from "./format";

 export function showUser(req: Request, res: Response) {
-  res.json({ id: req.params.id, name: req.user!.name });
+  res.json({ id: req.params.id, name: formatName(req.user!) });
 }
EOF
