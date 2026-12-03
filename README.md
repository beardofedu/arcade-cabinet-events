# arcade-cabinet-events

A community-powered browser arcade. Open-source games hosted on GitHub play directly on the screen of a neon arcade cabinet (artwork made with Copilot image generation).

**Play:** https://beardofedu.github.io/arcade-cabinet-events/

![Arcade cabinet](public/arcade-cabinet.png)

## Add a game

1. Open a [**🕹️ Add a game to the cabinet**](../../issues/new?template=add-game.yml) issue.
2. Fill in the repository, title, play URL, description, and controls.
3. The [`Add game from issue`](.github/workflows/add-game.yml) workflow then:
   - parses the issue form and validates it with [`scripts/add-game.mjs`](scripts/add-game.mjs)
   - checks that the repository is public with an open-source license GitHub recognizes
   - checks that the play URL is `https://`, reachable, and doesn't block embedding
   - adds the game to [`public/games.json`](public/games.json), opens a pull request, and merges it
   - redeploys GitHub Pages, comments on the issue, and closes it

If validation fails, the bot comments with what to fix and labels the issue `needs-changes`. Editing the issue reruns the check. Duplicates are closed automatically.

> Games that redirect to another site with JavaScript, or that require a backend, may pass validation but not play inside the cabinet. Remove them by editing `public/games.json`.

## How it works

| Path | Purpose |
|---|---|
| `public/` | Static site deployed to GitHub Pages (`index.html`, `app.js`, `style.css`, artwork) |
| `public/games.json` | The game catalog the cabinet loads |
| `.github/ISSUE_TEMPLATE/add-game.yml` | Submission issue form (applies the `game-submission` label) |
| `.github/workflows/add-game.yml` | Issue → validate → PR → merge → redeploy |
| `.github/workflows/pages.yml` | Deploys `public/` to GitHub Pages |

### Catalog entry format

```json
{
  "id": "nebez-floppybird",
  "title": "Floppy Bird",
  "repo": "nebez/floppybird",
  "repoUrl": "https://github.com/nebez/floppybird",
  "playUrl": "https://nebez.github.io/floppybird/",
  "description": "An HTML5 take on the flappy bird hype.",
  "license": "Apache-2.0",
  "controls": "Space or click to flap",
  "submittedBy": "beardofedu",
  "addedAt": "2026-12-03"
}
```

### Repository settings the automation relies on

- **Settings → Pages → Source:** GitHub Actions
- **Settings → Actions → General → Workflow permissions:** Read and write, with *Allow GitHub Actions to create and approve pull requests* enabled
- Labels: `game-submission`, `needs-changes`, `added`

## Run locally

```sh
python3 -m http.server 8000 --directory public
# test the submission parser without network checks (writes to a copy of the catalog)
cp public/games.json /tmp/games.json
ISSUE_BODY=$'### Repository\n\nowner/repo\n\n### Game title\n\nMy Game\n\n### Play URL\n\nhttps://owner.github.io/repo/\n\n### Description\n\nFun.' \
  CATALOG=/tmp/games.json node scripts/add-game.mjs --skip-network
```
