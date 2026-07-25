/* ==========================================================================
   MLB Teammate Chain — app logic
   Loads data/manifest.json -> fetches each team-file -> builds a player
   dictionary identical in spirit to jsonconverter.py's players_dictionary,
   then a flattened teammates index for fast BFS lookups.
   ========================================================================== */

const MAX_BFS_DEPTH = 8;

const state = {
  dict: {},          // player -> [[teamLabel, playersArray], ...]   (mirrors jsonconverter.py)
  teammates: new Map(), // player -> Map(teammate -> Set(teamLabel))  (flattened for BFS)
  names: [],          // sorted list of all player keys
  lowerIndex: new Map(), // lowercase name -> canonical key
  totalSeasons: 0,
  franchiseCoverage: []
};

/* ---------------------------- Data loading -------------------------------- */

async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

async function loadAll() {
  const manifest = await fetchJSON('data/manifest.json');
  let aliasMap = {};
  try { aliasMap = await fetchJSON('data/aliases.json'); } catch (e) { /* optional file */ }

  const allTeams = [];
  for (const file of manifest) {
    try {
      const teamSeasons = await fetchJSON(`data/${file}`);
      allTeams.push(...teamSeasons);
      state.franchiseCoverage.push({ file, code: file.replace('.json', ''), seasons: teamSeasons.length });
    } catch (e) {
      console.warn(`Could not load ${file}`, e);
      state.franchiseCoverage.push({ file, code: file.replace('.json', ''), seasons: 0, failed: true });
    }
  }

  buildDictionary(allTeams, aliasMap);
  buildTeammatesIndex();

  state.names = Object.keys(state.dict).sort((a, b) => a.localeCompare(b));
  for (const n of state.names) state.lowerIndex.set(n.toLowerCase(), n);
  state.totalSeasons = allTeams.length;
}

function canonicalize(name, aliasMap) {
  return aliasMap[name] || name;
}

function buildDictionary(teams, aliasMap) {
  const dict = {};
  for (const t of teams) {
    const canonPlayers = t.players.map(p => canonicalize(p, aliasMap));
    for (const p of canonPlayers) {
      if (!dict[p]) dict[p] = [];
      dict[p].push([t.team, canonPlayers]);
    }
  }
  state.dict = dict;
}

function buildTeammatesIndex() {
  const idx = new Map();
  for (const player of Object.keys(state.dict)) {
    let edges = idx.get(player);
    if (!edges) { edges = new Map(); idx.set(player, edges); }
    for (const [teamLabel, roster] of state.dict[player]) {
      for (const other of roster) {
        if (other === player) continue;
        let set = edges.get(other);
        if (!set) { set = new Set(); edges.set(other, set); }
        set.add(teamLabel);
      }
    }
  }
  state.teammates = idx;
}

/* ---------------------------- Core graph ops ------------------------------- */

function checkTeammates(a, b) {
  const edges = state.teammates.get(a);
  if (!edges) return null;
  const set = edges.get(b);
  return set ? [...set] : null;
}

function bfsFullPath(origin, dest, maxDepth = MAX_BFS_DEPTH) {
  if (origin === dest) return [];
  const visited = new Set([origin]);
  const queue = [{ player: origin, path: [] }];
  let head = 0;
  while (head < queue.length) {
    const node = queue[head++];
    if (node.path.length >= maxDepth) continue;
    const edges = state.teammates.get(node.player);
    if (!edges) continue;
    for (const [tm, teamsSet] of edges) {
      if (visited.has(tm)) continue;
      visited.add(tm);
      const newPath = [...node.path, { from: node.player, to: tm, teams: [...teamsSet] }];
      if (tm === dest) return newPath;
      queue.push({ player: tm, path: newPath });
    }
  }
  return null;
}

function resolveName(typed) {
  if (state.dict[typed]) return typed;
  const lower = typed.trim().toLowerCase();
  return state.lowerIndex.get(lower) || null;
}

function suggestClosest(typed, limit = 5) {
  const lower = typed.trim().toLowerCase();
  if (!lower) return [];
  return state.names.filter(n => n.toLowerCase().includes(lower)).slice(0, limit);
}

function randomPlayer(exclude) {
  let p;
  do { p = state.names[Math.floor(Math.random() * state.names.length)]; } while (p === exclude);
  return p;
}

