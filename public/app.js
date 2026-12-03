const $ = (id) => document.getElementById(id);
const frame = $("game-frame");
const list = $("game-list");
let games = [];
let current = null;

function repoSlug() {
  const { hostname, pathname } = window.location;
  if (hostname.endsWith(".github.io")) {
    const owner = hostname.replace(".github.io", "");
    const repo = pathname.split("/").filter(Boolean)[0];
    if (repo) return `${owner}/${repo}`;
  }
  return "beardofedu/arcade-cabinet-events";
}

function render(filter = "") {
  const q = filter.trim().toLowerCase();
  const shown = games.filter((g) =>
    [g.title, g.description, g.repo].some((v) => (v || "").toLowerCase().includes(q)),
  );
  list.replaceChildren(
    ...shown.map((game) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("aria-current", String(current?.id === game.id));
      const title = document.createElement("strong");
      title.textContent = game.title;
      const desc = document.createElement("span");
      desc.textContent = game.description;
      const meta = document.createElement("small");
      meta.textContent = ` · ${game.repo}`;
      btn.append(title, desc, meta);
      btn.addEventListener("click", () => play(game));
      li.append(btn);
      return li;
    }),
  );
  if (!shown.length) list.innerHTML = "<li>No games match.</li>";
}

function play(game) {
  current = game;
  $("attract").hidden = true;
  frame.hidden = false;
  frame.src = game.playUrl;
  $("now-playing").hidden = false;
  $("np-title").textContent = game.title;
  $("np-desc").textContent = game.description;
  $("np-meta").textContent = [
    game.controls && `Controls: ${game.controls}`,
    game.license && `License: ${game.license}`,
    game.submittedBy && `Added by @${game.submittedBy}`,
  ].filter(Boolean).join(" · ");
  $("np-open").href = game.playUrl;
  $("np-repo").href = game.repoUrl;
  history.replaceState(null, "", `#${game.id}`);
  render($("filter").value);
  frame.focus();
}

async function init() {
  const slug = repoSlug();
  $("submit-link").href = `https://github.com/${slug}/issues/new?template=add-game.yml`;
  try {
    const res = await fetch("games.json", { cache: "no-store" });
    games = (await res.json()).games || [];
  } catch {
    list.innerHTML = "<li>Couldn't load games.json.</li>";
    return;
  }
  $("count").textContent = `(${games.length})`;
  render();
  const fromHash = games.find((g) => g.id === location.hash.slice(1));
  if (fromHash) play(fromHash);
}

$("filter").addEventListener("input", (e) => render(e.target.value));
$("coin").addEventListener("click", () => {
  if (games.length) play(games[Math.floor(Math.random() * games.length)]);
});
$("fullscreen").addEventListener("click", () => $("screen").requestFullscreen?.());

init();
