# claude-plugin

[![checks](../../actions/workflows/checks.yml/badge.svg)](../../actions/workflows/checks.yml)

Five plugins for Claude Code, in one marketplace named `tokahiro`. They review code and
screens, redesign pages that look AI-generated, question a plan before you build it, and keep
replies short. Each one works without the others.

![Five pictures, each with its plugin's name: a review by several agents, a sign-up form before and after, a landing page before and after, a question about a plan with the answer, and a long sentence beside a short one.](docs/images/plugins.png)

*Made from real runs. The picture of lean-kit is a drawing.*

## Plugins

- [lean-kit](plugins/lean-kit/README.md) runs reviews, builds and research in separate agents, for
  long sessions and work in several parts
- [ux-designer](plugins/ux-designer/README.md) finds what is hard to use or not accessible in a UI,
  and guides Claude while it builds one, from web pages to terminals and gamepads
- [ui-unslop](plugins/ui-unslop/README.md) gives a web page or Artifact that looks AI-generated a
  look of its own
- [grill](plugins/grill/README.md) asks the open questions of a plan before you build it
- [ste-brief](plugins/ste-brief/README.md) makes replies short, in plain sentences. With lean-kit
  you do not need it: lean-kit asks for such replies already

For a page that is hard to use and also looks generic, start with ux-designer. ui-unslop changes the
look and the text, but keeps the features and the order of the sections.

lean-kit is the only one with hooks: it acts in every session, not only when you call it. It can
also use a large part of your Claude usage limit. Read
[what it costs](plugins/lean-kit/README.md#installation) first.

## Installation

Choose one of two ways.

### On your computer

```bash
claude plugin install grill --marketplace Tokahiro/claude-plugin
```

Change `grill` to the name of the plugin that you want, and start a new session. The command needs
git and Claude Code v2.1.292 or later, and lean-kit needs v2.1.293.

### On your claude.ai account

Only this way reaches cloud sessions and Projects. Terminal sessions that are signed in with the
account get the plugins too.

1. Open [claude.ai/customize/plugins](https://claude.ai/customize/plugins) in the browser and add
   the marketplace `Tokahiro/claude-plugin`.
2. Add the plugins you want, and turn on "Sync automatically".
3. Start a new session or thread. In a terminal, the sync can end after the start. Then run
   `/reload-plugins`.

More about both ways: [installing plugins](https://code.claude.com/docs/en/plugins/install) and
[plugins on claude.ai](https://claude.com/docs/plugins/overview).

## Updates and removal

Plugins on your claude.ai account update with the sync. On your computer, run these two commands,
and start a new session:

```bash
claude plugin marketplace update tokahiro
claude plugin update grill@tokahiro
```

`claude plugin disable grill@tokahiro` switches a plugin off, `enable` switches it on again, and
`uninstall` removes it.

## Documentation

- [Tests and versions](CONTRIBUTING.md), for your own fork: this repository takes no issues or
  pull requests
- [Test results of lean-kit](plugins/lean-kit/docs/results.md)

## License

[MIT](LICENSE), except ui-unslop, which is CC BY 4.0 with parts under MIT and Apache-2.0
([NOTICE](plugins/ui-unslop/NOTICE.md)). Each plugin has its own `LICENSE` file. ux-designer,
ui-unslop, grill and some parts of lean-kit build on work by others, and their READMEs name the
authors. The plugins are not affiliated with Anthropic.
