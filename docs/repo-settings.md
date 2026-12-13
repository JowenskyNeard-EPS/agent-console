# Repository settings

Apply these on GitHub after the first CI run. Required checks are selectable only after the workflow has run once on this repository; until then `verify` and `e2e` do not appear in the list.

## Branch protection for `main`

Use a branch ruleset (or classic branch protection) targeting `main`:

1. Require a pull request before merging.
2. Require status checks to pass: `verify` and `e2e`.
3. Require the branch to be up to date before merging.
4. Block force pushes.
5. Block deletion of `main`.
6. Leave the bypass list empty. Do not allow bypass, including for admins.
7. Required approvals: 0 (single maintainer).
8. Allowed merge methods: squash only.

`e2e-run` is the matrix job. The required check is the gate job named `e2e`.

## Secret scanning

In Settings → Code security (or Code security and analysis):

1. Enable secret scanning.
2. Enable push protection.

## Actions permissions

In Settings → Actions → General:

1. Workflow permissions: read repository contents (read-only).
2. Fork pull request workflows: require approval for first-time contributors' workflow runs.
