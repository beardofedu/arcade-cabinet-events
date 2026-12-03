export const GENRES = ['Arcade', 'Puzzle', 'Racing', 'Action', 'Strategy', 'Other'];
export class SubmissionError extends Error {}
export const LICENSES = new Set([
  'AGPL-3.0', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'BSL-1.0',
  'CC0-1.0', 'EPL-2.0', 'GPL-2.0', 'GPL-3.0', 'LGPL-2.1', 'MIT', 'MPL-2.0', 'Unlicense',
]);
const FIELDS = {
  'Game title': 'title',
  'Short description': 'description',
  'GitHub repository': 'repository',
  'Playable URL': 'playUrl',
  'SPDX license': 'license',
  'Genre': 'genre',
  'Controls': 'controls',
};

function text(value, name, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max ||
      /[\u0000-\u001f\u007f<>]/u.test(value)) {
    throw new SubmissionError(`${name} must be plain text, 1–${max} characters, on one line (no HTML).`);
  }
  return value.trim();
}

export function parseIssue(body) {
  if (typeof body !== 'string' || body.length > 12000) throw new SubmissionError('Submission body is missing or too long.');
  const sections = body.trim().split(/^### /m);
  if (sections.shift().trim()) throw new SubmissionError('Use the Submit a game issue form without extra sections.');
  const result = {};
  for (const section of sections) {
    const newline = section.indexOf('\n');
    const label = section.slice(0, newline).trim();
    const field = FIELDS[label];
    if (newline < 0 || !field || Object.hasOwn(result, field)) throw new SubmissionError('Unexpected or duplicate form section.');
    result[field] = section.slice(newline + 1).trim();
  }
  if (Object.keys(result).length !== Object.keys(FIELDS).length) throw new SubmissionError('Complete every field in the Submit a game form.');
  return normalizeGame(result);
}

export function normalizeGame(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new SubmissionError('Game must be an object.');
  const allowed = ['id', ...Object.values(FIELDS)];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new SubmissionError('Unsupported game field.');
  const title = text(input.title, 'Title', 70);
  const description = text(input.description, 'Description', 240);
  const controls = text(input.controls, 'Controls', 240);
  const repository = text(input.repository, 'Repository', 200);
  const match = /^https:\/\/github\.com\/([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38}))\/([a-zA-Z0-9_.-]{1,100})\/?$/.exec(repository);
  if (!match || ['.', '..'].includes(match[2]) || match[2].endsWith('.git')) {
    throw new SubmissionError('Repository must be https://github.com/OWNER/REPOSITORY (no query, fragment, or .git suffix).');
  }
  const playUrl = text(input.playUrl, 'Playable URL', 500);
  let url;
  try { url = new URL(playUrl); } catch { throw new SubmissionError('Playable URL must be a valid HTTPS URL.'); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion)$/.test(host) ||
      /^\d+(?:\.\d+){3}$/.test(host) || /[\\\s]/u.test(playUrl)) {
    throw new SubmissionError('Playable URL must use HTTPS and a public DNS hostname, without credentials or a custom port.');
  }
  if (!GENRES.includes(input.genre)) throw new SubmissionError('Choose a supported genre.');
  if (!LICENSES.has(input.license)) throw new SubmissionError('License is not in the supported GitHub open-source SPDX list.');
  const id = `${match[1]}-${match[2]}`.toLowerCase();
  if (input.id !== undefined && input.id !== id) throw new SubmissionError('Game ID does not match its repository.');
  return {
    id, title, description,
    repository: `https://github.com/${match[1]}/${match[2]}`,
    playUrl: url.href,
    license: input.license, genre: input.genre, controls,
  };
}

export function validateCatalog(catalog) {
  if (!Array.isArray(catalog) || catalog.length > 2000) throw new Error('Catalog must be an array of at most 2000 games.');
  const result = [];
  for (const entry of catalog) {
    const game = normalizeGame(entry);
    if (result.some(other => isDuplicate(other, game))) throw new Error('Duplicate catalog entry.');
    result.push(game);
  }
  return result;
}

function isDuplicate(a, b) {
  return a.repository.toLowerCase() === b.repository.toLowerCase() ||
    a.playUrl.replace(/\/$/, '') === b.playUrl.replace(/\/$/, '') || a.id === b.id;
}

export function addGame(catalog, game) {
  const entries = validateCatalog(catalog);
  if (entries.some(other => isDuplicate(other, game))) throw new SubmissionError('This repository or playable URL is already in the arcade.');
  return [...entries, game].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export async function verifyRepository(game, request) {
  const path = game.repository.slice('https://github.com/'.length);
  const repo = await request(`/repos/${path}`);
  if (repo.private !== false || repo.fork === true || repo.disabled === true) {
    throw new SubmissionError('Submit a public, enabled, original repository (not a fork).');
  }
  if (repo.full_name?.toLowerCase() !== path.toLowerCase()) throw new SubmissionError('Use the canonical GitHub repository URL.');
  if (!LICENSES.has(repo.license?.spdx_id) || repo.license.spdx_id !== game.license) {
    throw new SubmissionError('SPDX license must exactly match a recognized open-source license detected by the GitHub repository API.');
  }
  // This is metadata verification, not a fetch or execution of the submitted game.
  return game;
}