/* Try to find a random pair that actually has a path within depth, so the
   "Random matchup" button doesn't usually dead-end. Falls back gracefully. */
function randomConnectedPair(attempts = 30) {
  let best = null;
  for (let i = 0; i < attempts; i++) {
    const origin = randomPlayer();
    const dest = randomPlayer(origin);
    const path = bfsFullPath(origin, dest, MAX_BFS_DEPTH);
    if (path) return { origin, dest, path };
    if (!best) best = { origin, dest, path: null };
  }
  return best;
}

/* ---------------------------- Autocomplete --------------------------------- */

function attachAutocomplete(inputEl, listEl, { onSelect } = {}) {
  let activeIndex = -1;
  let currentMatches = [];

  function render(matches) {
    currentMatches = matches;
    activeIndex = -1;
    listEl.innerHTML = '';
    if (matches.length === 0) { listEl.hidden = true; return; }
    for (const name of matches) {
      const li = document.createElement('li');
      li.textContent = name;
      li.addEventListener('mousedown', (e) => {
        e.preventDefault();
        select(name);
      });
      listEl.appendChild(li);
    }
    listEl.hidden = false;
  }

  function select(name) {
    inputEl.value = name;
    listEl.hidden = true;
    if (onSelect) onSelect(name);
  }

  function updateActive() {
    [...listEl.children].forEach((li, i) => li.classList.toggle('active-option', i === activeIndex));
  }

  inputEl.addEventListener('input', () => {
    const q = inputEl.value.trim().toLowerCase();
    if (!q) { listEl.hidden = true; return; }
    const starts = [];
    const contains = [];
    for (const n of state.names) {
      const ln = n.toLowerCase();
      if (ln.startsWith(q)) starts.push(n);
      else if (ln.includes(q)) contains.push(n);
      if (starts.length + contains.length > 40) break;
    }
    render([...starts, ...contains].slice(0, 8));
  });

  inputEl.addEventListener('keydown', (e) => {
    if (listEl.hidden) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex = Math.min(activeIndex + 1, currentMatches.length - 1);
      updateActive();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      updateActive();
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0) {
        e.preventDefault();
        select(currentMatches[activeIndex]);
      } else if (currentMatches.length === 1) {
        e.preventDefault();
        select(currentMatches[0]);
      }
    } else if (e.key === 'Escape') {
      listEl.hidden = true;
    }
  });

  inputEl.addEventListener('blur', () => {
    setTimeout(() => { listEl.hidden = true; }, 100);
  });

  // Close immediately on any interaction outside this input/list, so the
  // dropdown can never sit on top of and swallow a click on another control
  // (e.g. a submit button positioned just below the field).
  document.addEventListener('mousedown', (e) => {
    if (!inputEl.contains(e.target) && !listEl.contains(e.target)) {
      listEl.hidden = true;
    }
  });
}

/* ---------------------------- Rendering helpers ---------------------------- */

