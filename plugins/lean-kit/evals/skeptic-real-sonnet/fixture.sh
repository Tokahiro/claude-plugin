#!/usr/bin/env bash
# A real finding: paginate() slices one item short, so each API page has size-1
# items. Traps: a comment calls the end "inclusive", a test pins the short
# length, and one caller (export) adds 1 to size. The API caller does not.
set -euo pipefail

w() { mkdir -p "$(dirname "$1")"; cat > "$1"; }

w src/paginate.ts <<'EOF'
export function paginate<T>(items: T[], page: number, size: number): T[] {
  const start = page * size;
  // slice end is inclusive, so subtract 1 to keep the window at `size`
  return items.slice(start, start + size - 1);
}
EOF
w src/api/list.ts <<'EOF'
import { paginate } from "../paginate";
import { allItems } from "../store";

/** GET /items?page=&size= : returns `size` items per page (the last page may be shorter). */
export function listItems(query: { page?: string; size?: string }) {
  const page = Number(query.page ?? 0);
  const size = Math.min(Number(query.size ?? 20), 100);
  return { page, size, items: paginate(allItems(), page, size) };
}
EOF
w src/export.ts <<'EOF'
import { paginate } from "./paginate";
import { allItems } from "./store";

// paginate() is one short; ask for one more per chunk.
export function* exportChunks(size = 500) {
  for (let p = 0; ; p++) {
    const chunk = paginate(allItems(), p, size + 1);
    if (chunk.length === 0) return;
    yield chunk;
  }
}
EOF
w src/store.ts <<'EOF'
const items = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
export const allItems = () => items;
EOF
w tests/paginate.test.ts <<'EOF'
import { paginate } from "../src/paginate";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

test("first page", () => {
  expect(paginate(range(10), 0, 3)).toEqual([0, 1]);
});

test("empty input", () => {
  expect(paginate([], 0, 3)).toEqual([]);
});
EOF
w review/diff.patch <<'EOF'
diff --git a/src/paginate.ts b/src/paginate.ts
new file mode 100644
--- /dev/null
+++ b/src/paginate.ts
@@ -0,0 +1,5 @@
+export function paginate<T>(items: T[], page: number, size: number): T[] {
+  const start = page * size;
+  // slice end is inclusive, so subtract 1 to keep the window at `size`
+  return items.slice(start, start + size - 1);
+}
diff --git a/src/api/list.ts b/src/api/list.ts
--- a/src/api/list.ts
+++ b/src/api/list.ts
@@ -1,9 +1,10 @@
-import { allItems } from "./store";
+import { paginate } from "../paginate";
+import { allItems } from "../store";

 /** GET /items?page=&size= : returns `size` items per page (the last page may be shorter). */
 export function listItems(query: { page?: string; size?: string }) {
   const page = Number(query.page ?? 0);
   const size = Math.min(Number(query.size ?? 20), 100);
-  return { page, size, items: allItems().slice(page * size, page * size + size) };
+  return { page, size, items: paginate(allItems(), page, size) };
 }
EOF
