/**
 * Shared normalization & stacking for character traits/features.
 * - Rejoins split "Tested on Terra" fragments into a single Feature (type: 'ability')
 * - Reclassifies known non-trait Features out of Traits
 * - Stacks ALL "Not Quite Human" / "Not Quite Human (X)" entries into ONE summed "Not Quite Human (N)" trait
 */

const FEATURE_NAMES_TO_RECLASSIFY = new Set([
  'tested on terra',
  'prepared contingency',
  'independent execution',
  'hive acclimation',
  'war without fronts',
  'psycho-indoctrination trauma',
  'expendable attachment',
  'presumption of fault',
  'outstanding debt',
]);

export const NOT_QUITE_HUMAN_DESCRIPTION =
  'The character suffers a –10 penalty to all Fellowship-based tests when dealing with humans, imposes the same penalty on humans who interact with him, and increases the Difficulty of all Scrutiny tests made by humans against him by one level. These penalties may be reduced or removed when dealing with individuals or groups who have become familiar with or who trust him, for whatever reason (at GM discretion). Note as Not Quite Human increases, the character becomes progressively more difficult for baseline humans to intuitively understand and relate to, even when outwardly composed.';

export function normalizeCharacterTraits(rawList: any[]): { traits: any[]; changed: boolean } {
  if (!Array.isArray(rawList)) return { traits: [], changed: false };

  let changed = false;
  const cleaned: any[] = [];
  let nqhTotal = 0;
  let nqhDesc = '';
  const nqhSources: string[] = [];
  let hasTestedOnTerra = false;

  for (const rawItem of rawList) {
    const item = typeof rawItem === 'string' ? { name: rawItem, description: '' } : { ...rawItem };
    const rawName = String(item.name || '').trim();
    if (!rawName) continue;
    const lower = rawName.toLowerCase();

    // Drop orphaned split fragment of Tested on Terra
    if (lower.startsWith('he also gains the sanctioned trait')) {
      changed = true;
      continue;
    }

    // Normalize Tested on Terra into a single Feature (type: 'ability')
    if (lower.startsWith('tested on terra')) {
      if (!hasTestedOnTerra) {
        hasTestedOnTerra = true;
        const fullDesc =
          'If the character takes the Psyker elite advance during character creation, he also gains the Sanctioned trait (see page 138 of Dark Heresy core rulebook).';
        if (rawName !== 'Tested on Terra' || item.type !== 'ability' || item.description !== fullDesc) {
          changed = true;
        }
        cleaned.push({
          name: 'Tested on Terra',
          description: fullDesc,
          type: 'ability',
          source: item.source || 'Background: Adeptus Astra Telepathica',
        });
      } else {
        changed = true;
      }
      continue;
    }

    // Stack & normalize Not Quite Human -> "Not Quite Human (N)" in Traits
    const nqhMatch = rawName.match(/^not\s+quite\s+human(?:\s*\(\+?(\d+)\))?$/i);
    if (nqhMatch) {
      const count = nqhMatch[1] ? Math.max(1, parseInt(nqhMatch[1], 10)) : 1;
      nqhTotal += count;
      if (item.source && !nqhSources.includes(String(item.source))) {
        nqhSources.push(String(item.source));
      }
      const descStr = String(item.description || '').trim();
      // Ignore & auto-replace the old inverted Scrutiny placeholder so existing DB rows get Passion's verbatim 2.5E text
      const isLegacyInvertedDesc = /gain a \+10(?: bonus per rank)? to scrutiny/i.test(descStr);
      if (isLegacyInvertedDesc) {
        changed = true;
      } else if (descStr.length > nqhDesc.length) {
        nqhDesc = descStr;
      }
      if (!nqhMatch[1] || rawName.includes('+') || item.type === 'ability' || item.type === 'feature') changed = true;
      continue;
    }

    // Reclassify known custom/background features out of Traits into Features (type: 'ability')
    if (item.type !== 'ability' && item.type !== 'feature' && item.type !== 'divination' && FEATURE_NAMES_TO_RECLASSIFY.has(lower)) {
      item.type = 'ability';
      changed = true;
    }

    cleaned.push(item);
  }

  if (nqhTotal > 0) {
    const origNqhCount = rawList.filter((x: any) =>
      /^not\s+quite\s+human(?:\s*\(\+?(\d+)\))?$/i.test(String(typeof x === 'string' ? x : x?.name || '').trim())
    ).length;
    if (origNqhCount > 1 || !nqhDesc) changed = true;
    cleaned.unshift({
      name: `Not Quite Human (${nqhTotal})`,
      description: nqhDesc || NOT_QUITE_HUMAN_DESCRIPTION,
      ...(nqhSources.length > 0 ? { source: nqhSources.join(', ') } : {}),
    });
  }

  return { traits: cleaned, changed };
}