function teamBadges(teams) {
  return teams.map(t => `<span class="team-badge">${escapeHTML(t)}</span>`).join('');
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function renderChain(origin, dest, path) {
  let html = `<div class="chain-summary">${path.length} degree${path.length === 1 ? '' : 's'} of separation</div>`;
  html += '<ul class="stitched-chain">';
  html += `<li class="chain-node origin">${escapeHTML(origin)}</li>`;
  path.forEach((step, i) => {
    const isLast = i === path.length - 1;
    html += `<li class="chain-link">${teamBadges(step.teams)}</li>`;
    html += `<li class="chain-node ${isLast ? 'dest' : ''}">${escapeHTML(step.to)}</li>`;
  });
  html += '</ul>';
  return html;
}

/* ---------------------------- Path Finder tab ------------------------------ */

function initFinder() {
  const form = document.getElementById('finderForm');
  const originInput = document.getElementById('finderOrigin');
  const destInput = document.getElementById('finderDest');
  const resultArea = document.getElementById('finderResult');

  attachAutocomplete(originInput, document.getElementById('finderOriginList'));
  attachAutocomplete(destInput, document.getElementById('finderDestList'));

  document.getElementById('swapBtn').addEventListener('click', () => {
    const tmp = originInput.value;
    originInput.value = destInput.value;
    destInput.value = tmp;
  });

  document.getElementById('randomFinderBtn').addEventListener('click', () => {
    const { origin, dest } = randomConnectedPair();
    originInput.value = origin;
    destInput.value = dest;
    runFind(origin, dest);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    runFind(originInput.value, destInput.value);
  });

  function runFind(rawOrigin, rawDest) {
    const origin = resolveName(rawOrigin);
    const dest = resolveName(rawDest);

    if (!origin) return showUnknown(rawOrigin);
    if (!dest) return showUnknown(rawDest);

    if (origin === dest) {
      resultArea.innerHTML = `<div class="chain-msg">That's the same player &mdash; pick two different names.</div>`;
      return;
    }

    const path = bfsFullPath(origin, dest);
    if (!path) {
      resultArea.innerHTML = `<div class="chain-msg error">No connection found between ${escapeHTML(origin)} and ${escapeHTML(dest)} within ${MAX_BFS_DEPTH} hops, using the rosters currently loaded. They may connect once more teams are added to <code>data/</code>.</div>`;
      return;
    }
    resultArea.innerHTML = renderChain(origin, dest, path);
  }

  function showUnknown(raw) {
    const suggestions = suggestClosest(raw);
    let msg = `<div class="chain-msg error">"${escapeHTML(raw)}" isn't in the loaded rosters.`;
    if (suggestions.length) {
      msg += ` Did you mean: ${suggestions.map(escapeHTML).join(', ')}?`;
    }
    msg += '</div>';
    resultArea.innerHTML = msg;
  }
}

/* ---------------------------- Chain Game tab -------------------------------- */

const gameState = {
  origin: null,
  dest: null,
  current: null,
  chain: [],
  guesses: 0,
  won: false
};

function initGame() {
  const setupForm = document.getElementById('gameSetupForm');
  const originInput = document.getElementById('gameOrigin');
  const destInput = document.getElementById('gameDest');
  const setupPanel = document.getElementById('gameSetup');
  const board = document.getElementById('gameBoard');
  const guessForm = document.getElementById('guessForm');
  const guessInput = document.getElementById('guessInput');
  const callEl = document.getElementById('gameCall');

  attachAutocomplete(originInput, document.getElementById('gameOriginList'));
  attachAutocomplete(destInput, document.getElementById('gameDestList'));
  attachAutocomplete(guessInput, document.getElementById('guessList'));

  document.getElementById('randomGameBtn').addEventListener('click', () => {
    const { origin, dest } = randomConnectedPair();
    startGame(origin, dest);
  });

  setupForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const origin = resolveName(originInput.value);
    const dest = resolveName(destInput.value);
    if (!origin || !dest) {
      alert('Pick two valid players from the loaded rosters (use the suggestions as you type).');
      return;
    }
    if (origin === dest) {
      alert("Starting player and target can't be the same person.");
      return;
    }
    startGame(origin, dest);
  });

  function startGame(origin, dest) {
    gameState.origin = origin;
    gameState.dest = dest;
    gameState.current = origin;
    gameState.chain = [origin];
    gameState.guesses = 0;
    gameState.won = false;

    setupPanel.hidden = true;
    board.hidden = false;
    document.getElementById('targetName').textContent = dest;
    callEl.textContent = '';
    callEl.className = 'call';
    guessInput.value = '';
    guessInput.disabled = false;
    renderChainTrack();
    updateCurrentLabel();
    guessInput.focus();
  }

  function updateCurrentLabel() {
    document.getElementById('currentPlayerLabel').textContent = gameState.current;
  }

  function renderChainTrack() {
    const track = document.getElementById('chainTrack');
    track.innerHTML = '';
    gameState.chain.forEach((name, i) => {
      if (i > 0) {
        const arrow = document.createElement('li');
        arrow.className = 'arrow';
        arrow.textContent = '→';
        track.appendChild(arrow);
      }
      const li = document.createElement('li');
      li.textContent = name;
      track.appendChild(li);
    });
    const pending = document.createElement('li');
    pending.className = 'pending';
    pending.textContent = gameState.won ? '' : `? → ${gameState.dest}`;
    if (!gameState.won) {
      const arrow = document.createElement('li');
      arrow.className = 'arrow';
      arrow.textContent = '→';
      track.appendChild(arrow);
    }
    if (!gameState.won) track.appendChild(pending);
  }

  guessForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (gameState.won) return;
    const raw = guessInput.value;
    const guess = resolveName(raw);

    if (!guess) {
      callEl.textContent = `"${raw}" isn't a player in the loaded rosters.`;
      callEl.className = 'call out';
      return;
    }
    if (gameState.chain.includes(guess)) {
      callEl.textContent = `Already used ${guess} earlier in the chain — try someone new.`;
      callEl.className = 'call out';
      return;
    }

    gameState.guesses++;
    document.getElementById('guessCount').textContent = gameState.guesses;

    const teams = checkTeammates(gameState.current, guess);
    if (!teams) {
      callEl.textContent = `OUT — ${guess} was never a teammate of ${gameState.current}.`;
      callEl.className = 'call out';
      guessInput.value = '';
      return;
    }

    gameState.chain.push(guess);
    gameState.current = guess;
    callEl.textContent = `SAFE — teammates on ${teams.join(' & ')}.`;
    callEl.className = 'call safe';
    guessInput.value = '';
    updateCurrentLabel();

    if (guess === gameState.dest) {
      gameState.won = true;
      callEl.textContent = `SAFE AT HOME! Connected ${gameState.origin} to ${gameState.dest} in ${gameState.chain.length - 1} hop${gameState.chain.length - 1 === 1 ? '' : 's'} (${gameState.guesses} guess${gameState.guesses === 1 ? '' : 'es'} total).`;
      guessInput.disabled = true;
    }
    renderChainTrack();
  });

  document.getElementById('giveUpBtn').addEventListener('click', () => {
    const path = bfsFullPath(gameState.current, gameState.dest);
    if (!path) {
      callEl.textContent = `No known connection from here to ${gameState.dest} within ${MAX_BFS_DEPTH} hops.`;
      callEl.className = 'call out';
      return;
    }
    for (const step of path) gameState.chain.push(step.to);
    gameState.won = true;
    guessInput.disabled = true;
    callEl.textContent = `Answer revealed: ${path.map(s => s.to).join(' → ')}.`;
    callEl.className = 'call out';
    renderChainTrack();
  });

  document.getElementById('newGameBtn').addEventListener('click', () => {
    board.hidden = true;
    setupPanel.hidden = false;
    originInput.value = '';
    destInput.value = '';
  });
}

