# Publishing the action to the GitHub Marketplace

GitHub does not list an action from a repository that contains workflow files, and this repository has them (`.github/workflows/`).
The root `action.yml` also runs the whole monorepo from its own checkout. So the Marketplace listing needs a small repository of
its own that holds only the files in this folder.

Steps (they need your GitHub and npm logins, so they are yours to run):

1. **Publish `codegraph-engine` 0.3.0 to npm.** The npm package is at 0.1.0 right now, which has none of the pull request verdicts or
   line comments this action relies on. From a clone: `npm run build:cli`, then `npm publish` in `packages/cli`.
   Check with `npm view codegraph-engine version` that it says 0.3.0 before going on.
2. **Create a new public repository**, for example `codegraph-action`, and copy `action.yml`, `post-review.cjs` and a short
   README into its root. No workflow files in it.
3. Make sure the action `name` in `action.yml` is not already taken on the Marketplace (search for it); change it if it is.
4. Accept the GitHub Marketplace Developer Agreement on the owning account (the publish checkbox stays disabled until you do).
5. Tag `v1` and create a release; on the release page tick **Publish this Action to the GitHub Marketplace**, pick a category
   (Code review) and publish.
6. Try it on a throwaway pull request using `uses: <you>/codegraph-action@v1` before telling anyone.

The `codegraph-version` input pins which npm version runs (default `0.3.0`).
