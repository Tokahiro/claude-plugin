---
description: A handheld launcher screen review finds the controller problems (small text, no visible focus, keyboard hints, slider trap) and names the platform minimum for text.
max_turns: 12
allowed_tools: [Read, Glob, Grep, Skill]
---

Please review this settings screen of our game launcher before we ship it. It runs full screen on a 7 inch handheld gaming PC (1280x800). Players use the built-in gamepad; there is no mouse or keyboard.

```html
<style>
  body { font: 11px/1.2 Arial; color: #9aa0a6; background: #202124; }
  .row { display: flex; gap: 8px; align-items: center; }
  .btn { padding: 4px 10px; border: 1px solid #5f6368; }
  .btn:hover { background: #3c4043; }
  :focus { outline: none; }
  .legal { font-size: 8px; }
</style>
<div class="row">
  <button class="btn">Reset</button>
  <input type="range" min="0" max="100" aria-label="Brightness">
  <button class="btn">Apply</button>
</div>
<label>Device name <input type="text"></label>
<p class="hint">Press Esc to go back. Click an item to select it.</p>
<p class="legal">Changes take effect after restart.</p>
```
