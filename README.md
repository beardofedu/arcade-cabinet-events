# OPEN / PLAY

**Good games. Open source. Zero coins.** A community-powered browser arcade.

[Play the arcade](https://beardofedu.github.io/arcade-cabinet-events/) ·
[Submit a game](https://github.com/beardofedu/arcade-cabinet-events/issues/new?template=game.yml) ·
[Browse the catalog](games.json)

![An original neon cyan and magenta arcade cabinet, created with Copilot image generation](public/arcade-cabinet.png)

## How it works

The static site loads **`games.json`**, the only catalog source of truth. Search by
game, creator or genre, choose Play, acknowledge the external host, and use the
cabinet or fullscreen. Stop unloads the game. Every card links to its source and
original playable site. All asset paths are relative, including when served under
`/arcade-cabinet-events/`.

The cabinet uses the original artwork generated for this project with Copilot
image generation. Game-card graphics are CSS, not third-party screenshots.

### Community submissions

1. Open a **Submit a game** issue. Keep the `[Game]:` title prefix.
2. Provide the original public GitHub repository, HTTPS playable URL, exact
   GitHub-detected SPDX license, genre, description, and controls.
3. The workflow parses the issue as data, rejects malformed fields and duplicates,
   verifies repository and license metadata with the GitHub API, and updates
   `games.json` on `main` through the Contents API.
4. The bot comments with the catalog commit and closes accepted issues. Invalid
   issues remain open with feedback; edit the issue to retry. Operational failures
   appear as failed Actions runs rather than false validation success.
5. That **same workflow** builds and deploys Pages. An accepted comment confirms
   the catalog commit, not a successful deployment; see Actions for publish status.

Direct catalog commits are intentional: no submitted code or generated PR is
merged. A compare-and-swap on the file's Git SHA serializes competing writes;
conflicts re-read the latest catalog and retry up to eight times, never
overwriting another addition. If contention exhausts retries, rerun the failed
workflow. Deployment jobs are separately serialized and check out current `main`
when they start. GitHub may replace a pending deployment with a newer one; the
latest deployment includes all committed additions.

**No PAT, PR-creation setting, or recursive workflow trigger is needed.**
`GITHUB_TOKEN` catalog commits do not trigger `push` workflows, so deployment is
explicitly a dependent job of the issue workflow. Pushes by humans and manual
workflow dispatch also deploy.

## Seed games

Repository license metadata and playable HTTPS responses were checked when added
(December 3, 2026). Availability and third-party behavior can change.

| Game | Source | GitHub SPDX license | Play |
|---|---|---|---|
| 2048 | [gabrielecirulli/2048](https://github.com/gabrielecirulli/2048) | MIT | [Original](https://gabrielecirulli.github.io/2048/) |
| Clumsy Bird | [ellisonleao/clumsy-bird](https://github.com/ellisonleao/clumsy-bird) | GPL-3.0 | [Original](https://ellisonleao.github.io/clumsy-bird/) |
| JavaScript Racer | [jakesgordon/javascript-racer](https://github.com/jakesgordon/javascript-racer) | MIT | [Original](https://jakesgordon.com/games/racer/) |

JavaScript Racer sends `X-Frame-Options: DENY`; use **Original** to play. Clumsy
Bird's repository is archived. 2048's original Pages URL redirects to its current
host, which may have changed since the open-source release. Repository licenses
describe source, not a guarantee about every asset or a hosted deployment.
Games are linked/embedded, never copied, bundled, or relicensed.

## Security model and limitations

- Issue text is **untrusted data**, never inserted into shell commands, workflow
  expressions, scripts, or HTML. The parser accepts exactly seven named sections,
  bounded single-line text, supported genres and recognized SPDX identifiers.
- Only canonical `https://github.com/OWNER/REPOSITORY` URLs are accepted. The API
  must confirm a public, enabled, non-fork repository and an exactly matching
  supported license. The supported list is in `scripts/catalog.mjs`; unidentified,
  custom, or unsupported licenses are rejected rather than guessed.
- Playable links require HTTPS, a DNS-style public hostname, no credentials or
  custom ports. Private IP literals, local/reserved suffixes, and malformed URLs
  are rejected. **No submitted playable URL is fetched by Actions**, avoiding an
  attacker-controlled runner-side request. DNS resolution, redirect destinations,
  ownership of playable hosts, and correspondence to repository code are not
  certified. A public hostname may still resolve privately.
- Games load only after explicit user confirmation in a sandboxed iframe with
  `allow-scripts allow-pointer-lock` and fullscreen permission, **without**
  `allow-same-origin`, top navigation, popups, downloads, forms, camera or microphone.
  Even a game on this account's Pages origin gets an opaque iframe origin.
  No game executes in the arcade origin, Actions runner, or privileged context.
- The site uses `textContent` for metadata and a restrictive CSP. There is no
  dependency install, submitted checkout, package execution, or secrets exposure.
  Actions are pinned to full commit SHAs; checkout credentials are not persisted.
  Issue jobs get only contents/issue write; publish jobs get contents read,
  Pages write and OIDC. PR CI has read-only access.
- The sandbox may break games needing storage, origin access or popups. Embedding
  can be refused by a host's CSP/X-Frame-Options. Browsers cannot reliably detect
  that failure cross-origin, so **Open original** is always available, rather
  than claiming successful loading. External tabs leave the sandbox; use judgment.
- License checks are not a security, copyright, moderation, or gameplay audit.
  Third-party hosts may track visitors, show ads, redirect, or change content.
  Maintainers should review the catalog and remove abusive, dead, or misleading
  entries through normal reviewed changes. Report concerns in a regular issue.

## Run locally

Node.js 22+; no npm dependencies or installation step.

```sh
npm test
npm run check
npm run build
python3 -m http.server 8080 --directory dist
```

Open `http://localhost:8080`. `dist/` is generated and ignored. `public/` holds
the UI and cabinet artwork; `scripts/` holds the shared validator, API updater
and explicit allowlist build; `test/` exercises issue parsing, unsafe input,
license checks, duplicates, concurrent updates, and accepted/rejected outcomes.

## GitHub repository settings

- Keep the repository public with Issues and Actions enabled.
- **Settings → Pages → Build and deployment → Source: GitHub Actions**.
  Create/enable the `github-pages` environment if your account requires it;
  permit deployments from `main`. Required environment approval will pause
  unattended deployment until a human approves.
- Allow the pinned `actions/checkout`, `actions/setup-node`,
  `actions/upload-pages-artifact`, and `actions/deploy-pages` actions under
  organization/repository Actions policy.
- Allow the issue job's declared `contents: write` and `issues: write`, and
  the publish job's `pages: write` and `id-token: write`.
  The ordinary read-only default token setting is sufficient when policy
  permits per-job write grants. No Actions PR creation/approval setting is used.
- `main` must permit the bot's direct catalog commits. If branch protection or
  rulesets require PRs, signatures, or status checks on every change and do not
  permit these writes, automatic intake fails explicitly. Do not weaken an
  existing organizational policy; arrange an approved bot exception or switch
  to a separately designed reviewed-PR intake.
- Run **Community arcade → Run workflow** to publish initially or recover a
  deployment after fixing Pages permissions. Manual catalog edits are validated
  by the publish job; pull requests run the same tests and build in CI.

The site code is MIT-licensed. Linked games retain their respective licenses.
