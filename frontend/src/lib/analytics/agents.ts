import { parseIso } from "./range";
import {
  DOW_FACTOR,
  between,
  partition,
  rng,
  seriesFor,
  totalsOf,
} from "./mock";
import type { ResolvedRange } from "./types";

/**
 * AGENT PERFORMANCE vs TARGET — prototype data.
 *
 * Split out of `mock.ts` because it answers a different question: that file
 * simulates the BUSINESS (a market-day), this one attributes it to PEOPLE and
 * puts a quota next to each of them.
 *
 * The contract with the rest of the dashboard: ACTUALS here are a partition of
 * the same daily totals `mock.ts` already produced, so the agent page can never
 * disagree with Reports about how many orders were confirmed. Only the TARGETS
 * are new information.
 *
 * WIRING TO THE API: `agentDailyPerformance` becomes
 * `GET /admin/reports/agents?from&to&countries` returning `AgentDayRow[]`, with
 * the targets read from the agents' actual quota rows. The two rollups and the
 * whole page below them stay exactly as they are.
 */

export type Team = "Maghreb" | "Gulf" | "Levant";
export type Seniority = "Junior" | "Senior" | "Lead";

export interface Agent {
  id: string;
  name: string;
  team: Team;
  seniority: Seniority;
  /** Share of the desk's workload. CAPACITY, not performance. */
  weight: number;
  /**
   * How demanding this agent's quota is relative to their share of volume.
   * >1 is a stretch target, <1 a ramp-up. Deliberately separate from `weight`
   * so the page can tell "handled less" apart from "was asked for more" —
   * which is the entire point of a target board.
   */
  targetFactor: number;
  /**
   * Conversion skill relative to the desk average: how many of the calls they
   * answer end in a confirmation.
   *
   * Without this, confirmations were purely proportional to `weight`, so
   * attainment collapsed to exactly `1 / targetFactor`. Every junior topped the
   * board every window and every lead sat at the bottom, in a fixed order no
   * filter could change. Attainment is now `skill / targetFactor`, which is the
   * thing a target board is actually for.
   */
  skill: number;
  /** Consistency: low = streaky day to day, high = metronome. */
  consistency: number;
}

export const AGENTS: Agent[] = [
  { id: "AG-01", name: "Yasmine Berrada", team: "Maghreb", seniority: "Lead", weight: 1.25, targetFactor: 1.12, skill: 1.24, consistency: 0.9 },
  { id: "AG-02", name: "Omar Al-Fahad", team: "Gulf", seniority: "Lead", weight: 1.18, targetFactor: 1.1, skill: 1.12, consistency: 0.86 },
  { id: "AG-03", name: "Salma Toumi", team: "Levant", seniority: "Senior", weight: 1.05, targetFactor: 1.02, skill: 1.08, consistency: 0.78 },
  { id: "AG-04", name: "Karim Haddad", team: "Gulf", seniority: "Senior", weight: 1.0, targetFactor: 1.0, skill: 0.92, consistency: 0.72 },
  { id: "AG-05", name: "Nour El-Sayed", team: "Maghreb", seniority: "Senior", weight: 0.98, targetFactor: 0.98, skill: 1.05, consistency: 0.81 },
  { id: "AG-06", name: "Rania Kettani", team: "Maghreb", seniority: "Senior", weight: 0.95, targetFactor: 1.05, skill: 0.86, consistency: 0.68 },
  { id: "AG-07", name: "Bilal Cherkaoui", team: "Levant", seniority: "Junior", weight: 0.82, targetFactor: 0.88, skill: 0.9, consistency: 0.6 },
  { id: "AG-08", name: "Hiba Mansour", team: "Gulf", seniority: "Senior", weight: 0.9, targetFactor: 0.96, skill: 1.0, consistency: 0.74 },
  { id: "AG-09", name: "Ayoub Zerouali", team: "Maghreb", seniority: "Junior", weight: 0.74, targetFactor: 0.85, skill: 0.72, consistency: 0.55 },
  { id: "AG-10", name: "Lina Darwish", team: "Levant", seniority: "Junior", weight: 0.7, targetFactor: 0.82, skill: 0.8, consistency: 0.58 },
  { id: "AG-11", name: "Tarek Ben Ali", team: "Maghreb", seniority: "Senior", weight: 0.92, targetFactor: 1.0, skill: 0.95, consistency: 0.7 },
  { id: "AG-12", name: "Amina Zahra", team: "Gulf", seniority: "Junior", weight: 0.78, targetFactor: 0.86, skill: 0.78, consistency: 0.63 },
];

export const TEAMS: Team[] = ["Maghreb", "Gulf", "Levant"];
export const SENIORITIES: Seniority[] = ["Lead", "Senior", "Junior"];

/** Which markets each desk actually answers the phone for. */
const TEAM_MARKETS: Record<Team, string[]> = {
  Maghreb: ["MA", "DZ", "TN", "EG"],
  Gulf: ["SA", "AE", "KW", "QA", "OM", "BH"],
  Levant: ["JO", "IQ"],
};

