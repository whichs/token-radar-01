// The token radar's model, radar-3: one snapshot of the protocol universe in, one ranked board out.
//
// radar-2 scored pre-token protocols with a fixed rule (TVL x 0.2, shaped by growth, age and
// breadth) and ranked only 226 of them. radar-3 fits the value model to the market instead of
// assuming it, prices launch odds from the peers' own record, and ranks every one of the
// snapshot's 758 protocols.
//
//   Fit: log(market cap) is regressed on log(TVL), a signed log of the seven-day change and
//   log(age in days), over the traded protocols that record a market cap above zero (n = 128).
//   The fit is done twice on held-out splits first (see heldOutTests), then once on all 128:
//   the coefficients below are the fit's output, computed at run time from the sealed snapshot,
//   never typed in. A protocol's fitted value is exp of the fitted log value.
//   Odds: a protocol's launch odds are the smoothed launch rate of its peers — same category
//   and same age band — shrunk toward its category's rate, which is itself shrunk toward the
//   global rate (prior strength 10 at each step). A token counts as launched when the record
//   carries one (a market cap, a CoinGecko id or a symbol), never by name.
//   Expected value: a pre-token protocol's implied value is its fitted value times its odds.
//   A protocol whose token already trades is worth its market cap, the market's own number,
//   and carries the model's fitted value beside it so the fit can be checked.
//   Separation: the board ranks every protocol, but a launch candidate is narrower — the
//   watchlist's own rule (no exchange, no bridge or staking wrapper, no versioned name, no
//   exchange's name). Only candidates get a radar rank, and the dashboard's radar view shows
//   candidates alone. Every row carries token_status so the two kinds are never mixed up.
//
// Farm plans are costed net verdicts, not slogans. Every plan states what it costs (gas for
// eight transactions on the protocol's first chain, plus the opportunity cost of the capital at
// 5% a year over the hold) against what it can return (a pre-token launch is assumed to
// airdrop 5% of the token supply across about 10,000 farmers; a live token's return is the
// same 5% a year on the capital). The assumptions are printed on the dashboard, and the
// verdict is Favourable, Marginal or Unfavourable on the net. No protocol name is ever
// special-cased: the same functions score every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One held-out test of the fitted model: fit on the train split, scored on the test split. */
export interface HeldOutTest {
  split: string;
  n_train: number;
  n_test: number;
  r2: number;
  mae_log: number;
  r: number;
}

/** The fitted value model, as the dashboard states it and the page recomputes it. */
export interface FitReport {
  n_traded: number;
  features: string[];
  coefficients: number[];
  in_sample_r2: number;
  held_out: HeldOutTest[];
}

/** The launch-odds tables, as the page recomputes them from the snapshot's own record. */
export interface OddsReport {
  global_rate: number;
  prior_strength: number;
  by_category: Record<string, { launched: number; total: number; rate: number }>;
  by_cat_band: Record<string, { launched: number; total: number }>;
}

