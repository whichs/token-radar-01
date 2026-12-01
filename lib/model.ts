// The token radar's model, radar-2: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds the
// early radar: pre-token protocols below the watchlist floor, by TVL. A protocol is pre-token when its
// record carries no token (no market cap, no CoinGecko id, no symbol); the snapshot's live-token
// protocols are kept apart and shown with the market's own values, never mixed into the ranking.
//
// Implied value follows only from the snapshot's own figures, and no protocol name is ever
// special-cased: the same function scores every row.
//
//   base       = tvl_usd x BASE_MULTIPLE
//   growth     = a signed log of change_7d, so one wild week cannot swamp the board:
//                t = sign(g) x ln(1 + |g| / 10), growthMult = clamp(1 + 0.25 x t, 0.4, 2.2)
//   maturity   = 0.5 + 0.5 x ln(1 + age / 30) / ln(1 + 1825 / 30), age unknown: 365 days
//                (age is how long the protocol has run with no token; the log keeps the full
//                five-year range in play instead of flattening everything past three years)
//   breadth    = 1 + 0.04 x min(chains - 1, 5): a protocol live on more chains reaches more users
//   implied    = max(1, round(base x growthMult x maturityMult x breadthMult))
//
// Why these shapes: the snapshot's seven-day growth runs from -73% to +4,448%, so a linear clamp
// hands the whole board to one outlier week. The log keeps a +4,448% week meaningful (about 2.2x)
// without letting it outrank a protocol fifty times its size. Age runs from 2 days to 1,845, so a
// log age still separates a five-year survivor from a three-month newcomer. Chain count is the only
// reach signal the snapshot carries, and it is worth a little, not a lot.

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

/** The model's constants, as the dashboard states them and the page recomputes them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_divisor: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_scale_days: number;
  maturity_cap_days: number;
  unknown_age_days: number;
  breadth_step: number;
  breadth_cap_chains: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.2,
  growth_weight: 0.25,
  growth_divisor: 10,
  growth_floor: 0.4,
  growth_cap: 2.2,
  maturity_floor: 0.5,
  maturity_range: 0.5,
  maturity_scale_days: 30,
  maturity_cap_days: 1825,
  unknown_age_days: 365,
  breadth_step: 0.04,
  breadth_cap_chains: 5,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 200;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans derived in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  watchlist: string[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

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

/** The four multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const growthPct = finite(protocol.change_7d, 0);
  // Signed log: ln(1 + |g| / 10) is 0.69 at +10%, 2.40 at +100%, 6.10 at +4,448%.
  const t = Math.sign(growthPct) * Math.log1p(Math.abs(growthPct) / model.growth_divisor);
  const growthMult = Math.min(model.growth_cap, Math.max(model.growth_floor, 1 + model.growth_weight * t));
  const ageForModel = age ?? model.unknown_age_days;
  const clampedAge = Math.min(Math.max(ageForModel, 0), model.maturity_cap_days);
  const maturityMult =
    model.maturity_floor +
    model.maturity_range *
      (Math.log1p(clampedAge / model.maturity_scale_days) / Math.log1p(model.maturity_cap_days / model.maturity_scale_days));
  const breadthMult = 1 + model.breadth_step * Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_cap_chains);
  const base = protocol.tvl_usd * model.base_multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * breadthMult));
  return { implied, growthPct, growthMult, maturityMult, breadthMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a
  // replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const { implied, growthPct, growthMult, maturityMult, breadthMult, age } = impliedValue(p, snapshot.as_of, model);
    return { p, implied, growthPct, growthMult, maturityMult, breadthMult, age };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: model.base_multiple,
      growth_pct: round4(s.growthPct),
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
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

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of
 * names: one wallet, one main position, one different second action, a weekly habit, a hold, a
 * points check, and a log with an exit plan.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const group = groupOf(p);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(group, p, capital, chain),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(group, p),
      cost: 'about $2 of gas and $20 moved',
      time: '10 minutes',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log, with the exit you will use to unwind the position.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan derived in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    watchlist: snapshot.watchlist,
    rows: board.map(radarRow),
    live,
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
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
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
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