/**
 * Agents whose desk covers at least one selected market.
 *
 * Filtering to Saudi and then listing the Maghreb desk at 0% of target would be
 * a defect report waiting to happen: those agents never take Saudi calls, so
 * they are not under-performing, they are out of scope. Falls back to the whole
 * roster rather than to an empty page if a selection covers no desk.
 */
export function agentsForMarkets(countries: string[]): Agent[] {
  if (countries.length === 0) return AGENTS;
  const set = new Set(countries);
  const inScope = AGENTS.filter((a) => TEAM_MARKETS[a.team].some((c) => set.has(c)));
  return inScope.length > 0 ? inScope : AGENTS;
}

/** One agent's one day — the atom of the Agent performance page. */
export interface AgentDayRow {
  date: string;
  agentId: string;
  agent: string;
  team: Team;
  seniority: Seniority;
  calls: number;
  answered: number;
  confirmed: number;
  /** This agent's quota for THIS day. */
  targetConfirmed: number;
  revenue: number;
  targetRevenue: number;
  talkMinutes: number;
  /** Share of calls picked up inside the promised window. */
  sla: number;
}

/** Mean weekday factor, so a day's plan is expressed relative to an average day. */
const DOW_MEAN = DOW_FACTOR.reduce((a, b) => a + b, 0) / DOW_FACTOR.length;

/**
 * Split `total` across buckets proportionally to `caps * rates`, never letting
 * a bucket exceed its cap.
 *
 * The cap is what makes this different from `partition`: answered calls cannot
 * exceed dialled calls, and confirmations cannot exceed answered calls. A plain
 * proportional split produces rows like "412 answered of 380 dialled" — the
 * kind of impossible number that ends a demo.
 */
function rescaleWithin(caps: number[], total: number, rates: number[]): number[] {
  const raw = caps.map((c, i) => c * rates[i]);
  const rawSum = raw.reduce((a, b) => a + b, 0);
  const scale = rawSum > 0 ? total / rawSum : 0;
  const out = raw.map((v, i) => Math.min(caps[i], Math.round(v * scale)));

  // Rounding and clamping both shed a little; hand the remainder to whichever
  // bucket still has headroom, most first, so the column still totals right.
  let drift = Math.round(total) - out.reduce((a, b) => a + b, 0);
  if (drift !== 0) {
    const order = out
      .map((_, i) => i)
      .sort((a, b) => caps[b] - out[b] - (caps[a] - out[a]));
    for (const i of order) {
      if (drift === 0) break;
      const room = drift > 0 ? caps[i] - out[i] : out[i];
      const step = Math.sign(drift) * Math.min(Math.abs(drift), room);
      out[i] += step;
      drift -= step;
    }
  }
  return out;
}

/**
 * One row per (agent, day) across the window.
 *
 * TARGETS come from a smooth plan — the window's average day, shaped only by
 * the weekday demand curve — and NOT from the day's own result. A quota that
 * moves with what actually happened can never be missed, and a target board
 * where nobody is ever under target is decoration.
 */
export function agentDailyPerformance(countries: string[], range: ResolvedRange): AgentDayRow[] {
  const roster = agentsForMarkets(countries);
  const days = seriesFor(countries, range.days);
  const window = totalsOf(days);
  const dayCount = Math.max(1, range.days.length);

  const shareSum = roster.reduce((sum, a) => sum + a.weight, 0) || 1;
  const planConfirmed = window.confirmed / dayCount;
  const planRevenue = window.revenue / dayCount;

  const out: AgentDayRow[] = [];

  for (const day of days) {
    const planFactor = DOW_FACTOR[parseIso(day.date).getDay()] / DOW_MEAN;

    // Per-agent draw for this day, damped by consistency: a Lead varies by a
    // few percent, a junior swings.
    const draws = roster.map((agent) => {
      const r = rng("agentday|" + agent.id + "|" + day.date);
      const spread = 0.42 * (1 - agent.consistency);
      return { agent, weight: agent.weight * between(r, 1 - spread, 1 + spread), r };
    });

    const calls = partition(day.calls, draws.map((d) => d.weight));
    const answered = rescaleWithin(calls, day.answered, draws.map((d) => between(d.r, 0.7, 0.94)));
    // Conversion belongs to the AGENT, not to a fresh coin flip per row: over a
    // 30-day window a random rate averages out and every agent lands back on
    // their share of volume, which is what made the board a fixed ranking.
    const confirmed = rescaleWithin(
      answered,
      day.confirmed,
      draws.map((d) => d.agent.skill * between(d.r, 0.85, 1.15)),
    );
    // Revenue and talk time follow the outcome they belong to, not the roster
    // weight: an agent who confirmed nothing today booked no revenue.
    const revenue = partition(day.revenue, confirmed.map((c) => Math.max(c, 0.001)));
    const talk = partition(day.talkMinutes, answered.map((a) => Math.max(a, 0.001)));

    draws.forEach((d, i) => {
      const share = d.agent.weight / shareSum;
      const plan = planConfirmed * planFactor * share * d.agent.targetFactor;
      out.push({
        date: day.date,
        agentId: d.agent.id,
        agent: d.agent.name,
        team: d.agent.team,
        seniority: d.agent.seniority,
        calls: calls[i],
        answered: answered[i],
        confirmed: confirmed[i],
        targetConfirmed: Math.max(1, Math.round(plan)),
        revenue: revenue[i],
        targetRevenue: Math.round(planRevenue * planFactor * share * d.agent.targetFactor),
        talkMinutes: talk[i],
        sla: Math.min(0.99, between(d.r, 0.68, 0.9) + d.agent.consistency * 0.08),
      });
    });
  }

  return out;
}

