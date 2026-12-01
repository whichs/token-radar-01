// Token Radar's dark dashboard. It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, a filterable table, a per-protocol detail panel with the model's
// own inputs and the protocol's farm plan. No network: every byte it shows is in data.js.
//
// The page recomputes every row from the snapshot figures with the same arithmetic main.ts used,
// and checks the number board.json carries, so the page's code and the board's data are visibly the
// same model. The farm plan is the same derivation main.ts writes to board.json: category, chains,
// TVL and age decide the action, the capital, the hold and every cost and time. No name is
// special-cased.

// PURE-BEGIN
// The model and the farm plan, as pure functions of a row and the model constants. main.ts runs
// the same arithmetic in TypeScript; this page runs it in the browser and checks the two agree.
function impliedOf(row, model) {
  var growth = row.change_7d === null || row.change_7d === undefined || !isFinite(row.change_7d) ? 0 : row.change_7d;
  var t = (growth < 0 ? -1 : growth > 0 ? 1 : 0) * Math.log1p(Math.abs(growth) / model.growth_divisor);
  var growthMult = Math.min(model.growth_cap, Math.max(model.growth_floor, 1 + model.growth_weight * t));
  var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
  var clampedAge = Math.min(Math.max(age, 0), model.maturity_cap_days);
  var maturity = model.maturity_floor + model.maturity_range * (Math.log1p(clampedAge / model.maturity_scale_days) / Math.log1p(model.maturity_cap_days / model.maturity_scale_days));
  var breadth = 1 + model.breadth_step * Math.min(Math.max((row.chains || []).length - 1, 0), model.breadth_cap_chains);
  return Math.max(1, Math.round(row.tvl_usd * model.base_multiple * growthMult * maturity * breadth));
}
function growthMultOf(row, model) {
  var growth = row.change_7d === null || row.change_7d === undefined || !isFinite(row.change_7d) ? 0 : row.change_7d;
  var t = (growth < 0 ? -1 : growth > 0 ? 1 : 0) * Math.log1p(Math.abs(growth) / model.growth_divisor);
  return Math.min(model.growth_cap, Math.max(model.growth_floor, 1 + model.growth_weight * t));
}
function maturityMultOf(row, model) {
  var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
  var clampedAge = Math.min(Math.max(age, 0), model.maturity_cap_days);
  return model.maturity_floor + model.maturity_range * (Math.log1p(clampedAge / model.maturity_scale_days) / Math.log1p(model.maturity_cap_days / model.maturity_scale_days));
}
function breadthMultOf(row, model) {
  return 1 + model.breadth_step * Math.min(Math.max((row.chains || []).length - 1, 0), model.breadth_cap_chains);
}
function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
function capitalFor(p) {
  if (p.tvl_usd >= 5e9) return 250;
  if (p.tvl_usd >= 1e9) return 150;
  if (p.tvl_usd >= 1e8) return 100;
  return 50;
}
function holdDaysFor(age) {
  if (age === null || age === undefined) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}
