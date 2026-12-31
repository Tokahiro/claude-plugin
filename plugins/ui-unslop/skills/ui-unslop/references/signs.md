# Signs of slop

Go through every group and note each sign you find with where it lives. Each line pairs the sign with its fix.

## Surfaces and color

- Purple to blue or violet to pink gradients on backgrounds, cards, buttons or the active nav item → one neutral surface, accent only where it means something
- Gradient text in headings, numbers or the logo → solid primary text color
- Colored glows, like `shadow-[0_0_20px_rgba(139,92,246,0.5)]`, `drop-shadow` on emoji or glowing pills → remove, depth from surface steps and hairlines
- Radial color washes or blurred blobs behind content → remove
- Neon or high contrast colored borders → hairline at 6 to 10% opacity
- Many near identical tints of the same hue for text, like five lavenders → three text roles from one neutral ramp
- Every element highlighted, so nothing stands out → one accent used once or twice per screen
- Glass cards with a white inner highlight and a colored shadow → plain raised surface with a hairline

## Type

- Headings at weight 800 or 900 → 400 to 500 and size for hierarchy
- Uppercase labels with wide tracking, like `NAVIGATION` or `PAID THIS MONTH` → sentence case at normal or slightly open tracking
- Too many sizes and weights on one screen → a few sizes from the scale, weights 400 and 500
- Numbers in mixed formats, like `$48,210` next to `$124,860.40`, or `07` → one format, tabular figures
- Negative letter spacing on small text → zero or slightly positive
- Italic used for emphasis → color or weight instead

## Icons

- Emoji as nav icons, label decoration or status, like 🏠 📥 🚀 💰 ⚠️ 📈 🔥 😬 → one line icon set or nothing
- Emoji inside pills and counts, like `18 👤` → plain number
- Icons in many sizes and colors → one size, one stroke, text role color
- Icons nudged off the column → same icon box width in every row
- A sparkle ✨ for anything AI → remove or use a plain icon only where it explains something

## Spacing

- Arbitrary values, like `mt-[13px]`, `ml-[7px]`, `h-[31px]` → steps on the 4px scale
- Rows in one list with different heights or gaps → one height, one gap
- Groups that sit closer to their neighbours than to their own items → smaller gaps inside groups, bigger between them
- Uneven padding inside sibling cards → one padding
- Big empty gaps above a section and cramped space below it → balanced rhythm

## Copy

- Greeting headlines, like `Welcome back, Damir! 👋` → the page or period as the title
- Exclamation marks and `!!` → plain statement
- Changes without a reference, like `+12%!!` or `3 less!!` → `+12% vs last month`, `3 fewer vs last month`
- Wordy placeholders, like `Search anything...` → `Search`
- Hype words, like supercharge, seamless, unlock, magic, revolutionize → what the thing actually does
- Trailing periods on labels and buttons → none
- Fake looking data in a product preview or dashboard, like `$123,456` or `[X]` → plausible numbers, but never in a proof slot (see Copy in SKILL.md)

## Components

- Glowing pills for counts, plans, shortcuts or status → quiet mono text or a keycap
- `PRO`, `New ✨`, `Beta 🚀` badges everywhere → remove or one quiet text badge
- Every element a full pill, from search to buttons to cards → radius by size, nested radius math
- Charts with rainbow bars, glowing bars, pill shaped bars or uppercase day labels → one or two series, muted grid and mono labels, one highlight color
- Every chart or stack in several shades of the accent, so nothing leads → neutral steps with the accent only on the one thing that matters
- Sparklines, tallies or mini bars added to every stat card → the number, its label and its change
- Equal cards side by side, each with the same chart or layout → one main chart, compact stats, varied widths
- Logo as a gradient tile with a sparkle and a gradient wordmark → product name as text plus a simple flat mark
- Logo mark as a glossy orb, a gradient ball or a glowing dot → a flat glyph in one solid color, or the wordmark alone

## Landing pages and heroes