/* ---------------------------- Tabs ------------------------------------------ */

function initTabs() {
  const buttons = document.querySelectorAll('.tab-btn');
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      buttons.forEach(b => { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      document.getElementById('panel-finder').hidden = btn.dataset.tab !== 'finder';
      document.getElementById('panel-game').hidden = btn.dataset.tab !== 'game';
    });
  });
}

/* ---------------------------- Boot ------------------------------------------- */

async function boot() {
  try {
    await loadAll();
  } catch (err) {
    console.error(err);
    document.getElementById('loadingText').innerHTML =
      `Couldn't load roster data (${escapeHTML(err.message)}).<br><br>` +
      `If you opened <code>index.html</code> directly as a file, your browser is blocking local ` +
      `data loads. From this folder run:<br><code>python3 -m http.server 8000</code><br>` +
      `then open <code>http://localhost:8000</code> instead.`;
    document.querySelector('.loading-ball').style.animationPlayState = 'paused';
    return;
  }

  document.getElementById('statPlayers').textContent = state.names.length.toLocaleString();
  document.getElementById('statSeasons').textContent = state.totalSeasons.toLocaleString();
  const franchisesWithData = state.franchiseCoverage.filter(f => f.seasons > 0).length;
  document.getElementById('statTeams').textContent = franchisesWithData;

  const codes = state.franchiseCoverage.filter(f => f.seasons > 0).map(f => f.code).sort().join(', ');
  const empty = state.franchiseCoverage.filter(f => f.seasons === 0).map(f => f.code);
  let coverage = `${franchisesWithData} franchises loaded (${codes}) — ${state.totalSeasons.toLocaleString()} team-seasons, ${state.names.length.toLocaleString()} players.`;
  if (empty.length) coverage += ` No seasons loaded yet for: ${empty.join(', ')}.`;
  document.getElementById('coverageNote').textContent = coverage;

  document.getElementById('loadingPanel').hidden = true;
  document.getElementById('tabs').hidden = false;
  document.getElementById('panel-finder').hidden = false;
  document.getElementById('app').setAttribute('aria-busy', 'false');

  initTabs();
  initFinder();
  initGame();
}

boot();