function groupOf(p) {
  var c = (p.category || '').toLowerCase();
  if (c.indexOf('bridge') >= 0) return 'bridge';
  if (c.indexOf('restak') >= 0 || c.indexOf('staking') >= 0) return 'stake';
  if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'lend';
  if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('liquidity manager') >= 0 || c.indexOf('farm') >= 0) return 'dex';
  if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0 || c.indexOf('basis trading') >= 0) return 'perp';
  if (c.indexOf('prediction') >= 0) return 'predict';
  if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'curator';
  if (c.indexOf('stable') >= 0) return 'stable';
  if (c.indexOf('rwa') >= 0) return 'rwa';
  if (c.indexOf('insurance') >= 0) return 'insure';
  if (c.indexOf('launchpad') >= 0) return 'launch';
  if (c.indexOf('index') >= 0) return 'index';
  if (c.indexOf('payment') >= 0) return 'pay';
  if (c.indexOf('nft') >= 0) return 'nft';
  if (c.indexOf('governance') >= 0) return 'gov';
  if (c.indexOf('locker') >= 0) return 'lock';
  if (c.indexOf('synthetic') >= 0) return 'synth';
  if (c.indexOf('interest rate') >= 0) return 'rates';
  if (c.indexOf('cedefi') >= 0) return 'cedefi';
  if (c.indexOf('card') >= 0) return 'card';
  if (c.indexOf('otc') >= 0) return 'otc';
  if (c.indexOf('privacy') >= 0) return 'privacy';
  if (c.indexOf('ai agent') >= 0 || c.indexOf('decentralized ai') >= 0) return 'ai';
  if (c.indexOf('chain') >= 0) return 'chain';
  if (c.indexOf('anchor btc') >= 0 || c.indexOf('decentralized btc') >= 0) return 'btc';
  if (c.indexOf('dor') >= 0) return 'dor';
  if (c.indexOf('reserve currency') >= 0) return 'reserve';
  return 'other';
}
function actionFor(group, p, capital, chain) {
  var name = p.name;
  switch (group) {
    case 'lend': return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the supply open.';
    case 'dex': return 'Provide $' + capital + " of liquidity to " + name + "'s main pool on " + chain + ' and keep the position open.';
    case 'bridge': return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    case 'stake': return 'Stake $' + capital + " of the chain's staking asset through " + name + ' and keep the receipt token.';
    case 'perp': return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    case 'predict': return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    case 'curator': return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the vault shares.';
    case 'stable': return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    case 'rwa': return 'Mint $' + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    case 'insure': return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    case 'launch': return 'Stake $' + capital + ' through ' + name + ' to qualify for its next launch allocation.';
    case 'index': return 'Buy $' + capital + ' of the ' + name + ' index token on ' + chain + ' and hold it.';
    case 'pay': return 'Top up $' + capital + ' in the ' + name + ' app on ' + chain + ' and make one payment through it.';
    case 'nft': return 'Use $' + capital + ' to buy or list on the ' + name + ' marketplace on ' + chain + '.';
    case 'gov': return 'Lock $' + capital + ' with ' + name + ' on ' + chain + ' and cast one governance vote.';
    case 'lock': return 'Lock $' + capital + ' of tokens with ' + name + ' on ' + chain + ' for the shortest term it offers.';
    case 'synth': return 'Mint $' + capital + ' of the synthetic asset through ' + name + ' on ' + chain + '.';
    case 'rates': return 'Open a $' + capital + ' interest-rate position through ' + name + ' on ' + chain + '.';
    case 'cedefi': return 'Deposit $' + capital + ' into the ' + name + ' CeDeFi vault on ' + chain + '.';
    case 'card': return 'Top up the ' + name + ' card with $' + capital + ' on ' + chain + ' and spend once through it.';
    case 'otc': return 'Place a $' + capital + ' order on the ' + name + ' OTC desk on ' + chain + '.';
    case 'privacy': return 'Deposit $' + capital + ' into the ' + name + ' privacy pool on ' + chain + '.';
    case 'ai': return 'Pay $' + capital + ' for compute through ' + name + ' on ' + chain + ' and run one agent job.';
    case 'chain': return 'Bridge $' + capital + ' to ' + name + ' and use one native app on the chain.';
    case 'btc': return 'Deposit $' + capital + ' of BTC through ' + name + ' on ' + chain + ' and keep the receipt.';
    case 'dor': return 'Deposit $' + capital + ' into the ' + name + ' DOR vault on ' + chain + '.';
    case 'reserve': return 'Bond $' + capital + ' through ' + name + ' on ' + chain + ' and hold the reserve asset.';
    default: return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
}
function secondActionFor(group, p) {
  var name = p.name;
  switch (group) {
    case 'lend': return 'Borrow $20 of USDC against the supply, then repay it within the week.';
    case 'dex': return "Swap $20 of USDC through the pool once, using the protocol's own router.";
    case 'bridge': return 'Bridge $20 back to the chain you started from, so the round trip is on record.';
    case 'stake': return "Vote once in the protocol's governance, or delegate the stake if no vote is open.";
    case 'perp': return 'Place one small limit order and leave it open for a day.';
    case 'predict': return 'Place a second $20 position in a different market on ' + name + '.';
    case 'curator': return 'Deposit $20 into a second vault on the same chain.';
    case 'stable': return 'Swap $20 of the stable asset for USDC on a decentralised exchange.';
    case 'rwa': return 'Add a second $20 tranche a week later, so the position grows in steps.';
    case 'insure': return 'Extend the cover by one week and read the claim terms once.';
    case 'launch': return 'Join one allowlist or snapshot check for the next launch.';
    case 'index': return 'Rebalance $20 between two index holdings.';
    case 'pay': return 'Make a second small payment through the app a week later.';
    case 'nft': return 'List one item, or place one bid, on the marketplace.';
    case 'gov': return 'Vote on a second proposal when one opens.';
    case 'lock': return 'Check the unlock schedule and note the earliest date.';
    case 'synth': return 'Burn $20 of the synthetic asset and mint it again, to show two-way use.';
    case 'rates': return 'Close half the rate position and open it again at the new rate.';
    case 'cedefi': return 'Withdraw $20 from the vault and redeposit it a week later.';
    case 'card': return 'Spend $20 through the card a second time.';
    case 'otc': return 'Place a second $20 order at a different price.';
    case 'privacy': return 'Withdraw $20 from the pool and deposit it again.';
    case 'ai': return 'Run a second small agent job with different inputs.';
    case 'chain': return 'Use a second native app on the chain with $20.';
    case 'btc': return 'Move $20 of BTC through a second deposit.';
    case 'dor': return 'Deposit $20 into a second DOR vault.';
    case 'reserve': return 'Bond a second $20 tranche a week later.';
    default: return "Make one $20 swap through the protocol's own app.";
  }
}
function stepText(step) {
  var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
  if (s.length > 600) s = s.slice(0, 596) + '...';
  if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
  return s;
}
function farmSteps(p) {
  var chain = chainOf(p);
  var capital = capitalFor(p);
  var hold = holdDaysFor(p.age_days);
  var group = groupOf(p);
  return [
    { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: actionFor(group, p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
    { text: secondActionFor(group, p), cost: 'about $2 of gas and $20 moved', time: '10 minutes' },
    { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
    { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
    { text: 'Write the wallet, the dates and every transaction in a farm log, with the exit you will use to unwind the position.', cost: 'nothing but the log', time: '5 minutes' }
  ].map(stepText);
}
// PURE-END

(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var WATCH = {};
  (DATA.watchlist || []).forEach(function (s) { WATCH[s] = true; });
  var state = { q: '', category: 'all', watchOnly: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('watch') === '1') state.watchOnly = true;
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.watchOnly) params.set('watch', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watchOnly && !WATCH[r.slug]) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { html: 'The watchlist is the floor: every protocol with at least <b>$' + Math.round(DATA.floor_usd / 1e6) + 'M</b> of TVL and no token on record. The early radar adds <b>' + DATA.early_size + '</b> pre-token protocols below that floor, found by TVL. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var watchBox = el('input', { type: 'checkbox', id: 'watch', checked: state.watchOnly ? 'checked' : null });
    watchBox.addEventListener('change', function () { state.watchOnly = watchBox.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('label', { class: 'check', for: 'watch' }, watchBox, 'Watchlist only'),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.watchOnly = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var nameCell = el('div', { class: 'name' },
        el('span', null, el('b', { text: r.name }), WATCH[r.slug] ? el('span', { class: 'watch', text: 'Watch' }) : null),
        el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
      );
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, nameCell),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        el('b', { text: 'implied = round( tvl_usd x ' + m.base_multiple + ' x growth x maturity x breadth )' })
      ),
      el('ul', null,
        el('li', { html: '<b>Growth.</b> A signed log of the seven-day change: log(1 + |g| / ' + m.growth_divisor + ') x ' + m.growth_weight + ', clamped to ' + m.growth_floor + '–' + m.growth_cap + '. The snapshot runs from -73% to +4,448% in a week, so a straight line hands the board to one outlier; the log keeps a wild week meaningful without letting it outrank a protocol fifty times its size.' }),
        el('li', { html: '<b>Maturity.</b> A log of age with no token, ' + m.maturity_floor + ' + ' + m.maturity_range + ' x log(1 + age / ' + m.maturity_scale_days + ') / log(1 + ' + m.maturity_cap_days + ' / ' + m.maturity_scale_days + '). Age runs from 2 days to five years, so the log still separates a five-year survivor from a three-month newcomer. An unlisted age uses ' + m.unknown_age_days + ' days.' }),
        el('li', { html: '<b>Breadth.</b> 1 + ' + m.breadth_step + ' per extra chain, up to ' + m.breadth_cap_chains + ' extra chains. Chain count is the only reach signal the snapshot carries, and it is worth a little, not a lot.' }),
        el('li', { html: '<b>Separation.</b> Protocols whose token already trades are set aside with their market caps shown. The board ranks only protocols that record no token.' })
      )
    );
  }

  var panel = el('aside', { class: 'detail', id: 'detail', hidden: 'hidden', 'aria-labelledby': 'detail-title' });
  var scrim = el('div', { class: 'scrim', hidden: 'hidden', onclick: function () { closeDetail(); } });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var steps = farmSteps(row);
    var recomputed = impliedOf(row, DATA.model);
    var match = recomputed === row.implied_value_usd;
    panel.textContent = '';
    panel.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (WATCH[row.slug] ? ' · Watchlist' : ' · Early') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { closeDetail(); } })
    ));
    panel.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Chains' }), el('b', { class: 'num', text: String((row.chains || []).length) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(growthMultOf(row, DATA.model).toFixed(4)) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(maturityMultOf(row, DATA.model).toFixed(4)) })),
        el('div', null, el('span', { text: 'Breadth multiplier' }), el('b', { class: 'num', text: String(breadthMultOf(row, DATA.model).toFixed(4)) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the page recomputes this row as ' + fmtUsd(recomputed) + (match ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    panel.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    panel.removeAttribute('hidden');
    scrim.removeAttribute('hidden');
  }
  function closeDetail() {
    state.selected = null;
    writeHash();
    panel.setAttribute('hidden', 'hidden');
    scrim.setAttribute('hidden', 'hidden');
    render();
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!panel.isConnected) { app.appendChild(scrim); app.appendChild(panel); }
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !panel.hasAttribute('hidden')) closeDetail();
  });
})();
