---
description: A signup form review ranks findings by impact and cites WCAG criteria by number (at least three citations).
max_turns: 12
allowed_tools: [Read, Glob, Grep, Skill]
---

Please review the usability and accessibility of our signup form before launch.

```html
<form>
  <input type="text" placeholder="Email">
  <input type="password" placeholder="Password (8+ chars, 1 number, 1 symbol)">
  <div style="color:#bbb;font-size:11px">By signing up you agree to our terms</div>
  <div onclick="submit()" style="background:#4f46e5;color:#fff;padding:4px 8px">Sign up</div>
  <span class="error" style="color:red;display:none">Error</span>
</form>
```
