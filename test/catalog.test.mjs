import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIssue, normalizeGame, verifyRepository, addGame, validateCatalog } from '../scripts/catalog.mjs';
import { persistGame, processSubmission } from '../scripts/submit-game.mjs';

const sample = {
  title: 'Test Game', description: 'A browser puzzle.', repository: 'https://github.com/example/game',
  playUrl: 'https://example.github.io/game/', license: 'MIT', genre: 'Puzzle', controls: 'Arrow keys.',
};
const labels = ['Game title', 'Short description', 'GitHub repository', 'Playable URL', 'SPDX license', 'Genre', 'Controls'];
const fields = ['title', 'description', 'repository', 'playUrl', 'license', 'genre', 'controls'];
const body = game => fields.map((field, i) => `### ${labels[i]}\n\n${game[field]}`).join('\n\n');
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64');
const publicRepo = { private: false, fork: false, full_name: 'example/game', license: { spdx_id: 'MIT' } };
const event = {
  repository: { full_name: 'owner/arcade', default_branch: 'main' },
  issue: { number: 12, body: body(sample) },
};

test('parses the exact GitHub issue form and canonicalizes repository and id', () => {
  const game = parseIssue(`${body({ ...sample, repository: `${sample.repository}/` })}\n`);
  assert.equal(game.id, 'example-game');
  assert.equal(game.repository, sample.repository);
  assert.equal(game.playUrl, sample.playUrl);
});

test('rejects missing, duplicate, unexpected, oversized, and multiline sections', () => {
  for (const value of [
    '', null, 'x'.repeat(12001), body(sample).replace('### Controls', '### Unknown'),
    `${body(sample)}\n\n### Controls\n\nSpace`, body(sample).replace('Arrow keys.', 'One\nTwo'),
    body({ ...sample, title: 'a'.repeat(71) }), body({ ...sample, title: '_No response_' }).replace('### Genre', '### Controls'),
  ]) assert.throws(() => parseIssue(value));
});

test('rejects HTML, control characters, unsupported fields, genres and licenses', () => {
  for (const update of [
    { title: '<script>alert(1)</script>' }, { description: 'bad\u0000text' },
    { controls: 'line\nbreak' }, { license: 'NOASSERTION' }, { license: 'Proprietary' },
    { genre: 'Download' }, { id: 'mismatch' }, { script: 'npm install evil' },
  ]) assert.throws(() => normalizeGame({ ...sample, ...update }));
});

test('rejects unsafe and malformed URLs without ever requesting playable URLs', () => {
  for (const playUrl of [
    'javascript:alert(1)', 'http://games.org/', 'https://user:pass@games.org/',
    'https://localhost/', 'https://foo.local/', 'https://127.0.0.1/', 'https://[::1]/',
    'https://2130706433/', 'https://0x7f000001/', 'https://game.org:1234/',
    'https://a.internal/', 'https://a.test/', 'https://games.org\\@evil.org/', 'https://games.org/a b',
  ]) assert.throws(() => normalizeGame({ ...sample, playUrl }), playUrl);
  for (const repository of [
    'https://github.com.evil.org/a/b', 'https://github.com/a/b?x=1',
    'https://github.com/a/b#x', 'https://github.com/a/b.git',
    'https://github.com/a/../', '$(touch /tmp/evil)', 'https://github.com/a/b/extra',
  ]) assert.throws(() => normalizeGame({ ...sample, repository }), repository);
});

test('shell-looking text remains inert plain data', () => {
  const game = parseIssue(body({ ...sample, title: '$(touch /tmp/not-executed); `whoami`' }));
  assert.equal(game.title, '$(touch /tmp/not-executed); `whoami`');
  assert.equal(JSON.parse(JSON.stringify(addGame([], game)))[0].title, game.title);
});

test('verifies original public GitHub repository and exact recognized license', async () => {
  const calls = [];
  assert.equal(await verifyRepository(normalizeGame(sample), async path => {
    calls.push(path);
    return publicRepo;
  }).then(game => game.license), 'MIT');
  assert.deepEqual(calls, ['/repos/example/game']);
  for (const change of [
    { private: true }, { fork: true }, { disabled: true }, { full_name: 'other/game' },
    { license: null }, { license: { spdx_id: 'NOASSERTION' } }, { license: { spdx_id: 'GPL-3.0' } },
  ]) await assert.rejects(verifyRepository(normalizeGame(sample), async () => ({ ...publicRepo, ...change })));
});

