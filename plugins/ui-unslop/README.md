# ui-unslop

Redesigns web pages and Artifacts that look AI-generated. The page gets a look that fits your
product, and plain text instead of hype. Your features and the order of the sections stay.

![A landing page before and after. Before: purple gradients, glows, emoji and "Supercharge Your Invoicing Workflow with AI!". After: a pale page, one green, "Invoices for translators, by the word, line or hour" and a sample invoice.](../../docs/images/ui-unslop.png)

*A real run on a test page for an invoicing app, with one question in between. The "AI-powered"
badge went because the page never says what the AI does.*

## Features

- A look of your own, not another template: it proposes a direction from what your product is and
  who it is for, keeps the colors, logo and typeface of a real brand, and waits for your answer
- Nine passes in a fixed order: spacing, color, icons, text, type, layout, details, visuals and
  motion
- Hype words go, and so do claims that you do not confirm, such as "Loved by 10,000+ teams"
- Faults that stop visitors are fixed too, such as sideways scrolling on a phone
- It changes only what the page needs. When nothing is wrong, it says so and changes nothing
- On request, a video of about 10 seconds in which your page changes step by step

It works on React, Tailwind, plain HTML and CSS, and Artifacts. From a live link or a screenshot you
get a redesigned page in code, and the live site does not change.

It is not for prose, native apps or Slint. To find out what is hard to use on a page, take
[ux-designer](../ux-designer/README.md) first.

## Installation

```bash
claude plugin install ui-unslop --marketplace Tokahiro/claude-plugin
```

Then start a new session. For cloud sessions and Projects, see
[Installation](../../README.md#installation) in the main README.

Some tasks need more: a live link needs Node.js and Playwright in your project (`npm install -D
playwright`, then `npx playwright install chromium`), and the video also needs ffmpeg.

## Usage

```
Unslop the landing page in index.html
```

First you get an audit and a direction. This is part of the answer for the page above, shortened:

> - **Icons:** six emoji (✨ twice, 🚀, ⚡, 🔒, 🤖).
> - **Copy:** "Supercharge", "Unlock", "Seamless. Modern. Revolutionary.", exclamation marks. The
>   real product, billing for translators, is hidden in the subhead.
>
> **Direction**
>
> - **World:** bilingual dictionaries and parallel text. This gives a pale page with a slight
>   green-grey tint, near-black ink, and one dark green accent from dictionary cloth.
> - **Moment:** one finished invoice, built in code, with a word, a line and an hour item that add
>   up.

Answer "go", or say what to change. Then it edits the page and reports what changed in each pass.

Another product gets another look. This is a dashboard for a bicycle workshop:

![A dashboard before and after. Before: the same purple gradients, glowing cards and emoji. After: a dark grey page with one pale green, thin icons, a drawing of the part for each repair, and a chart with days and numbers.](../../docs/images/ui-unslop-app.png)

*Also a real run on a test page. The old chart had no numbers. Claude read them from the bars and
asked to have them checked.*

> [!WARNING]
> It rewrites the text of your page, so commit your work first. At the end, Claude may run
> `npx impeccable`, a program by someone else that npm downloads. Tell Claude to skip it if you do
> not want that. For pictures, Claude can use an image service that you have connected. That can
> cost money, so it shows you the prompt and asks first.

## Documentation

- [Changes from upstream, updates and evals](CONTRIBUTING.md)

## License

[CC BY 4.0](LICENSE), with parts under MIT and Apache-2.0 ([NOTICE](NOTICE.md)). This is a changed
copy of [heydamir/unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky
([@heydamir](https://x.com/heydamir)).
