#!/usr/bin/env node
// Parses a "game-submission" issue form, validates the game, and adds it to public/games.json.
// Env: ISSUE_BODY, ISSUE_AUTHOR, GITHUB_TOKEN (optional), CATALOG (optional), GITHUB_OUTPUT (optional)
// Flags: --skip-network skips GitHub API and play URL checks (for local testing).
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";

const CATALOG = process.env.CATALOG || "public/games.json";
const skipNetwork = process.argv.includes("--skip-network");

export function parseIssueForm(body) {
  const fields = {};
  const sections = `\n${body || ""}`.split(/\r?\n### /).slice(1);
  for (const section of sections) {
    const [heading, ...rest] = section.split(/\r?\n/);
    const value = rest.join("\n").trim();
    fields[heading.trim().toLowerCase()] = value === "_No response_" ? "" : value;
  }
  return {
    repo: fields["repository"] || "",
    title: fields["game title"] || "",
    playUrl: fields["play url"] || "",
    description: fields["description"] || "",
    controls: fields["controls"] || "",
  };
}

export function normalizeRepo(input) {
  const match = input
    .trim()
    .replace(/\.git$/, "")
    .replace(/\/+$/, "")
    .match(/^(?:https?:\/\/github\.com\/)?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/);
  return match ? `${match[1]}/${match[2]}` : null;
}

const clean = (text, max) => text.replace(/\s+/g, " ").trim().slice(0, max);

async function fetchRepo(repo) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "arcade-cabinet-events" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/repos/${repo}`, { headers });
  if (!res.ok) return null;
  return res.json();
}

async function checkPlayUrl(url) {
  try {
    const res = await fetch(url, { redirect: "follow", headers: { "User-Agent": "arcade-cabinet-events" } });
    if (!res.ok) return `the play URL returned HTTP ${res.status}`;
    const xfo = (res.headers.get("x-frame-options") || "").toLowerCase();
    const csp = (res.headers.get("content-security-policy") || "").toLowerCase();
    if (xfo.includes("deny") || xfo.includes("sameorigin")) return "the play URL blocks embedding (X-Frame-Options)";
    const ancestors = csp.match(/frame-ancestors([^;]*)/);
    if (ancestors && !ancestors[1].includes("*") && !ancestors[1].includes("github.io")) {
      return "the play URL blocks embedding (CSP frame-ancestors)";
    }
    return null;
  } catch (err) {
    return `the play URL could not be reached (${err.message})`;
  }
}

export async function processSubmission(body, author, catalog) {
  const form = parseIssueForm(body);
  const errors = [];

  const repo = normalizeRepo(form.repo);
  if (!repo) errors.push("**Repository** must look like `owner/name` or `https://github.com/owner/name`.");
  const title = clean(form.title, 60);
  if (!title) errors.push("**Game title** is required.");
  const description = clean(form.description, 280);
  if (!description) errors.push("**Description** is required.");
  const controls = clean(form.controls, 80);

  let playUrl = null;
  try {
    const url = new URL(form.playUrl.trim());
    if (url.protocol !== "https:") throw new Error();
    playUrl = url.href;
  } catch {
    errors.push("**Play URL** must be a valid `https://` URL.");
  }

  if (errors.length) return { result: "invalid", errors };

  const id = repo.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const duplicate = catalog.games.find(
    (g) => g.repo.toLowerCase() === repo.toLowerCase() || g.playUrl === playUrl,
  );
  if (duplicate) return { result: "duplicate", game: duplicate };

  let license = "";
  let canonicalRepo = repo;
  if (!skipNetwork) {
    const info = await fetchRepo(repo);
    if (!info) {
      errors.push(`Repository \`${repo}\` was not found on GitHub.`);
    } else {
      canonicalRepo = info.full_name;
      if (info.private) errors.push("The repository must be public.");
      license = info.license?.spdx_id || "";
      if (!license || license === "NOASSERTION") {
        errors.push("The repository needs a recognized open-source license (a `LICENSE` file GitHub can detect).");
      }
    }
    const playError = await checkPlayUrl(playUrl);
    if (playError) errors.push(`Playability check failed: ${playError}.`);
  }
  if (errors.length) return { result: "invalid", errors };

  const game = {
    id,
    title,
    repo: canonicalRepo,
    repoUrl: `https://github.com/${canonicalRepo}`,
    playUrl,
    description,
    license,
    controls,
    submittedBy: author || "",
    addedAt: new Date().toISOString().slice(0, 10),
  };
  catalog.games.push(game);
  catalog.games.sort((a, b) => a.title.localeCompare(b.title));
  return { result: "added", game };
}

function setOutput(name, value) {
  if (!process.env.GITHUB_OUTPUT) return console.log(`${name}=${value}`);
  appendFileSync(process.env.GITHUB_OUTPUT, `${name}<<__EOF__\n${value}\n__EOF__\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const catalog = JSON.parse(readFileSync(CATALOG, "utf8"));
  const outcome = await processSubmission(process.env.ISSUE_BODY, process.env.ISSUE_AUTHOR, catalog);
  setOutput("result", outcome.result);
  if (outcome.result === "added") {
    writeFileSync(CATALOG, `${JSON.stringify(catalog, null, 2)}\n`);
    setOutput("id", outcome.game.id);
    setOutput("title", outcome.game.title);
    setOutput("message", `✅ **${outcome.game.title}** (\`${outcome.game.repo}\`) passed validation and is being added to the cabinet.`);
  } else if (outcome.result === "duplicate") {
    setOutput("message", `ℹ️ \`${outcome.game.repo}\` is already in the cabinet as **${outcome.game.title}**.`);
  } else {
    setOutput("message", `❌ This submission couldn't be added:\n\n${outcome.errors.map((e) => `- ${e}`).join("\n")}\n\nEdit the issue to fix these and the check will run again.`);
  }
}
