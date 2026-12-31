# Working on these plugins

Each plugin lives in `plugins/<name>/` with its own README, and `.claude-plugin/marketplace.json` lists them all. All
except ste-brief have a CONTRIBUTING.md of their own with their tests, evals or upstream updates.

The public repository is for reading and installing: it takes no issues or pull requests. You can change the plugins in a fork,
under the license in each plugin's folder.

## Test

Try a working copy without a push:

```bash
claude --plugin-dir plugins/<name>
```

Check the marketplace and each plugin. The first command does not look inside the plugins:

```bash
claude plugin validate .
for p in plugins/*/; do claude plugin validate "$p"; done
```

Read the output: a skill without a valid description gives only a warning.

## Release

Raise the plugin's `version` in `.claude-plugin/plugin.json` with each change: without a new version, no install updates. A plugin
with a CHANGELOG.md also gets a `## <version>` entry.

## Checks

`checks.yml` runs `claude plugin validate` on the marketplace and each plugin, the lean-kit tests, the tests of the repo
scripts, and on a pull request `scripts/check-version-bump.mjs`. That script fails when any file of a plugin changes but its
version does not go up, or when a plugin with a CHANGELOG.md has no entry for the new version.
