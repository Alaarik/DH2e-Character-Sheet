/**
 * Shared normalization & stacking for character traits/features.
 * - Rejoins split "Tested on Terra" fragments into a single Feature (type: 'ability')
 * - Reclassifies known non-trait Features out of Traits
 * - Stacks ALL "Not Quite Human" / "Not Quite Human (X)" entries into ONE summed "Not Quite Human (N)" trait
 * - Ensures every Character Sheet always has the 7 mandatory Inquisitorial Task Force G-1289 chargen Features
 */

export const MANDATORY_REGIMENT_FEATURES: { name: string; description: string; source: string }[] = [
  {
    name: 'Prepared Contingency',
    description:
      "Once per encounter, when a commander or subordinate fails a test against an anticipated danger or complication, he may re-roll it at –10, at the GM's discretion.",
    source: 'Inquisitorial Task Force G-1289',
  },
  {
    name: 'Independent Execution',
    description:
      "Before each Mission, or whenever an element is detached, a commander may assign its subordinate leader a declared objective. While pursuing it beyond the commander's immediate supervision, that leader may once per encounter re-roll a failed skill test made directly in pursuit of it at –10. Increase the Difficulty of tests made to coordinate his element with another independently operating regimental element by one step.",
    source: 'Inquisitorial Task Force G-1289',
  },
  {
    name: 'Hive Acclimation',
    description:
      'Gain a +10 bonus to Navigate (Surface) tests made within hive environments. This bonus is not cumulative with Home World bonuses applying to the same tests.',
    source: 'Inquisitorial Task Force G-1289',
  },
  {
    name: 'War Without Fronts',
    description:
      "While operating as part of a detached minor formation beyond the immediate support of G-1289's main body, gain +10 to Awareness, Stealth, and Tech-Use (Demolitions) tests. This benefit does not apply while holding a fixed position or fighting as part of a conventional battle line.",
    source: 'Inquisitorial Task Force G-1289',
  },
  {
    name: 'Expendable Attachment',
    description:
      'Each Mission assigned by the Task Force includes one additional General Order requiring the formation to precede, screen, draw fire for, clear a route for, test enemy defences for, or otherwise assume disproportionate danger on behalf of the supported force. This General Order grants no additional reward.',
    source: 'Inquisitorial Task Force G-1289',
  },
  {
    name: 'Presumption of Fault',
    description:
      'Increase the Debriefing Intensity of each Mission by one step, to a maximum of Thorough.',
    source: 'Inquisitorial Task Force G-1289',
  },
  {
    name: 'Outstanding Debt',
    description:
      'Each Mission in which House von Vitriol can reasonably intervene includes one additional Secondary Objective serving its interests. Before the Mission begins, a representative may make an Opposed Influence test against the patron during an appropriate social scene to have the objective waived, deferred, or renegotiated. On a failure, it remains; refusing it or knowingly allowing it to fail provokes an appropriate political consequence.',
    source: 'Inquisitorial Task Force G-1289',
  },
];

const MANDATORY_FEATURE_MAP = new Map(
  MANDATORY_REGIMENT_FEATURES.map(f => [f.name.toLowerCase(), f])
);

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
  const list = Array.isArray(rawList) ? rawList : [];

  let changed = !Array.isArray(rawList);
  const cleaned: any[] = [];
  let nqhTotal = 0;
  let nqhDesc = '';
  const nqhSources: string[] = [];
  let hasTestedOnTerra = false;
  const seenMandatory = new Set<string>();

  for (const rawItem of list) {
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

    // Normalize & deduplicate the 7 mandatory G-1289 character generation Features
    const mandatoryDef = MANDATORY_FEATURE_MAP.get(lower);
    if (mandatoryDef) {
      if (seenMandatory.has(lower)) {
        changed = true;
        continue;
      }
      seenMandatory.add(lower);
      const nextDesc = String(item.description || '').trim() || mandatoryDef.description;
      const nextSource = String(item.source || '').trim() || mandatoryDef.source;
      if (
        rawName !== mandatoryDef.name ||
        item.type !== 'ability' ||
        item.description !== nextDesc ||
        item.source !== nextSource
      ) {
        changed = true;
      }
      cleaned.push({
        ...item,
        name: mandatoryDef.name,
        description: nextDesc,
        type: 'ability',
        source: nextSource,
      });
      continue;
    }

    // Reclassify known custom/background features out of Traits into Features (type: 'ability')
    if (item.type !== 'ability' && item.type !== 'feature' && item.type !== 'divination' && FEATURE_NAMES_TO_RECLASSIFY.has(lower)) {
      item.type = 'ability';
      changed = true;
    }

    cleaned.push(item);
  }

  // Guarantee all 7 mandatory G-1289 character generation Features exist on every Character Sheet
  for (const reqFeat of MANDATORY_REGIMENT_FEATURES) {
    if (!seenMandatory.has(reqFeat.name.toLowerCase())) {
      cleaned.push({
        name: reqFeat.name,
        description: reqFeat.description,
        type: 'ability',
        source: reqFeat.source,
      });
      changed = true;
    }
  }

  if (nqhTotal > 0) {
    const origNqhCount = list.filter((x: any) =>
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
