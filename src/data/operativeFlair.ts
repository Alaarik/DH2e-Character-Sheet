/**
 * Inquisitorial Task Force G-1289 Operative Class Flair Resolver.
 * Automatically derives a character's visual flair tier from their Elite Advances:
 *   1. Exemplar-Class Operative (highest — Martial or Investigative Competency)
 *   2. Auric-Class Operative
 *   3. Reprobate-Class Operative (default baseline for all G-1289 operatives)
 */

export type OperativeClassTier = 'reprobate' | 'auric' | 'exemplar';

export interface OperativeFlairInfo {
  tier: OperativeClassTier;
  title: string;
  shortTitle: string;
  competency: 'Martial' | 'Investigative' | null;
  clearance: string;
  className: string;       // e.g. 'op-flair--exemplar'
  accentColor: string;
  secondaryColor: string;
}

export function resolveOperativeFlair(
  eliteAdvances?: string[] | null,
  traits?: { name?: string }[] | string[] | null
): OperativeFlairInfo {
  const entries: string[] = [
    ...(Array.isArray(eliteAdvances) ? eliteAdvances : []),
    ...(Array.isArray(traits)
      ? traits.map(t => (typeof t === 'string' ? t : t?.name || ''))
      : []),
  ]
    .map(s => String(s || '').trim())
    .filter(Boolean);

  // Highest rank takes precedence: Exemplar > Auric > Reprobate
  // Anchored so companion talents or free-text mentions (e.g. "Auric-Class Operative Companion") never false-match
  const exemplarEntry = entries.find(e => /^exemplar[\s-]*class\s+operative(?:\s*\(|$)/i.test(e));
  if (exemplarEntry) {
    const competency: 'Martial' | 'Investigative' | null = /martial/i.test(exemplarEntry)
      ? 'Martial'
      : /investigative/i.test(exemplarEntry)
        ? 'Investigative'
        : null;
    return {
      tier: 'exemplar',
      title: 'Exemplar-Class Operative',
      shortTitle: 'Exemplar-Class',
      competency,
      clearance: competency
        ? `INQUISITORIAL SANCTION · ${competency.toUpperCase()} COMPETENCY`
        : 'INQUISITORIAL SANCTION · CRITICAL CLEARANCE',
      className: 'op-flair--exemplar',
      accentColor: '#f59e0b',
      secondaryColor: '#dc2626',
    };
  }

  const auricEntry = entries.find(e => /^auric[\s-]*class\s+operative(?:\s*\(|$)/i.test(e));
  if (auricEntry) {
    return {
      tier: 'auric',
      title: 'Auric-Class Operative',
      shortTitle: 'Auric-Class',
      competency: null,
      clearance: 'ABSOLUTION EARNED · G-1289 SUBDECK',
      className: 'op-flair--auric',
      accentColor: '#fbbf24',
      secondaryColor: '#b45309',
    };
  }

  return {
    tier: 'reprobate',
    title: 'Reprobate-Class Operative',
    shortTitle: 'Reprobate-Class',
    competency: null,
    clearance: 'PENAL COMMUTATION · G-1289 PANOPTICON',
    className: 'op-flair--reprobate',
    accentColor: '#d97706',
    secondaryColor: '#64748b',
  };
}
