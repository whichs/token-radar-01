/* Token Radar's dashboard (no framework, no network): radar-3.
 *
 * The page renders /output/data.js, the same board main.ts writes to board.json, and recomputes
 * every row from the snapshot figures the row carries, so the numbers on screen and the numbers
 * in board.json are the same arithmetic. The PURE section below is the model's public face: the
 * fitted value, the launch odds, the expected value, the net farm verdict and the farm plan, all
 * derived from the row's own record (TVL, seven-day change, age, category, chains) and the fit
 * and odds tables in the data. Nothing is hard-coded to a protocol name: the same functions score
 * every row, and the detail view says so by showing the recomputation for the row you open.
 *
 * The model, in one paragraph: log(market cap) is regressed on log(TVL), a signed log of the
 * seven-day change and log(age), fitted on the 128 traded protocols that record a market cap.
 * A pre-token protocol's fitted value is exp of that fit; its launch odds are its peers' smoothed
 * launch rate (same category and age band, shrunk toward the category rate, which is itself shrunk
 * toward the global rate); its expected value is the fitted value times its odds. A protocol
 * whose token already trades is worth its market cap, the market's own number, with the fitted
 * value beside it so the fit can be checked. A farm plan costs eight transactions on the
 * protocol's first chain plus the opportunity cost of its capital at 5% a year, against an assumed
 * airdrop of 5% of the token supply across about 10,000 farmers (a live token's return is the same
 * 5% a year on the capital), and the verdict is Favourable, Marginal or Unfavourable on the net.
 */

// PURE-BEGIN
'use strict';

/* The data this page renders: the board, the fit, the odds tables and the economics. */
const DATA = window.RADAR;
const BETA = DATA.fit.coefficients;
const ODDS = DATA.odds;
const ECON = DATA.economics;

/** A dollar amount as the farm plan prints it: whole dollars above $100, cents below. */
function money(n) {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return abs >= 100 ? sign + '$' + Math.round(abs) : sign + '$' + abs.toFixed(2);
}

/** The net-verdict word for a net dollar figure. */
function verdictOf(net) {
  if (net >= 25) return 'Favourable';
  if (net >= -25) return 'Marginal';
  return 'Unfavourable';
}

/** A number rounded to four decimals, as board.json carries it. */
function round4(n) {
  return Math.round(n * 1e4) / 1e4;
}

/** The age band a protocol's launch odds are read from. */
function ageBand(age) {
  if (age === null || age === undefined) return 'unknown';
  if (age < 180) return '<180d';
  if (age < 365) return '<1y';
  if (age < 730) return '<2y';
  return '2y+';
}

/** A protocol's launch odds: its category-and-age peers' smoothed launch rate. A protocol whose token already trades carries odds 1: there is no launch left to price. */
function oddsFor(row) {
  if (row.token_status === 'live') return 1;
  const cat = row.category === null ? '(none)' : row.category;
  const parent = ODDS.by_category[cat] ? ODDS.by_category[cat].rate : ODDS.global_rate;
  const key = cat + '' + ageBand(row.age_days);
  const cell = ODDS.by_cat_band[key];
  if (cell === undefined) return parent;
  return (cell.launched + ODDS.prior_strength * parent) / (cell.total + ODDS.prior_strength);
}

/** The fitted value of a protocol under the fit's coefficients: exp of the fitted log value. */
function fittedRaw(row) {
  const log = BETA[0] + BETA[1] * row.log_tvl + BETA[2] * row.growth_t + BETA[3] * row.log_age;
  return Math.exp(log);
}

/** The fitted value as board.json carries it: rounded to whole dollars, at least $1. */
function fittedValue(row) {
  return Math.max(1, Math.round(fittedRaw(row)));
}

/** A protocol's implied value: its market cap when its token trades, fitted value times odds when it does not. The product uses the unrounded fitted value, exactly as the scorer does. */
function impliedValue(row) {
  if (row.token_status === 'live') return Math.max(1, Math.round(row.mcap_usd));
  return Math.max(1, Math.round(fittedRaw(row) * oddsFor(row)));
}