- A pill badge above the headline, like `✨ Introducing X 2.0` → remove, or a quiet text link if it is real news
- A headline that could fit any product, like `Supercharge your workflow with AI` → say what the product does for whom
- Gradient or shimmer on the headline → solid text
- Floating blobs, orbs, grids and glowing lines behind the hero → plain background or one real product visual
- Everything stacked and centered, headline, text, buttons and a picture below → an asymmetric split or text over a large product view, see the Layout pass
- Three or more buttons, or chips and avatars stacked under the buttons → one primary and at most one secondary action
- `Trusted by 10,000+ teams`, `Loved by 10,000+`, rows of avatar dots or five stars without a source → ask if it is real, then make it quiet and specific or remove it
- Parallax and elements floating on scroll → static layout, motion only with a purpose
- Feature cards with an emoji, a bold title and a vague line each → fewer features, concrete copy, line icons or none

## Page shape

The text in brackets says when the sign is fine. Adapted from better-design by Moddingflow (MIT), license text in [NOTICE.md](../../../NOTICE.md).

- Hero, three feature cards, a call-to-action band and a footer, the same shape as any other page → sections from the visitor's job, like book, buy, attend or download, in the order they need them
- The page ends on an email sign-up band whatever the product is → end on the job's action or its facts, like booking and hours, tickets or the download (fine when the job is to subscribe or join)
- `01`, `02`, `03` labels above section headings → headings that state the section's fact (fine for a real sequence the user follows)
- A section that is only a heading and one paragraph → give it mass, like a visual, three or more real items or a table, or merge it (once per page, a one-line band with one action is fine)
- More than about 80 words on one screen of a landing page, or a first screen at 1280×800 that does not show the headline, one sentence and the main action → one idea per screen, move detail to where it is needed (fine for docs and long reads)
- A hand-drawn browser bar with traffic lights, or a styled box posing as the product → the real product, captured or built at full fidelity, or no frame (fine as a marked stand-in while the product does not exist)
- Rows of identical dots, ticks or squares standing for a quantity → the number in type, with its unit and what it compares to
- A hero and marketing sections inside a working tool → open on the work: data, the next action and the current context

## Visuals

- Glossy 3D blobs, orbs, liquid chrome shapes or a purple nebula as the hero visual → the product itself or one concrete metaphor for what it does
- Stock robots, glowing brains, circuit lines or holograms for anything AI → remove, or show what the AI actually produces
- Text, fake buttons or a fake logo baked into an image → real text in the page, a clean image without text
- An image that does not blend into the page, with a hard edge and a different black → background matched to the page and a soft mask at the edges
- A visual on every section → one visual where it helps, usually only the hero

## Motion

- `animate-pulse`, `animate-ping` or breathing glows on things that are not live → static
- `transition-all` and `hover:scale` on cards and buttons → color or surface step on hover, a tiny scale down on press
- Bouncy springs and overshoot on simple UI → one ease-out curve
- Everything flying in on load from different directions → one short fade and rise with a small stagger
- Parallax, floating loops and elements that move on scroll → static layout
- Animating width, height, top or left → transform and opacity

## Right to left

The fixes are explained in [rtl.md](rtl.md).

- Arabic or Hebrew text aligned left, or a page without `dir="rtl"` and `lang` → set both on the root and align to the start
- The sidebar, logo and back arrow still on the left of an Arabic screen → mirror the layout with logical properties
- `ml-*`, `mr-*`, `left-*` and `text-left` in an RTL screen → `ms-*`, `me-*`, `start-*` and `text-start`
- Next and back arrows or chevrons pointing the left to right way → mirror directional icons only, keep media controls and objects as they are
- Progress bars filling from the left → fill from the right
- Letter spacing or `tracking-*` on Arabic, often from uppercase label styles → 0
- Fake italic or fake bold on Arabic, or a Latin font falling back to a system Arabic font → a family drawn for Arabic with real weights
- Cairo or Tajawal on everything with nobody choosing it → a family picked for the character
- Western and Arabic-Indic digits mixed on one screen, like `٣` next to `3` → one digit system
- Latin words or numbers pushing punctuation to the wrong side, or a sign jumping to the end, like `12%+` → `<bdi>` or `unicode-bidi: isolate`, `<bdi dir="ltr">` for signed numbers
- Tight Latin line height clipping dots and vowel marks → 1.6 to 1.8 for body, 1.3 to 1.4 for headings
- Latin punctuation in Arabic, like `,` and `?` → `،` and `؟`
- Arabic hype and greetings, like `تجربة ثورية!` or `أهلاً بعودتك! 👋` → what the product does, the page name as the title
- Gradient text, glow or animation on Quranic or other quoted text → plain text in a reading face, exact from a verified source