test('prevents duplicate repositories, URLs, IDs and sorts additions deterministically', () => {
  const game = normalizeGame(sample);
  const existing = [game];
  assert.throws(() => addGame(existing, normalizeGame({ ...sample, repository: 'https://github.com/EXAMPLE/game' })));
  assert.throws(() => addGame(existing, normalizeGame({ ...sample, repository: 'https://github.com/other/game', playUrl: sample.playUrl.slice(0, -1) })));
  assert.throws(() => validateCatalog([game, game]));
  const next = normalizeGame({ ...sample, repository: 'https://github.com/aaa/game', playUrl: 'https://aaa.github.io/game/' });
  assert.deepEqual(addGame(existing, next).map(entry => entry.id), ['aaa-game', 'example-game']);
  assert.equal(existing.length, 1);
});

test('compare-and-swap conflict re-reads latest catalog, preserving concurrent additions', async () => {
  const other = normalizeGame({ ...sample, repository: 'https://github.com/other/game', playUrl: 'https://other.github.io/game/' });
  let reads = 0;
  const writes = [];
  const result = await persistGame(normalizeGame(sample), async (path, options) => {
    if (!options) return { sha: `sha-${++reads}`, content: encode(reads === 1 ? [] : [other]) };
    writes.push(options.body);
    if (writes.length === 1) throw Object.assign(new Error('Conflict'), { status: 409 });
    return { commit: { html_url: 'https://github.com/owner/arcade/commit/abc' } };
  }, 'owner/arcade', 'main', 12);
  assert.equal(reads, 2);
  assert.equal(writes[1].sha, 'sha-2');
  assert.equal(writes[1].branch, 'main');
  assert.deepEqual(JSON.parse(Buffer.from(writes[1].content, 'base64')).map(game => game.id), ['example-game', 'other-game']);
  assert.ok(result.commit.html_url.endsWith('/abc'));
});

test('stops at bounded contention and never masks non-conflict persistence errors', async () => {
  for (const status of [403, 409]) {
    let writes = 0;
    await assert.rejects(persistGame(normalizeGame(sample), async (path, options) => {
      if (!options) return { sha: 'sha', content: encode([]) };
      writes++;
      throw Object.assign(new Error('API error'), { status });
    }, 'owner/arcade', 'main', 12));
    assert.equal(writes, status === 409 ? 8 : 1);
  }
});

test('accepted issue persists a catalog commit then comments and closes with link', async () => {
  const calls = [];
  const result = await processSubmission(event, async (path, options) => {
    calls.push({ path, ...options });
    if (path === '/repos/example/game') return publicRepo;
    if (path.includes('/contents/') && !options) return { sha: 'old', content: encode([]) };
    if (options?.method === 'PUT') return { commit: { html_url: 'https://github.com/owner/arcade/commit/abc' } };
    return {};
  });
  assert.equal(result.accepted, true);
  assert.match(calls.at(-2).body.body, /Catalog commit.*https:\/\/github.com/);
  assert.equal(calls.at(-1).body.state, 'closed');
  assert.equal(calls.filter(call => call.method === 'PUT').length, 1);
});

test('invalid submissions and duplicates get actionable feedback without writes or closure', async () => {
  for (const duplicate of [false, true]) {
    const calls = [];
    const result = await processSubmission({ ...event, issue: { ...event.issue, body: duplicate ? body(sample) : 'bad' } }, async (path, options) => {
      calls.push({ path, ...options });
      if (path === '/repos/example/game') return publicRepo;
      if (path.includes('/contents/')) return { sha: 'sha', content: encode([normalizeGame(sample)]) };
      return {};
    });
    assert.equal(result.accepted, false);
    assert.equal(calls.filter(call => call.method === 'PUT' || call.method === 'PATCH').length, 0);
    assert.match(calls.at(-1).body.body, /Game not added:.*\n\nEdit this issue/);
  }
});

test('infrastructure errors fail the run rather than pretend the submission was rejected', async () => {
  await assert.rejects(processSubmission(event, async () => {
    throw Object.assign(new Error('Rate limited'), { status: 403 });
  }), /Rate limited/);
  await assert.rejects(processSubmission(event, async path => {
    if (path === '/repos/example/game') return publicRepo;
    return { sha: 'broken', content: Buffer.from('{corrupted').toString('base64') };
  }), SyntaxError);
});