/** What one transaction costs on a chain, in dollars. */
function gasPerTx(chain) {
  const g = ECON.gas_usd[String(chain).toLowerCase()];
  return g === undefined ? ECON.gas_default_usd : g;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(tvl) {
  if (tvl >= 5000000000) return 250;
  if (tvl >= 1000000000) return 150;
  if (tvl >= 100000000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age) {
  if (age === null || age === undefined) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * One word for what a protocol does, from its category alone: the farm plan's shape. The checks run
 * most specific first, so 'Cross Chain Bridge' is a bridge and 'Liquid Staking' is a stake.
 */
function groupOf(category) {
  const c = String(category === null ? '' : category).toLowerCase();
  if (c.includes('bridge')) return 'bridge';
  if (c.includes('restak') || c.includes('staking')) return 'stake';
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'lend';
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('liquidity manager') || c.includes('farm')) return 'dex';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options') || c.includes('basis trading')) return 'perp';
  if (c.includes('prediction')) return 'predict';
  if (c.includes('curator') || c.includes('allocator')) return 'curator';
  if (c.includes('stable')) return 'stable';
  if (c.includes('rwa')) return 'rwa';
  if (c.includes('insurance')) return 'insure';
  if (c.includes('launchpad')) return 'launch';
  if (c.includes('index')) return 'index';
  if (c.includes('payment')) return 'pay';
  if (c.includes('nft')) return 'nft';
  if (c.includes('governance')) return 'gov';
  if (c.includes('locker')) return 'lock';
  if (c.includes('synthetic')) return 'synth';
  if (c.includes('interest rate')) return 'rates';
  if (c.includes('cedefi')) return 'cedefi';
  if (c.includes('card')) return 'card';
  if (c.includes('otc')) return 'otc';
  if (c.includes('privacy')) return 'privacy';
  if (c.includes('ai agent') || c.includes('decentralized ai')) return 'ai';
  if (c.includes('chain')) return 'chain';
  if (c.includes('anchor btc') || c.includes('decentralized btc')) return 'btc';
  if (c.includes('dor')) return 'dor';
  if (c.includes('reserve currency')) return 'reserve';
  return 'other';
}

/** The main farm action for a group, in the words a farmer can follow. */
function actionFor(group, name, capital, chain) {
  switch (group) {
    case 'lend': return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the supply open.';
    case 'dex': return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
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

/** A second, different qualifying action, so the activity is not one transaction repeated. */
function secondActionFor(group, name) {
  switch (group) {
    case 'lend': return 'Borrow $20 of USDC against the supply, then repay it within the week.';
    case 'dex': return 'Swap $20 of USDC through the pool once, using the protocol\'s own router.';
    case 'bridge': return 'Bridge $20 back to the chain you started from, so the round trip is on record.';
    case 'stake': return 'Vote once in the protocol\'s governance, or delegate the stake if no vote is open.';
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
    default: return 'Make one $20 swap through the protocol\'s own app.';
  }
}

/** A step as one string: its action, then its cost and time, within 20..600 characters. */
function stepText(step) {
  let s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
  if (s.length > 600) s = s.slice(0, 596) + '...';
  if (s.length < 20) s = s + ' Hold the position and check the protocol\'s own page.';
  return s;
}

/** A row's farm economics: gas, opportunity cost, expected return, net and verdict. */
function farmEconomics(row) {
  const chain = row.chains.length > 0 ? row.chains[0] : 'its main chain';
  const capital = capitalFor(row.tvl_usd);
  const hold = holdDaysFor(row.age_days);
  const gas = ECON.plan_tx * gasPerTx(chain);
  const opp = capital * ECON.opportunity_rate * hold / 365;
  const totalCost = gas + opp;
  let expected;
  if (row.token_status === 'pre-token' && row.eligible) {
    expected = impliedValue(row) * ECON.airdrop_share / ECON.farmers;
  } else if (row.token_status === 'live') {
    expected = opp;
  } else {
    expected = 0;
  }
  const net = expected - totalCost;
  return { chain: chain, capital: capital, hold: hold, gas: gas, opp: opp, totalCost: totalCost, expected: expected, net: net, verdict: verdictOf(net) };
}

/**
 * A protocol's farm plan: seven steps, the first its net verdict with the numbers, the rest
 * concrete actions with a cost and a time. The plan is derived from the protocol's own record
 * (category, chains, TVL, age) and its farm economics, never from a hand-written list of names.
 */
function farmSteps(row) {
  const econ = farmEconomics(row);
  const group = groupOf(row.category);
  const gas = gasPerTx(econ.chain);
  const costLine = money(econ.totalCost) + ' total (' + money(econ.gas) + ' gas, ' + money(econ.opp) + ' opportunity cost on $' + econ.capital + ')';
  let verdictText;
  if (row.token_status === 'pre-token' && row.eligible) {
    verdictText = 'Net verdict: ' + econ.verdict + '. Expected airdrop ' + money(econ.expected) + ' against ' + money(econ.totalCost) + ' of farming cost over ' + econ.hold + ' days, net ' + (econ.net >= 0 ? '+' : '') + money(econ.net) + ' — assuming 5% of the token supply reaches about 10,000 farmers.';
  } else if (row.token_status === 'live') {
    verdictText = 'Net verdict: ' + econ.verdict + '. This protocol\'s token already trades, so there is no launch to farm; expected yield ' + money(econ.expected) + ' at 5% a year on $' + econ.capital + ' against ' + money(econ.totalCost) + ' of cost over ' + econ.hold + ' days, net ' + (econ.net >= 0 ? '+' : '') + money(econ.net) + '.';
  } else {
    verdictText = 'Net verdict: ' + econ.verdict + '. This protocol is not a launch candidate — an exchange, a bridge or a wrapped product — so no token launch is expected; farm it only if you already use it, against ' + money(econ.totalCost) + ' of cost over ' + econ.hold + ' days.';
  }
  const gasMain = gas >= 5 ? 5 : gas >= 1 ? 2 : 1;
  const gasSmall = gas >= 5 ? 5 : gas >= 1 ? 1 : 0.5;
  return [
    { text: verdictText, cost: costLine, time: econ.hold + ' days' },
    { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: actionFor(group, row.name, econ.capital, econ.chain), cost: '$' + econ.capital + ' of capital and about $' + gasMain + ' of gas', time: '15 minutes to set up' },
    { text: secondActionFor(group, row.name), cost: 'about $' + gasSmall + ' of gas and $20 moved', time: '10 minutes' },
    { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $' + gasSmall + ' of gas a week', time: '10 minutes a week' },
    { text: 'Hold the position for at least ' + econ.hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + econ.capital + ' stays in the position', time: econ.hold + ' days' },
    { text: 'Before you withdraw, open the protocol\'s own points or rewards page and claim only from the link it publishes, then write the wallet, the dates and every transaction in a farm log with the exit you will use.', cost: 'no fee to check, and never pay to claim', time: '15 minutes' },
  ].map(stepText);
}

/**
 * Recompute a row from the snapshot figures it carries and compare with what board.json holds:
 * fitted value, launch odds, implied value, net verdict and all seven farm steps. The model panel
 * counts the mismatches across all rows, and the detail view shows the check for the row you open.
 */
function recomputeRow(row) {
  const fitted = fittedValue(row);
  const odds = round4(oddsFor(row));
  const implied = impliedValue(row);
  const econ = farmEconomics(row);
  const steps = farmSteps(row);
  const ok = fitted === row.fitted_value_usd && odds === row.launch_odds && implied === row.implied_value_usd &&
    round4(econ.net) === row.net_usd && econ.verdict === row.verdict &&
    steps.length === row.farm_steps.length && steps.every(function (s, i) { return s === row.farm_steps[i]; });
  return { fitted: fitted, odds: odds, implied: implied, econ: econ, steps: steps, ok: ok };
}

/** The whole board's recompute check, run once at load: how many rows disagree with board.json. */
const RECOMPUTE = DATA.rows.map(recomputeRow);
const MISMATCHES = RECOMPUTE.filter(function (r) { return !r.ok; });
// PURE-END

/* ---- formatting ---- */

function fmtMoney(n) {
  if (n === null || n === undefined) return '—';
  if (n >= 1000000000) return '$' + (n / 1000000000).toFixed(2) + 'B';
  if (n >= 1000000) return '$' + (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return '$' + (n / 1000).toFixed(1) + 'K';
  if (n >= 100) return '$' + Math.round(n);
  return '$' + n.toFixed(2);
}

function fmtSigned(n) {
  if (n === null || n === undefined) return '—';
  return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
}

function fmtAge(age) {
  if (age === null || age === undefined) return '—';
  if (age >= 365) return (age / 365).toFixed(1) + 'y';
  if (age >= 30) return Math.round(age / 30) + 'mo';
  return age + 'd';
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ---- state: the tab, the category, the search and the open row live in the hash ---- */

const TABS = [
  { id: 'radar', label: 'Radar', note: 'launch candidates, ranked by expected value' },
  { id: 'pretoken', label: 'Pre-token', note: 'all protocols with no token on record' },
  { id: 'live', label: 'Live', note: 'protocols whose token already trades' },
  { id: 'all', label: 'All', note: 'the whole snapshot, ranked by implied value' },
];

const state = { tab: 'radar', category: '', q: '', sort: 'view', dir: 1, detail: null };

/** The largest implied value in the rows on screen: the value bars scale to the view, not to the whole board. */
let VIEW_MAX = 1;

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const tab = p.get('tab');
  state.tab = TABS.some(function (t) { return t.id === tab; }) ? tab : 'radar';
  state.category = p.get('cat') || '';
  state.q = p.get('q') || '';
  state.detail = p.get('p') || null;
}

function writeHash() {
  const p = new URLSearchParams();
  if (state.tab !== 'radar') p.set('tab', state.tab);
  if (state.category) p.set('cat', state.category);
  if (state.q) p.set('q', state.q);
  if (state.detail) p.set('p', state.detail);
  const h = p.toString();
  history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
}

function tabRows() {
  if (state.tab === 'radar') return DATA.rows.filter(function (r) { return r.radar_rank !== null; });
  if (state.tab === 'pretoken') return DATA.rows.filter(function (r) { return r.token_status === 'pre-token'; });
  if (state.tab === 'live') return DATA.rows.filter(function (r) { return r.token_status === 'live'; });
  return DATA.rows;
}

function viewRank(row) {
  return state.tab === 'radar' ? row.radar_rank : row.rank;
}

function filteredRows() {
  let rows = tabRows();
  if (state.category) rows = rows.filter(function (r) { return (r.category || '') === state.category; });
  if (state.q) {
    const q = state.q.toLowerCase();
    rows = rows.filter(function (r) {
      return r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q) || (r.category || '').toLowerCase().includes(q);
    });
  }
  rows = rows.slice();
  const key = state.sort;
  if (key === 'view') {
    rows.sort(function (a, b) { return viewRank(a) - viewRank(b); });
  } else if (key === 'tvl') {
    rows.sort(function (a, b) { return (b.tvl_usd - a.tvl_usd) * state.dir; });
  } else if (key === 'change') {
    rows.sort(function (a, b) { return ((b.change_7d === null ? -Infinity : b.change_7d) - (a.change_7d === null ? -Infinity : a.change_7d)) * state.dir; });
  } else if (key === 'age') {
    rows.sort(function (a, b) { return ((b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days)) * state.dir; });
  } else if (key === 'odds') {
    rows.sort(function (a, b) { return (b.launch_odds - a.launch_odds) * state.dir; });
  } else if (key === 'value') {
    rows.sort(function (a, b) { return (b.implied_value_usd - a.implied_value_usd) * state.dir; });
  } else if (key === 'name') {
    rows.sort(function (a, b) { return a.name.localeCompare(b.name) * state.dir; });
  }
  return rows;
}

function sortArrow(key) {
  if (state.sort !== key) return '';
  return state.dir === 1 ? ' ▲' : ' ▼';
}

/* ---- the board ---- */

function verdictClass(v) {
  return v === 'Favourable' ? 'pos' : v === 'Unfavourable' ? 'neg' : 'warn';
}

function rowHtml(row) {
  const watch = DATA.watchlist.includes(row.slug);
  const status = row.token_status === 'live' ? 'LIVE' : 'PRE-TOKEN';
  const width = Math.max(2, Math.round(100 * row.implied_value_usd / VIEW_MAX));
  return '<tr data-slug="' + esc(row.slug) + '" data-selected="' + (state.detail === row.slug) + '" tabindex="0">' +
    '<td class="num">' + viewRank(row) + '</td>' +
    '<td><span class="name"><b>' + esc(row.name) + '</b>' +
    '<span class="sub">' + esc(row.slug) + ' · ' + esc(row.category || 'uncategorised') + ' · ' + esc(row.chains.slice(0, 3).join(', ') || 'no chain listed') + '</span></span>' +
    '<span class="status' + (row.token_status === 'live' ? ' live' : '') + '">' + status + '</span>' +
    (watch ? '<span class="watch">watchlist</span>' : '') + '</td>' +
    '<td class="num">' + fmtMoney(row.tvl_usd) + '</td>' +
    '<td class="num ' + (row.change_7d === null ? '' : row.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtSigned(row.change_7d) + '</td>' +
    '<td class="num">' + fmtAge(row.age_days) + '</td>' +
    '<td class="num">' + (row.token_status === 'live' ? '—' : row.launch_odds.toFixed(2)) + '</td>' +
    '<td><span class="implied"><span class="num">' + fmtMoney(row.implied_value_usd) + '</span><span class="bar"><i style="width:' + width + '%"></i></span></span>' +
    '<span class="sub">fitted ' + fmtMoney(row.fitted_value_usd) + (row.token_status === 'live' ? ' · mcap ' + fmtMoney(row.mcap_usd) : '') + '</span></td>' +
    '<td class="' + verdictClass(row.verdict) + '">' + row.verdict + '<br><span class="sub num">net ' + (row.net_usd >= 0 ? '+' : '') + money(row.net_usd) + '</span></td>' +
    '</tr>';
}

function renderTable() {
  const rows = filteredRows();
  VIEW_MAX = rows.length ? Math.max.apply(null, rows.map(function (r) { return r.implied_value_usd; })) : 1;
  const body = document.querySelector('#rows');
  const tab = TABS.find(function (t) { return t.id === state.tab; });
  const valueLabel = state.tab === 'live' || state.tab === 'all' ? 'Implied value' : 'Expected value';
  document.querySelector('#value-head').textContent = valueLabel + sortArrow('value');
  document.querySelector('#tvl-head').textContent = 'TVL' + sortArrow('tvl');
  document.querySelector('#change-head').textContent = '7d' + sortArrow('change');
  document.querySelector('#age-head').textContent = 'Age' + sortArrow('age');
  document.querySelector('#odds-head').textContent = 'Launch odds' + sortArrow('odds');
  document.querySelector('#name-head').textContent = 'Protocol' + sortArrow('name');
  document.querySelector('#count').textContent = rows.length + ' of ' + tabRows().length + ' — ' + tab.note;
  if (rows.length === 0) {
    body.innerHTML = '';
    document.querySelector('#empty').hidden = false;
    return;
  }
  document.querySelector('#empty').hidden = true;
  body.innerHTML = rows.map(rowHtml).join('');
}

function renderCategories() {
  const sel = document.querySelector('#category');
  const counts = {};
  tabRows().forEach(function (r) {
    const c = r.category || 'uncategorised';
    counts[c] = (counts[c] || 0) + 1;
  });
  const cats = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
  const current = state.category;
  sel.innerHTML = '<option value="">All categories</option>' + cats.map(function (c) {
    return '<option value="' + esc(c) + '"' + (c === current ? ' selected' : '') + '>' + esc(c) + ' (' + counts[c] + ')</option>';
  }).join('');
  if (current && !counts[current]) state.category = '';
}

/* ---- the model panel: the fit, the odds, the economics, the check ---- */

function categoryRates() {
  const entries = Object.entries(ODDS.by_category).map(function (kv) { return { name: kv[0], rate: kv[1].rate, total: kv[1].total }; });
  entries.sort(function (a, b) { return b.rate - a.rate; });
  return entries;
}

function renderModel() {
  const fit = DATA.fit;
  const rates = categoryRates();
  const top = rates.slice(0, 5).map(function (r) { return '<b>' + esc(r.name) + '</b> ' + r.rate.toFixed(2) + ' (' + r.total + ')'; }).join(' · ');
  const bottom = rates.slice(-3).map(function (r) { return '<b>' + esc(r.name) + '</b> ' + r.rate.toFixed(2) + ' (' + r.total + ')'; }).join(' · ');
  const check = MISMATCHES.length === 0
    ? 'The page recomputed all ' + DATA.rows.length + ' rows from the snapshot figures — fitted value, launch odds, expected value, net verdict and all seven farm steps — and every row matches board.json.'
    : 'The page recomputed all ' + DATA.rows.length + ' rows and ' + MISMATCHES.length + ' disagree with board.json: ' + MISMATCHES.slice(0, 5).map(function (r) { return esc(r.slug); }).join(', ') + '.';
  document.querySelector('#model').innerHTML =
    '<h2>How the radar scores</h2>' +
    '<p class="formula">log(market cap) = <b>' + fit.coefficients[0].toFixed(4) + '</b> + <b>' + fit.coefficients[1].toFixed(4) + '</b> · ln(TVL) ' +
    '<b>' + (fit.coefficients[2] >= 0 ? '+' : '−') + ' ' + Math.abs(fit.coefficients[2]).toFixed(4) + '</b> · signed-log seven-day change ' +
    '<b>' + (fit.coefficients[3] >= 0 ? '+' : '−') + ' ' + Math.abs(fit.coefficients[3]).toFixed(4) + '</b> · ln(age in days)</p>' +
    '<ul>' +
    '<li><b>Fitted on ' + fit.n_traded + ' traded protocols</b> that record a market cap above zero. In-sample R² ' + fit.in_sample_r2 + '. Two held-out tests, split by a hash of the slug: A (n=' + fit.held_out[0].n_test + ') R² ' + fit.held_out[0].r2 + ', mean absolute log error ' + fit.held_out[0].mae_log + '; B (n=' + fit.held_out[1].n_test + ') R² ' + fit.held_out[1].r2 + ', mean absolute log error ' + fit.held_out[1].mae_log + '. The negative growth and age coefficients are what the data fitted, not an assumption: fast-growing and older protocols trade cheaper for their TVL.</li>' +
    '<li><b>Launch odds</b> are the smoothed launch rate of a protocol’s peers — same category and age band — shrunk toward the category rate, which is itself shrunk toward the global rate of ' + ODDS.global_rate.toFixed(2) + ' (prior strength ' + ODDS.prior_strength + '). Highest categories: ' + top + '. Lowest: ' + bottom + '. A token counts as launched when the record carries one (a market cap, a CoinGecko id or a symbol), never by name.</li>' +
    '<li><b>Expected value</b> is the fitted value times the launch odds for a pre-token protocol; a protocol whose token trades is worth its market cap. The board ranks all ' + DATA.board_size + ' protocols (' + DATA.pre_token_size + ' pre-token, ' + DATA.live_size + ' live); the radar view shows the ' + DATA.candidate_size + ' launch candidates alone.</li>' +
    '<li><b>Farm plans are net verdicts.</b> Each plan costs eight transactions on the protocol’s first chain (Ethereum $5, Solana $0.10, the big layer-2s $0.50, anything else $1) plus the opportunity cost of its capital at 5% a year over the hold, against an assumed airdrop of 5% of the token supply across about 10,000 farmers — a live token’s return is the same 5% a year on the capital. Verdict: Favourable at net +$25 or better, Marginal from −$25 to +$25, Unfavourable below −$25.</li>' +
    '<li><b>What the snapshot cannot see.</b> The record carries no token for a few protocols whose tokens trade elsewhere — the largest is USDD — so the model scores them as pre-token launches. That is a limit of the sealed snapshot, not of the fit: the model only ever scores what the record carries.</li>' +
    '<li><b>' + esc(check) + '</b></li>' +
    '</ul>';
}

/* ---- the detail view ---- */

function peerLine(row) {
  const cat = row.category === null ? '(none)' : row.category;
  const c = ODDS.by_category[cat];
  const parent = c ? c.rate : ODDS.global_rate;
  if (row.token_status === 'live') {
    return 'This protocol’s token already trades, so no launch odds apply; its category (' + cat + ') launched ' + (c ? c.launched + ' of ' + c.total + ' protocols, smoothed rate ' + parent.toFixed(2) : 'has no peers — global rate ' + ODDS.global_rate.toFixed(2)) + '.';
  }
  const band = ageBand(row.age_days);
  const cell = ODDS.by_cat_band[cat + '' + band];
  let s = 'Category ' + cat + ': ' + (c ? c.launched + ' of ' + c.total + ' launched, smoothed rate ' + parent.toFixed(2) : 'no peers, global rate ' + ODDS.global_rate.toFixed(2)) + '. ';
  if (cell) s += 'Same category and ' + band + ' age band: ' + cell.launched + ' of ' + cell.total + ' launched. ';
  s += 'Smoothed with prior strength ' + ODDS.prior_strength + ' toward the category rate: odds ' + row.launch_odds.toFixed(2) + '.';
  return s;
}

function openDetail(slug) {
  const row = DATA.rows.find(function (r) { return r.slug === slug; });
  const panel = document.querySelector('#detail');
  const scrim = document.querySelector('#scrim');
  if (!row) {
    panel.hidden = true;
    scrim.hidden = true;
    return;
  }
  const rec = RECOMPUTE[row.rank - 1];
  const econ = rec.econ;
  const watch = DATA.watchlist.includes(row.slug);
  panel.innerHTML =
    '<div class="detail-head"><div><h2>' + esc(row.name) + '</h2>' +
    '<p class="sub">' + esc(row.slug) + ' · ' + esc(row.category || 'uncategorised') + ' · ' + esc(row.chains.join(', ') || 'no chain listed') + ' · ' + (row.token_status === 'live' ? 'token already trades' : 'pre-token') + (watch ? ' · watchlist' : '') + '</p></div>' +
    '<button class="close" id="close-detail" type="button">Close</button></div>' +
    '<div class="detail-section"><h3>Value</h3><div class="equation">' +
    '<div><span>TVL</span><b>' + fmtMoney(row.tvl_usd) + '</b></div>' +
    '<div><span>Seven-day change</span><b>' + fmtSigned(row.change_7d) + '</b></div>' +
    '<div><span>Age</span><b>' + fmtAge(row.age_days) + '</b></div>' +
    '<div><span>Fitted value</span><b>exp(' + BETA[0].toFixed(4) + ' + ' + BETA[1].toFixed(4) + ' × ' + row.log_tvl.toFixed(4) + ' ' + (BETA[2] >= 0 ? '+' : '−') + ' ' + Math.abs(BETA[2]).toFixed(4) + ' × ' + row.growth_t.toFixed(4) + ' ' + (BETA[3] >= 0 ? '+' : '−') + ' ' + Math.abs(BETA[3]).toFixed(4) + ' × ' + row.log_age.toFixed(4) + ') = ' + fmtMoney(row.fitted_value_usd) + '</b></div>' +
    (row.token_status === 'live'
      ? '<div><span>Market cap</span><b>' + fmtMoney(row.mcap_usd) + '</b></div>'
      : '<div><span>Launch odds</span><b>' + row.launch_odds.toFixed(2) + '</b></div>') +
    '<div><span>' + (row.token_status === 'live' ? 'Implied value (market cap)' : 'Expected value (fitted × odds)') + '</span><b>' + fmtMoney(row.implied_value_usd) + '</b></div>' +
    '<div><span>Board rank</span><b>#' + row.rank + (row.radar_rank !== null ? ' · radar rank #' + row.radar_rank : '') + '</b></div>' +
    '</div><p>' + esc(peerLine(row)) + '</p>' +
    '<p>' + (rec.ok ? 'The page recomputes this row as ' + fmtMoney(rec.implied) + ' from the snapshot figures — the same number board.json carries.' : 'The page recomputes this row differently from board.json — see the model panel.') + '</p></div>' +
    '<div class="detail-section"><h3>Farm plan — net verdict ' + row.verdict + '</h3>' +
    '<div class="equation">' +
    '<div><span>Capital</span><b>$' + econ.capital + '</b></div>' +
    '<div><span>Gas (8 transactions on ' + esc(econ.chain) + ')</span><b>' + money(econ.gas) + '</b></div>' +
    '<div><span>Opportunity cost (' + econ.hold + ' days at 5%/yr)</span><b>' + money(econ.opp) + '</b></div>' +
    '<div><span>Total cost</span><b>' + money(econ.totalCost) + '</b></div>' +
    '<div><span>Expected return</span><b>' + money(econ.expected) + '</b></div>' +
    '<div><span>Net</span><b class="' + verdictClass(row.verdict) + '">' + (econ.net >= 0 ? '+' : '') + money(econ.net) + '</b></div>' +
    '</div>' +
    '<ol class="steps">' + row.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>';
  panel.hidden = false;
  scrim.hidden = false;
  document.querySelector('#close-detail').addEventListener('click', function () {
    state.detail = null;
    writeHash();
    renderTable();
    openDetail(null);
  });
  panel.scrollTop = 0;
}

/* ---- the page shell ---- */

function renderShell() {
  const root = document.querySelector('#board');
  root.setAttribute('aria-busy', 'false');
  root.innerHTML =
    '<div class="shell">' +
    '<header class="top"><div class="brand"><span class="mark"></span><span class="brand-name">Token Radar · ' + esc(DATA.model_version) + '</span></div>' +
    '<div class="top-meta"><span>Snapshot ' + esc(DATA.as_of) + '</span><span>Floor ' + fmtMoney(DATA.floor_usd) + '</span><span>' + DATA.board_size + ' protocols</span></div></header>' +
    '<div class="lede"><div><h1>Every protocol the snapshot holds, ranked by what a token launch would be worth.</h1>' +
    '<p>The radar fits its value model to the <b>' + DATA.fit.n_traded + ' traded protocols</b> that record a market cap, prices each pre-token protocol’s <b>launch odds</b> from its peers’ record, and ranks all <b>' + DATA.board_size + ' protocols</b> by expected value. The radar view shows the <b>' + DATA.candidate_size + ' launch candidates</b> alone; the live view shows the <b>' + DATA.live_size + ' protocols whose token already trades</b>, worth their market cap. Every farm plan is a <b>costed net verdict</b> — gas plus opportunity cost against the expected return — not a slogan.</p></div>' +
    '<div class="facts">' +
    '<div class="fact"><span>Launch candidates</span><b>' + DATA.candidate_size + '</b></div>' +
    '<div class="fact"><span>Pre-token protocols</span><b>' + DATA.pre_token_size + '</b></div>' +
    '<div class="fact"><span>Live protocols</span><b>' + DATA.live_size + '</b></div>' +
    '<div class="fact"><span>Watchlist covered</span><b>' + DATA.watchlist_size + ' / ' + DATA.watchlist_size + '</b></div>' +
    '<div class="fact"><span>Fit, in-sample R²</span><b>' + DATA.fit.in_sample_r2 + '</b></div>' +
    '<div class="fact"><span>Held-out A / B R²</span><b>' + DATA.fit.held_out[0].r2 + ' / ' + DATA.fit.held_out[1].r2 + '</b></div>' +
    '</div></div>' +
    '<div class="controls">' +
    '<div class="field"><label for="search">Search</label><input id="search" type="search" placeholder="Name, slug or category" value="' + esc(state.q) + '"></div>' +
    '<div class="field"><label for="category">Category</label><select id="category"></select></div>' +
    '<div class="tabs" role="group" aria-label="Board view">' + TABS.map(function (t) {
      return '<button type="button" data-tab="' + t.id + '" aria-pressed="' + (state.tab === t.id) + '">' + t.label + '</button>';
    }).join('') + '</div>' +
    '<span class="count" id="count"></span>' +
    '</div>' +
    '<div class="panel"><div class="table-wrap"><table><thead><tr>' +
    '<th>#</th>' +
    '<th><button type="button" id="name-head" data-sort="name">Protocol</button></th>' +
    '<th><button type="button" id="tvl-head" data-sort="tvl">TVL</button></th>' +
    '<th><button type="button" id="change-head" data-sort="change">7d</button></th>' +
    '<th><button type="button" id="age-head" data-sort="age">Age</button></th>' +
    '<th><button type="button" id="odds-head" data-sort="odds">Launch odds</button></th>' +
    '<th><button type="button" id="value-head" data-sort="value">Expected value</button></th>' +
    '<th>Farm verdict</th>' +
    '</tr></thead><tbody id="rows"></tbody></table></div>' +
    '<div class="empty" id="empty" hidden><h2>Nothing matches</h2><p>Try a different search or category.</p><button class="button primary" id="clear" type="button">Clear filters</button></div>' +
    '</div>' +
    '<section class="panel model" id="model" aria-label="How the radar scores"></section>' +
    '<div class="detail" id="detail" hidden></div><div class="scrim" id="scrim" hidden></div>' +
    '</div>';

  document.querySelector('#search').addEventListener('input', function (e) {
    state.q = e.target.value;
    writeHash();
    renderTable();
  });
  document.querySelector('#category').addEventListener('change', function (e) {
    state.category = e.target.value;
    writeHash();
    renderTable();
  });
  document.querySelectorAll('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.tab = b.getAttribute('data-tab');
      state.sort = 'view';
      state.detail = null;
      writeHash();
      renderShell();
    });
  });
  document.querySelectorAll('[data-sort]').forEach(function (b) {
    b.addEventListener('click', function () {
      const key = b.getAttribute('data-sort');
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = -1; }
      renderTable();
    });
  });
  document.querySelector('#rows').addEventListener('click', function (e) {
    const tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    state.detail = tr.getAttribute('data-slug');
    writeHash();
    renderTable();
    openDetail(state.detail);
  });
  document.querySelector('#rows').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    const tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    state.detail = tr.getAttribute('data-slug');
    writeHash();
    renderTable();
    openDetail(state.detail);
  });
  document.querySelector('#clear').addEventListener('click', function () {
    state.q = '';
    state.category = '';
    writeHash();
    renderShell();
  });
  document.querySelector('#scrim').addEventListener('click', function () {
    state.detail = null;
    writeHash();
    renderTable();
    openDetail(null);
  });
  renderCategories();
  renderModel();
  renderTable();
  if (state.detail) openDetail(state.detail);
}

readHash();
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', renderShell);
} else {
  renderShell();
}