/** The farm economics, as the dashboard states them. */
export interface FarmEconomics {
  airdrop_share: number;
  farmers: number;
  opportunity_rate: number;
  plan_tx: number;
  gas_usd: Record<string, number>;
  gas_default_usd: number;
}

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  radar_rank: number | null;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token' | 'live';
  eligible: boolean;
  age_days: number | null;
  fitted_value_usd: number;
  launch_odds: number;
  implied_value_usd: number;
  model: {
    growth_t: number;
    log_tvl: number;
    log_age: number;
    fitted_value_usd: number;
    launch_odds: number;
    capital_usd: number;
    gas_usd: number;
    total_cost_usd: number;
    expected_usd: number;
    net_usd: number;
    verdict: string;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with the model recomputed in the page. */
export interface RadarRow {
  rank: number;
  radar_rank: number | null;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  token_status: 'pre-token' | 'live';
  eligible: boolean;
  fitted_value_usd: number;
  launch_odds: number;
  implied_value_usd: number;
  growth_t: number;
  log_tvl: number;
  log_age: number;
  capital_usd: number;
  gas_usd: number;
  total_cost_usd: number;
  expected_usd: number;
  net_usd: number;
  verdict: string;
  farm_steps: string[];
}

/** Everything the dashboard needs: the board, the fit, the odds and the economics. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  fit: FitReport;
  odds: OddsReport;
  economics: FarmEconomics;
  watchlist_size: number;
  board_size: number;
  pre_token_size: number;
  live_size: number;
  candidate_size: number;
  watchlist: string[];
  rows: RadarRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** The farm economics, stated once here and printed on the dashboard. */
export const ECONOMICS: FarmEconomics = {
  airdrop_share: 0.05,
  farmers: 10000,
  opportunity_rate: 0.05,
  plan_tx: 8,
  gas_usd: { ethereum: 5, solana: 0.1, arbitrum: 0.5, optimism: 0.5, base: 0.5, polygon: 0.5, zksync: 0.5, blast: 0.5, linea: 0.5, scroll: 0.5, mantle: 0.5, mode: 0.5 },
  gas_default_usd: 1,
};

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** FNV-1a, 32-bit: the deterministic split hash (no Math.random anywhere in the model). */
export function fnv1a(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The four fitted features: [1, ln TVL, signed-log seven-day change, ln age]. */
export function features(p: SnapshotProtocol, asOf: string): [number, number, number, number] {
  const age = ageDays(asOf, p.listed_at) ?? 365;
  const g = finite(p.change_7d, 0);
  const gt = Math.sign(g) * Math.log1p(Math.abs(g) / 10);
  return [1, Math.log(Math.max(p.tvl_usd, 1)), gt, Math.log(Math.max(age, 1))];
}

/** Solve A x = b by Gauss-Jordan with partial pivoting; A must be square and non-singular. */
export function solveLinear(aIn: number[][], bIn: number[]): number[] {
  const n = bIn.length;
  const m = aIn.map((row, i) => [...row, bIn[i]!]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[piv]![col]!)) piv = r;
    if (Math.abs(m[piv]![col]!) < 1e-12) throw new SnapshotError('the value fit is singular: the snapshot cannot fit this model');
    if (piv !== col) {
      const tmp = m[col]!;
      m[col] = m[piv]!;
      m[piv] = tmp;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / m[col]![col]!;
      for (let k = col; k <= n; k++) m[r]![k]! -= f * m[col]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** Ordinary least squares of y on X: returns the coefficients. */
export function ols(rows: SnapshotProtocol[], asOf: string, target: (p: SnapshotProtocol) => number): number[] {
  const xs = rows.map((p) => features(p, asOf));
  const ys = rows.map(target);
  const n = xs[0]!.length;
  const a: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b: number[] = new Array<number>(n).fill(0);
  for (let k = 0; k < xs.length; k++) {
    for (let i = 0; i < n; i++) {
      b[i]! += xs[k]![i]! * ys[k]!;
      for (let j = 0; j < n; j++) a[i]![j]! += xs[k]![i]! * xs[k]![j]!;
    }
  }
  return solveLinear(a, b);
}

/** The fitted log market cap of a protocol under coefficients `beta`. */
export function predictLog(beta: number[], p: SnapshotProtocol, asOf: string): number {
  const x = features(p, asOf);
  return beta[0]! + beta[1]! * x[1]! + beta[2]! * x[2]! + beta[3]! * x[3]!;
}

/** R-squared, mean absolute log error and Pearson r of predictions against log market caps. */
export function scoreFit(beta: number[], test: SnapshotProtocol[], asOf: string): { r2: number; mae_log: number; r: number } {
  const ys = test.map((p) => Math.log(p.mcap_usd!));
  const pr = test.map((p) => predictLog(beta, p, asOf));
  const ym = ys.reduce((s, v) => s + v, 0) / ys.length;
  const pm = pr.reduce((s, v) => s + v, 0) / pr.length;
  let ssTot = 0;
  let ssRes = 0;
  let cov = 0;
  let varPr = 0;
  let mae = 0;
  for (let i = 0; i < ys.length; i++) {
    ssTot += (ys[i]! - ym) ** 2;
    ssRes += (ys[i]! - pr[i]!) ** 2;
    cov += (ys[i]! - ym) * (pr[i]! - pm);
    varPr += (pr[i]! - pm) ** 2;
    mae += Math.abs(ys[i]! - pr[i]!);
  }
  const r2 = ssTot === 0 ? 0 : 1 - ssRes / ssTot;
  const r = ssTot === 0 || varPr === 0 ? 0 : cov / Math.sqrt(ssTot * varPr);
  return { r2, mae_log: mae / ys.length, r };
}

/** Whether a protocol records a token at all (a market cap, a CoinGecko id or a symbol). */
export function hasToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return !hasToken(p);
}

/** The age band a protocol's launch odds are read from. */
export function ageBand(asOf: string, p: SnapshotProtocol): string {
  const age = ageDays(asOf, p.listed_at);
  if (age === null) return 'unknown';
  if (age < 180) return '<180d';
  if (age < 365) return '<1y';
  if (age < 730) return '<2y';
  return '2y+';
}

/** The launch-odds tables, built from the snapshot's own record of which protocols launched. */
export function buildOdds(snapshot: Snapshot): OddsReport {
  const launched = snapshot.protocols.filter(hasToken).length;
  const globalRate = snapshot.protocols.length === 0 ? 0 : launched / snapshot.protocols.length;
  const byCategory: Record<string, { launched: number; total: number; rate: number }> = {};
  const byCatBand: Record<string, { launched: number; total: number }> = {};
  for (const p of snapshot.protocols) {
    const c = p.category ?? '(none)';
    const cat = byCategory[c] ?? { launched: 0, total: 0, rate: 0 };
    cat.total += 1;
    if (hasToken(p)) cat.launched += 1;
    byCategory[c] = cat;
    const key = `${c}${ageBand(snapshot.as_of, p)}`;
    const cell = byCatBand[key] ?? { launched: 0, total: 0 };
    cell.total += 1;
    if (hasToken(p)) cell.launched += 1;
    byCatBand[key] = cell;
  }
  for (const c of Object.keys(byCategory)) {
    const cat = byCategory[c]!;
    cat.rate = (cat.launched + 10 * globalRate) / (cat.total + 10);
  }
  return { global_rate: globalRate, prior_strength: 10, by_category: byCategory, by_cat_band: byCatBand };
}

/** A protocol's launch odds: its category-and-age peers' smoothed launch rate. */
export function launchOdds(p: SnapshotProtocol, asOf: string, odds: OddsReport): number {
  const c = p.category ?? '(none)';
  const parent = odds.by_category[c]?.rate ?? odds.global_rate;
  const key = `${c}${ageBand(asOf, p)}`;
  const cell = odds.by_cat_band[key];
  if (cell === undefined) return parent;
  return (cell.launched + odds.prior_strength * parent) / (cell.total + odds.prior_strength);
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** The exchange names the watchlist rule keeps off the board's launch radar. */
const EXCHANGES = ['binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini'];

/** The categories the watchlist rule keeps off the launch radar. */
const OFF_RADAR = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/**
 * Whether a protocol is a launch candidate: the watchlist's own rule, applied to every row.
 * An exchange, a bridge or staking wrapper, a versioned pool or an exchange's own product is
 * not a protocol waiting to launch a token, however large its TVL.
 */
export function isLaunchCandidate(p: SnapshotProtocol): boolean {
  if (p.category !== null && OFF_RADAR.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  const words = p.name.toLowerCase().split(/[^a-z0-9]+/);
  if (words.includes('wrapped') || words.includes('staked') || words.includes('staking')) return false;
  const lower = p.name.toLowerCase();
  if (EXCHANGES.some((e) => lower.startsWith(e))) return false;
  return true;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** What one transaction costs on a chain, in dollars (the dashboard states the table). */
export function gasPerTx(chain: string): number {
  return ECONOMICS.gas_usd[chain.toLowerCase()] ?? ECONOMICS.gas_default_usd;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** A dollar amount as the farm plan prints it: whole dollars above $100, cents below. */
export function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return abs >= 100 ? `${sign}$${Math.round(abs)}` : `${sign}$${abs.toFixed(2)}`;
}

/** The net-verdict word for a net dollar figure. */
export function verdictOf(net: number): string {
  if (net >= 25) return 'Favourable';
  if (net >= -25) return 'Marginal';
  return 'Unfavourable';
}

/**
 * One word for what a protocol does, from its category alone: the farm plan's shape. The checks run
 * most specific first, so 'Cross Chain Bridge' is a bridge and 'Liquid Staking' is a stake.
 */
export function groupOf(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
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
function actionFor(group: string, p: SnapshotProtocol, capital: number, chain: string): string {
  const name = p.name;
  switch (group) {
    case 'lend':
      return `Supply $${capital} of USDC to ${name} on ${chain} and keep the supply open.`;
    case 'dex':
      return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
    case 'bridge':
      return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
    case 'stake':
      return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
    case 'perp':
      return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
    case 'predict':
      return `Fund $${capital} and place one market position on ${name}.`;
    case 'curator':
      return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares.`;
    case 'stable':
      return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
    case 'rwa':
      return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
    case 'insure':
      return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
    case 'launch':
      return `Stake $${capital} through ${name} to qualify for its next launch allocation.`;
    case 'index':
      return `Buy $${capital} of the ${name} index token on ${chain} and hold it.`;
    case 'pay':
      return `Top up $${capital} in the ${name} app on ${chain} and make one payment through it.`;
    case 'nft':
      return `Use $${capital} to buy or list on the ${name} marketplace on ${chain}.`;
    case 'gov':
      return `Lock $${capital} with ${name} on ${chain} and cast one governance vote.`;
    case 'lock':
      return `Lock $${capital} of tokens with ${name} on ${chain} for the shortest term it offers.`;
    case 'synth':
      return `Mint $${capital} of the synthetic asset through ${name} on ${chain}.`;
    case 'rates':
      return `Open a $${capital} interest-rate position through ${name} on ${chain}.`;
    case 'cedefi':
      return `Deposit $${capital} into the ${name} CeDeFi vault on ${chain}.`;
    case 'card':
      return `Top up the ${name} card with $${capital} on ${chain} and spend once through it.`;
    case 'otc':
      return `Place a $${capital} order on the ${name} OTC desk on ${chain}.`;
    case 'privacy':
      return `Deposit $${capital} into the ${name} privacy pool on ${chain}.`;
    case 'ai':
      return `Pay $${capital} for compute through ${name} on ${chain} and run one agent job.`;
    case 'chain':
      return `Bridge $${capital} to ${name} and use one native app on the chain.`;
    case 'btc':
      return `Deposit $${capital} of BTC through ${name} on ${chain} and keep the receipt.`;
    case 'dor':
      return `Deposit $${capital} into the ${name} DOR vault on ${chain}.`;
    case 'reserve':
      return `Bond $${capital} through ${name} on ${chain} and hold the reserve asset.`;
    default:
      return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
  }
}

/** A second, different qualifying action, so the activity is not one transaction repeated. */
function secondActionFor(group: string, p: SnapshotProtocol): string {
  const name = p.name;
  switch (group) {
    case 'lend':
      return `Borrow $20 of USDC against the supply, then repay it within the week.`;
    case 'dex':
      return `Swap $20 of USDC through the pool once, using the protocol's own router.`;
    case 'bridge':
      return `Bridge $20 back to the chain you started from, so the round trip is on record.`;
    case 'stake':
      return `Vote once in the protocol's governance, or delegate the stake if no vote is open.`;
    case 'perp':
      return `Place one small limit order and leave it open for a day.`;
    case 'predict':
      return `Place a second $20 position in a different market on ${name}.`;
    case 'curator':
      return `Deposit $20 into a second vault on the same chain.`;
    case 'stable':
      return `Swap $20 of the stable asset for USDC on a decentralised exchange.`;
    case 'rwa':
      return `Add a second $20 tranche a week later, so the position grows in steps.`;
    case 'insure':
      return `Extend the cover by one week and read the claim terms once.`;
    case 'launch':
      return `Join one allowlist or snapshot check for the next launch.`;
    case 'index':
      return `Rebalance $20 between two index holdings.`;
    case 'pay':
      return `Make a second small payment through the app a week later.`;
    case 'nft':
      return `List one item, or place one bid, on the marketplace.`;
    case 'gov':
      return `Vote on a second proposal when one opens.`;
    case 'lock':
      return `Check the unlock schedule and note the earliest date.`;
    case 'synth':
      return `Burn $20 of the synthetic asset and mint it again, to show two-way use.`;
    case 'rates':
      return `Close half the rate position and open it again at the new rate.`;
    case 'cedefi':
      return `Withdraw $20 from the vault and redeposit it a week later.`;
    case 'card':
      return `Spend $20 through the card a second time.`;
    case 'otc':
      return `Place a second $20 order at a different price.`;
    case 'privacy':
      return `Withdraw $20 from the pool and deposit it again.`;
    case 'ai':
      return `Run a second small agent job with different inputs.`;
    case 'chain':
      return `Use a second native app on the chain with $20.`;
    case 'btc':
      return `Move $20 of BTC through a second deposit.`;
    case 'dor':
      return `Deposit $20 into a second DOR vault.`;
    case 'reserve':
      return `Bond a second $20 tranche a week later.`;
    default:
      return `Make one $20 swap through the protocol's own app.`;
  }
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The farm economics of one row: gas, opportunity cost, expected return, net and verdict. */
export interface FarmEconomicsRow {
  capital: number;
  gas: number;
  totalCost: number;
  expected: number;
  net: number;
  verdict: string;
  hold: number;
}

/** Work out a row's farm economics from its fitted value, odds and status. */
export function farmEconomicsFor(
  p: SnapshotProtocol,
  age: number | null,
  fitted: number,
  odds: number,
  implied: number,
): FarmEconomicsRow {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = ECONOMICS.plan_tx * gasPerTx(chain);
  const opp = (capital * ECONOMICS.opportunity_rate * hold) / 365;
  const totalCost = gas + opp;
  let expected: number;
  if (isPreToken(p) && isLaunchCandidate(p)) {
    expected = (implied * ECONOMICS.airdrop_share) / ECONOMICS.farmers;
  } else if (!isPreToken(p)) {
    expected = opp;
  } else {
    expected = 0;
  }
  const net = expected - totalCost;
  return { capital, gas, totalCost, expected, net, verdict: verdictOf(net), hold };
}

/**
 * A protocol's farm plan: seven steps, the first its net verdict with the numbers, the rest
 * concrete actions with a cost and a time. The plan is derived from the protocol's own record
 * (category, chains, TVL, age) and its farm economics, never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, fitted: number, odds: number, implied: number): FarmStep[] {
  const chain = chainOf(p);
  const econ = farmEconomicsFor(p, age, fitted, odds, implied);
  const group = groupOf(p);
  const costLine = `${money(econ.totalCost)} total (${money(econ.gas)} gas, ${money(econ.totalCost - econ.gas)} opportunity cost on $${econ.capital})`;
  let verdictText: string;
  if (isPreToken(p) && isLaunchCandidate(p)) {
    verdictText =
      `Net verdict: ${econ.verdict}. Expected airdrop ${money(econ.expected)} against ${money(econ.totalCost)} of farming cost over ${econ.hold} days, net ${econ.net >= 0 ? '+' : ''}${money(econ.net)} — assuming 5% of the token supply reaches about 10,000 farmers.`;
  } else if (!isPreToken(p)) {
    verdictText =
      `Net verdict: ${econ.verdict}. This protocol's token already trades, so there is no launch to farm; expected yield ${money(econ.expected)} at 5% a year on $${econ.capital} against ${money(econ.totalCost)} of cost over ${econ.hold} days, net ${econ.net >= 0 ? '+' : ''}${money(econ.net)}.`;
  } else {
    verdictText =
      `Net verdict: ${econ.verdict}. This protocol is not a launch candidate — an exchange, a bridge or a wrapped product — so no token launch is expected; farm it only if you already use it, against ${money(econ.totalCost)} of cost over ${econ.hold} days.`;
  }
  return [
    { text: verdictText, cost: costLine, time: `${econ.hold} days` },
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(group, p, econ.capital, chain),
      cost: `$${econ.capital} of capital and about $${gasPerTx(chain) >= 5 ? 5 : gasPerTx(chain) >= 1 ? 2 : 1} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(group, p),
      cost: `about $${gasPerTx(chain) >= 5 ? 5 : gasPerTx(chain) >= 1 ? 1 : 0.5} of gas and $20 moved`,
      time: '10 minutes',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: `about $${gasPerTx(chain) >= 5 ? 5 : gasPerTx(chain) >= 1 ? 1 : 0.5} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${econ.hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${econ.capital} stays in the position`,
      time: `${econ.hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes, then write the wallet, the dates and every transaction in a farm log with the exit you will use.`,
      cost: 'no fee to check, and never pay to claim',
      time: '15 minutes',
    },
  ];
}

/** The two held-out tests, then the full fit: the model's own report. */
export function fitModel(snapshot: Snapshot): { beta: number[]; report: FitReport } {
  const traded = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
  if (traded.length < 20) throw new SnapshotError(`only ${traded.length} traded protocols carry a market cap: the value model cannot be fitted`);
  const logMcap = (p: SnapshotProtocol): number => Math.log(p.mcap_usd!);
  const heldOut: HeldOutTest[] = [];
  for (const [label, bucket] of [
    ['A', 0],
    ['B', 1],
  ] as const) {
    const test = traded.filter((p) => fnv1a(p.slug) % 5 === bucket);
    const train = traded.filter((p) => fnv1a(p.slug) % 5 !== bucket);
    const beta = ols(train, snapshot.as_of, logMcap);
    const s = scoreFit(beta, test, snapshot.as_of);
    heldOut.push({ split: label, n_train: train.length, n_test: test.length, r2: round4(s.r2), mae_log: round4(s.mae_log), r: round4(s.r) });
  }
  const beta = ols(traded, snapshot.as_of, logMcap);
  const inSample = scoreFit(beta, traded, snapshot.as_of);
  const report: FitReport = {
    n_traded: traded.length,
    features: ['1', 'ln(tvl_usd)', 'sign(change_7d) * ln(1 + |change_7d| / 10)', 'ln(age_days)'],
    // Full precision, not rounded: the dashboard recomputes every fitted value from these
    // coefficients, and a rounded coefficient would move the recomputation off board.json.
    coefficients: beta,
    in_sample_r2: round4(inSample.r2),
    held_out: heldOut,
  };
  return { beta, report };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n: every protocol the snapshot holds. */
export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; fit: FitReport; odds: OddsReport } {
  const { beta, report: fit } = fitModel(snapshot);
  const odds = buildOdds(snapshot);
  const index = bySlug(snapshot.protocols);
  for (const slug of snapshot.watchlist) {
    if (!index.has(slug)) throw new SnapshotError(`the watchlist names ${slug}, which the snapshot does not carry`);
  }
  const scored = snapshot.protocols.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const fitted = Math.exp(predictLog(beta, p, snapshot.as_of));
    const oddsValue = isPreToken(p) ? launchOdds(p, snapshot.as_of, odds) : 1;
    const implied = isPreToken(p) ? Math.max(1, Math.round(fitted * oddsValue)) : Math.max(1, Math.round(p.mcap_usd!));
    return { p, age, fitted, oddsValue, implied };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const candidateOrder = scored
    .filter((s) => isPreToken(s.p) && isLaunchCandidate(s.p))
    .map((s) => s.p.slug);
  const radarRank = new Map(candidateOrder.map((slug, i) => [slug, i + 1]));
  const board: BoardRow[] = scored.map((s, i) => {
    const p = s.p;
    const fx = features(p, snapshot.as_of);
    const econ = farmEconomicsFor(p, s.age, s.fitted, s.oddsValue, s.implied);
    const steps = farmSteps(p, s.age, s.fitted, s.oddsValue, s.implied);
    return {
      rank: i + 1,
      radar_rank: radarRank.get(p.slug) ?? null,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: isPreToken(p) ? 'pre-token' : 'live',
      eligible: isLaunchCandidate(p),
      age_days: s.age,
      fitted_value_usd: Math.max(1, Math.round(s.fitted)),
      launch_odds: round4(s.oddsValue),
      implied_value_usd: s.implied,
      model: {
        // Full precision, not rounded: the dashboard recomputes the fitted value from these.
        growth_t: fx[2]!,
        log_tvl: fx[1]!,
        log_age: fx[3]!,
        fitted_value_usd: Math.max(1, Math.round(s.fitted)),
        launch_odds: round4(s.oddsValue),
        capital_usd: econ.capital,
        gas_usd: round4(econ.gas),
        total_cost_usd: round4(econ.totalCost),
        expected_usd: round4(econ.expected),
        net_usd: round4(econ.net),
        verdict: econ.verdict,
      },
      farm_steps: steps.map(stepText),
    };
  });
  return { board, fit, odds };
}

/** A board row's compact form for data.js, with the farm plan and model carried as data. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    radar_rank: row.radar_rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    token_status: row.token_status,
    eligible: row.eligible,
    fitted_value_usd: row.fitted_value_usd,
    launch_odds: row.launch_odds,
    implied_value_usd: row.implied_value_usd,
    growth_t: row.model.growth_t,
    log_tvl: row.model.log_tvl,
    log_age: row.model.log_age,
    capital_usd: row.model.capital_usd,
    gas_usd: row.model.gas_usd,
    total_cost_usd: row.model.total_cost_usd,
    expected_usd: row.model.expected_usd,
    net_usd: row.model.net_usd,
    verdict: row.model.verdict,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { board, fit, odds } = buildBoard(snapshot);
  const pre = board.filter((r) => r.token_status === 'pre-token').length;
  const live = board.length - pre;
  const candidates = board.filter((r) => r.radar_rank !== null).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    fit,
    odds,
    economics: ECONOMICS,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    pre_token_size: pre,
    live_size: live,
    candidate_size: candidates,
    watchlist: snapshot.watchlist,
    rows: board.map(radarRow),
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100..4000`;
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (slugs.size !== board.length) return 'the board repeats a slug';
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (r.token_status === 'pre-token' && r.eligible && r.radar_rank === null) return `${r.slug} is an eligible pre-token row with no radar rank`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
