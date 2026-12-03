const $ = selector => document.querySelector(selector);
let games = [];
let selected;
let pending;
let lastLaunchButton;
const symbols = { Puzzle: '2048', Arcade: '↑', Racing: '▰', Action: '✦', Strategy: '⌘', Other: '+' };

function link(text, href) {
  const element = document.createElement('a');
  element.textContent = text;
  element.href = href;
  element.target = '_blank';
  element.rel = 'noopener noreferrer';
  return element;
}

function stop() {
  $('#screen iframe')?.remove();
  $('#screen-idle').hidden = false;
  $('#stop').disabled = true;
  $('#fullscreen').disabled = true;
  $('#machine-status').textContent = 'READY PLAYER ONE';
}

function select(game) {
  stop();
  selected = game;
  $('#screen-title').textContent = game.title;
  $('#screen-description').textContent = game.controls;
  $('#screen-symbol').textContent = symbols[game.genre] || '+';
  $('#screen-play').textContent = '▶ Press start';
  $('#screen-play').disabled = false;
  $('#open-original').href = game.playUrl;
  document.querySelectorAll('.game-card').forEach(card => card.classList.toggle('selected', card.dataset.id === game.id));
}

function requestPlay(game, button) {
  pending = game;
  lastLaunchButton = button;
  $('#launch-host').textContent = `External host: ${new URL(game.playUrl).hostname}`;
  $('#launch-dialog').showModal();
  $('#cancel-launch').focus();
}

function play() {
  select(pending);
  const frame = document.createElement('iframe');
  frame.title = `${selected.title} — external game`;
  // No allow-same-origin: even games on this Pages account get an opaque origin.
  frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
  frame.setAttribute('allow', 'fullscreen');
  frame.referrerPolicy = 'no-referrer';
  frame.src = selected.playUrl;
  $('#screen-idle').hidden = true;
  $('#screen').append(frame);
  $('#stop').disabled = false;
  $('#fullscreen').disabled = false;
  $('#machine-status').textContent = `PLAYING: ${selected.title}`;
  $('#screen').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  frame.focus();
}

function render() {
  const query = $('#search').value.trim().toLowerCase();
  const genre = $('#genre').value;
  const filtered = games.filter(game => (!genre || game.genre === genre) &&
    `${game.title} ${game.description} ${game.genre} ${game.repository}`.toLowerCase().includes(query));
  $('#games').replaceChildren();
  $('#results-count').textContent = `${filtered.length} game${filtered.length === 1 ? '' : 's'} in the cabinet`;
  $('#load-message').textContent = filtered.length ? '' : 'No games match. Try another search or genre.';
  for (const [index, game] of filtered.entries()) {
    const card = document.createElement('article');
    card.className = `game-card${selected?.id === game.id ? ' selected' : ''}`;
    card.dataset.id = game.id;
    card.dataset.genre = game.genre;
    const art = document.createElement('div');
    art.className = 'card-art';
    const number = document.createElement('span');
    number.className = 'card-number';
    number.textContent = `0${index + 1} / ${game.genre.toUpperCase()}`;
    const symbol = document.createElement('span');
    symbol.className = 'card-symbol';
    symbol.textContent = game.genre === 'Puzzle' && game.title !== '2048' ? '◇' : symbols[game.genre] || '+';
    symbol.setAttribute('aria-hidden', 'true');
    const badge = document.createElement('span');
    badge.className = 'license-badge';
    badge.textContent = game.license;
    art.append(number, symbol, badge);
    const content = document.createElement('div');
    content.className = 'card-content';
    const heading = document.createElement('h3');
    heading.textContent = game.title;
    const description = document.createElement('p');
    description.textContent = game.description;
    const author = document.createElement('p');
    author.className = 'card-author';
    author.textContent = `by ${new URL(game.repository).pathname.split('/')[1]}`;
    const controls = document.createElement('p');
    controls.className = 'card-controls';
    controls.textContent = game.controls;
    const actions = document.createElement('div');
    actions.className = 'card-actions';
    const button = document.createElement('button');
    button.className = 'button play-button';
    button.textContent = '▶ Play now';
    button.setAttribute('aria-label', `Play ${game.title}`);
    button.addEventListener('click', () => requestPlay(game, button));
    actions.append(button, link('Source ↗', game.repository), link('Original ↗', game.playUrl));
    content.append(heading, description, author, controls, actions);
    card.append(art, content);
    $('#games').append(card);
  }
}

$('#search').addEventListener('input', render);
$('#genre').addEventListener('change', render);
$('#screen-play').addEventListener('click', event => requestPlay(selected, event.currentTarget));
$('#stop').addEventListener('click', () => { stop(); $('#screen-play').focus(); });
$('#cancel-launch').addEventListener('click', () => $('#launch-dialog').close());
$('#launch-dialog').addEventListener('close', () => lastLaunchButton?.focus());
$('#confirm-launch').addEventListener('click', () => { $('#launch-dialog').close(); play(); });
$('#fullscreen').addEventListener('click', async () => {
  try {
    if (!document.fullscreenEnabled) throw new Error('Fullscreen is unavailable in this browser.');
    await $('#screen').requestFullscreen();
  } catch (error) {
    $('#machine-status').textContent = `${error.message} Try Open original.`;
  }
});

try {
  const response = await fetch('./games.json');
  if (!response.ok) throw new Error(`Catalog request failed (${response.status}).`);
  games = await response.json();
  $('#game-count').textContent = games.length.toString().padStart(2, '0');
  render();
  if (games.length) select(games.find(game => game.title === '2048') || games[0]);
  else $('#screen-play').textContent = 'No games yet';
} catch (error) {
  $('#load-message').textContent = `${error.message} Please reload, or browse the catalog on GitHub.`;
  $('#machine-status').textContent = 'CATALOG UNAVAILABLE';
  $('#screen-play').textContent = 'Catalog unavailable';
}
