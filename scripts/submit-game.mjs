import { readFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseIssue, verifyRepository, addGame, SubmissionError } from './catalog.mjs';

export async function persistGame(game, request, repository, branch, issueNumber) {
  const file = `/repos/${repository}/contents/games.json`;
  // The Contents API SHA is a compare-and-swap lock. Conflicts always re-read
  // the latest catalog; concurrent submissions cannot overwrite each other.
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await request(`${file}?ref=${encodeURIComponent(branch)}`);
    const catalog = JSON.parse(Buffer.from(current.content, 'base64').toString('utf8'));
    const updated = addGame(catalog, game);
    try {
      return await request(file, {
        method: 'PUT',
        body: {
          message: `Add community game from issue #${issueNumber}`,
          branch, sha: current.sha,
          content: Buffer.from(`${JSON.stringify(updated, null, 2)}\n`).toString('base64'),
        },
      });
    } catch (error) {
      if (error.status !== 409 || attempt === 7) throw error;
    }
  }
}

export function githubRequest(token) {
  return async (path, { method = 'GET', body } = {}) => {
    const response = await fetch(`https://api.github.com${path}`, {
      method, redirect: 'error',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    const data = await response.json();
    if (!response.ok) {
      const error = new Error(`GitHub API ${response.status}: ${data.message}`);
      error.status = response.status;
      throw error;
    }
    return data;
  };
}

export async function processSubmission(event, request) {
  const repository = event.repository.full_name;
  const number = event.issue.number;
  const issuePath = `/repos/${repository}/issues/${number}`;
  let result;
  try {
    const game = parseIssue(event.issue.body);
    try {
      await verifyRepository(game, request);
    } catch (error) {
      if (error.status !== 404) throw error;
      throw new SubmissionError('The repository could not be found as a public GitHub repository.');
    }
    result = await persistGame(game, request, repository, event.repository.default_branch, number);
  } catch (error) {
    // API failures are operational errors, not invalid user submissions.
    if (!(error instanceof SubmissionError)) throw error;
    await request(`${issuePath}/comments`, {
      method: 'POST',
      body: { body: `Game not added: ${error.message}\n\nEdit this issue using all fields from the **Submit a game** form to retry. No submitted code was run.` },
    });
    return { accepted: false };
  }
  const commitUrl = result.commit.html_url;
  await request(`${issuePath}/comments`, {
    method: 'POST',
    body: { body: `Game accepted! [Catalog commit](${commitUrl}). The arcade will publish through this workflow's Pages deployment. Check the Actions tab for deployment status.\n\nOnly catalog metadata was added; no submitted code was downloaded or executed.` },
  });
  await request(issuePath, { method: 'PATCH', body: { state: 'closed', state_reason: 'completed' } });
  return { accepted: true, commitUrl };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const result = await processSubmission(event, githubRequest(process.env.GITHUB_TOKEN));
    await appendFile(process.env.GITHUB_OUTPUT, `accepted=${result.accepted}\n`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
