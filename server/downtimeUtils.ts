import type { Database as DatabaseType } from 'better-sqlite3';

export type OperativeTier = 'reprobate' | 'auric' | 'exemplar';

export interface DowntimeAllowance {
  tier: OperativeTier;
  intBonus: number;
  wpBonus: number;
  felBonus: number;
  dailyNarrative: number;
  dailyDowntime: number;
  cycleDowntime: number;
  dailySocial: number;
  cycleSocial: number;
  reprobateTrainActions: number;
}

export function getOperativeTierFromEliteAdvances(rawEliteAdvances: unknown): OperativeTier {
  let list: string[] = [];
  if (Array.isArray(rawEliteAdvances)) {
    list = rawEliteAdvances.map((v) => String(v || ''));
  } else if (typeof rawEliteAdvances === 'string' && rawEliteAdvances.trim()) {
    try {
      const parsed = JSON.parse(rawEliteAdvances);
      if (Array.isArray(parsed)) list = parsed.map((v) => String(v || ''));
    } catch {
      list = [rawEliteAdvances];
    }
  }
  const joined = list.join(' ').toLowerCase();
  if (joined.includes('exemplar')) return 'exemplar';
  if (joined.includes('auric')) return 'auric';
  return 'reprobate';
}

/**
 * Passion's 2.5E Work Programs (Narrative & Downtime Actions):
 * - Daily Narrative Actions = min(5, floor((IntB + WPB) / 2))
 * - Reprobate-Class: dailyDowntime = max(1, dailyNarrative - 2), plus 2 self-directed Train actions/cycle (1 Physical, 1 Mental)
 * - Auric- & Exemplar-Class: dailyDowntime = max(1, dailyNarrative - 1)
 * - Narrative Cycle = 5 consecutive days => cycleDowntime = dailyDowntime * 5
 * - Daily Social Narrative Actions = clamp(1..3, (WPB + FelB) / 4) (Reprobate rounds down, Auric/Exemplar rounds normally)
 */
export function computeDowntimeAllowance(db: DatabaseType, characterId: number): DowntimeAllowance {
  const charRow = db.prepare(`SELECT elite_advances FROM characters WHERE id = ?`).get(characterId) as
    | { elite_advances?: string | null }
    | undefined;
  const tier = getOperativeTierFromEliteAdvances(charRow?.elite_advances);

  const statRows = db.prepare(`
    SELECT abbrev, total, unnatural, bonus
    FROM characteristics
    WHERE character_id = ? AND abbrev IN ('Int', 'INT', 'WP', 'Fel', 'FEL')
  `).all(characterId) as Array<{ abbrev: string; total?: number; unnatural?: number; bonus?: number }>;

  const getBonus = (key: string): number => {
    const row = statRows.find((r) => r.abbrev.toLowerCase() === key.toLowerCase());
    if (!row) return 3; // Sensible fallback if stats not initialized
    if (typeof row.bonus === 'number' && Number.isFinite(row.bonus) && row.bonus > 0) {
      return row.bonus;
    }
    const baseB = Math.floor((Number(row.total ?? 30) || 0) / 10);
    const unnat = Number(row.unnatural ?? 0) || 0;
    return Math.max(0, baseB + unnat);
  };

  const intBonus = getBonus('Int');
  const wpBonus = getBonus('WP');
  const felBonus = getBonus('Fel');

  const dailyNarrative = Math.min(5, Math.max(1, Math.ceil((intBonus + wpBonus) / 2)));
  const isReprobate = tier === 'reprobate';
  const dailyDowntime = Math.max(1, dailyNarrative - (isReprobate ? 2 : 1));
  const cycleDowntime = dailyDowntime * 5;

  const rawSocial = (wpBonus + felBonus) / 4;
  // Standard DH2e rounds up on divisions; Reprobate-Class explicitly rounds down for Social Actions
  const dailySocial = Math.max(1, Math.min(3, isReprobate ? Math.floor(rawSocial) : Math.ceil(rawSocial)));
  const cycleSocial = dailySocial * 5;
  const reprobateTrainActions = isReprobate ? 2 : 0;

  return {
    tier,
    intBonus,
    wpBonus,
    felBonus,
    dailyNarrative,
    dailyDowntime,
    cycleDowntime,
    dailySocial,
    cycleSocial,
    reprobateTrainActions,
  };
}