/** An agent's whole window: their rows summed, plus the rates the page ranks on. */
export interface AgentTotalRow {
  agentId: string;
  agent: string;
  team: Team;
  seniority: Seniority;
  days: number;
  calls: number;
  answered: number;
  confirmed: number;
  targetConfirmed: number;
  revenue: number;
  targetRevenue: number;
  talkMinutes: number;
  sla: number;
  /** Days in the window on which the agent hit or beat their quota. */
  daysOnTarget: number;
}

export function rollupByAgent(rows: AgentDayRow[]): AgentTotalRow[] {
  const map = new Map<string, AgentTotalRow>();
  for (const r of rows) {
    let acc = map.get(r.agentId);
    if (!acc) {
      acc = {
        agentId: r.agentId,
        agent: r.agent,
        team: r.team,
        seniority: r.seniority,
        days: 0,
        calls: 0,
        answered: 0,
        confirmed: 0,
        targetConfirmed: 0,
        revenue: 0,
        targetRevenue: 0,
        talkMinutes: 0,
        sla: 0,
        daysOnTarget: 0,
      };
      map.set(r.agentId, acc);
    }
    acc.days += 1;
    acc.calls += r.calls;
    acc.answered += r.answered;
    acc.confirmed += r.confirmed;
    acc.targetConfirmed += r.targetConfirmed;
    acc.revenue += r.revenue;
    acc.targetRevenue += r.targetRevenue;
    acc.talkMinutes += r.talkMinutes;
    // Summed here and averaged below. An SLA is a RATE: adding thirty of them
    // gives 2,400%, which is the classic way a scorecard column goes wrong.
    acc.sla += r.sla;
    if (r.confirmed >= r.targetConfirmed) acc.daysOnTarget += 1;
  }
  return [...map.values()]
    .map((a) => ({ ...a, sla: a.days > 0 ? a.sla / a.days : 0 }))
    .sort((a, b) => b.confirmed - a.confirmed);
}

/** One row per day: the whole desk's numbers for that date. */
export interface DateTotalRow {
  date: string;
  agents: number;
  calls: number;
  answered: number;
  confirmed: number;
  targetConfirmed: number;
  revenue: number;
  targetRevenue: number;
  talkMinutes: number;
  /** How many agents hit quota that day. */
  agentsOnTarget: number;
}

export function rollupByDate(rows: AgentDayRow[]): DateTotalRow[] {
  const map = new Map<string, DateTotalRow>();
  for (const r of rows) {
    let acc = map.get(r.date);
    if (!acc) {
      acc = {
        date: r.date,
        agents: 0,
        calls: 0,
        answered: 0,
        confirmed: 0,
        targetConfirmed: 0,
        revenue: 0,
        targetRevenue: 0,
        talkMinutes: 0,
        agentsOnTarget: 0,
      };
      map.set(r.date, acc);
    }
    acc.agents += 1;
    acc.calls += r.calls;
    acc.answered += r.answered;
    acc.confirmed += r.confirmed;
    acc.targetConfirmed += r.targetConfirmed;
    acc.revenue += r.revenue;
    acc.targetRevenue += r.targetRevenue;
    acc.talkMinutes += r.talkMinutes;
    if (r.confirmed >= r.targetConfirmed) acc.agentsOnTarget += 1;
  }
  // Newest first: a target board is read from today backwards.
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Attainment bands, shared by the filter, the pills and the KPI cards. */
export type Band = "over" | "on" | "near" | "under";

export const BAND_LABEL: Record<Band, string> = {
  over: "Over target (110%+)",
  on: "On target (100–110%)",
  near: "Near miss (85–100%)",
  under: "Under target (<85%)",
};

/**
 * One place that turns an attainment ratio into a band.
 *
 * Every pill, filter and card reads from here rather than re-testing the
 * numbers locally — three copies of `>= 1.1` is three places for the board to
 * disagree with itself about who made quota.
 */
export function bandOf(attainment: number): Band {
  if (attainment >= 1.1) return "over";
  if (attainment >= 1) return "on";
  if (attainment >= 0.85) return "near";
  return "under";
}