## Detector signs

These match rules of the impeccable detector, which can flag them in code or, for rendered rules, on a local URL (see step 6 in SKILL.md). The text in brackets says when the sign is fine. Adapted from impeccable by Paul Bakaus (Apache-2.0), see [NOTICE.md](../../../NOTICE.md).

- A colored bar down one side of a rounded box, as a one-sided border, inset shadow or pseudo-element → a full hairline border, a background tint, or a leading icon or label
- Cards inside cards → one container; inner groups get spacing or a hairline divider
- A small rounded-square icon tile above every feature heading → icon and heading side by side, or the icon in the text flow without its own box
- Hard offset shadows like `box-shadow: 4px 4px 0` → depth as the Color pass says: surface steps and hairlines, small soft shadows only on light themes (fine when the whole look is really neobrutalist)
- Every card in a row with a hairline border plus a wide soft shadow → the hairline alone, depth as the Color pass says (fine on one floating panel)
- Repeating stripes or a grid-line pattern as a decorative background on any section, not only the hero → plain surface
- An auto-scrolling marquee, or a fake blinking cursor in a hero → static content; a caret only in a real input
- Oversized italic serif as the hero headline, like Fraunces, Playfair or Recoleta italic → set it roman or choose another display face
- A border, padding, margin or bolder text that appears on hover or focus and moves the things around it → every state keeps the size it has at rest; change only color, outline or surface (the version pinned in step 6 does not check this yet)
- Gray text on a colored surface → a text role from the ramp with enough contrast on that surface, or near-white
- Em-dashes all through the body copy → commas, colons, periods or brackets (a few in a long text are fine)
- Three or more sections that end on a short rebuttal like `Not a feature. A platform.` or `X. No Y.` → plain statements (fine once on a page)
- Calling something "theater", like `security theater` → say plainly what it does or does not do

## Template look

These are not slop, but they are what a cleaned up screen falls back to when nobody made a decision. Watch for them after the passes.

- Pure grey #161616 page, Inter, white text and the old brand color on one button, on a product whose world is warm or bright → a ramp tinted toward the world and an accent from it
- A headline that would fit another product if you swapped the name → say what this product does, with its own nouns
- A hero visual that is an empty box or a generic picture → a product preview in code or an image from the world
- Every product getting the same layout, type and palette → let the direction choose
- A component kit left at its defaults on every surface, like `rounded-lg border shadow-sm` cards, muted text under every title and a badge on every row → keep the kit as parts and let the direction set surfaces, type and accents (from unslop-anything, MIT, see [NOTICE.md](../../../NOTICE.md))

## Default looks

Like the template look, these are not slop, so they do not count toward the amount of slop in step 3. Generated pages cluster around five looks. Each one is fine when the brief asks for it or the product's real brand already has it. When the direction leaves that choice open, they are defaults, not decisions. Check the direction and the finished screen against them.

- All three together: warm cream page near #F4F1EA, high contrast serif display, terracotta or clay accent near #D97757 → a palette from the product's world; #D97757 is Claude's own accent, so on another product it reads as a tell
- Near-black page with one acid green or vermilion accent → a ramp and an accent from the world, not the darkest page plus the loudest color
- Broadsheet layout: hairline rules, zero radius and dense newspaper columns on a product that is not about reading → a layout from what the screen shows
- SaaS card kit: content cut into identical rounded cards, one radius everywhere, the same soft grey shadow under each, gradient washes as decoration → as with kit defaults above: fewer containers, radius by size, surface steps
- Template chrome on every page, whatever the subject: a tracked uppercase eyebrow above each heading, meta joined with middle dots like `A · B · C`, labels like `WORD — fragment`, an untinted #0B0B0B or #111 in place of the ramp's own darkest step, mono on every small label, `→` after link and button text → keep only the devices that carry information; mono stays for figures and meta

---

Part of unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0. Keep this credit in copies and adaptations.
The "Default looks" group is adapted from the `frontend-design` skill in [anthropics/skills](https://github.com/anthropics/skills/tree/main/skills/frontend-design), licensed Apache-2.0, license text in [LICENSE-APACHE](../../../LICENSE-APACHE), condensed into sign → fix lines.
