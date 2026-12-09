/**
 * Dark Heresy 2.5E Requisition Calculation Engine (Verbatim Passion's 2.5E dh25.txt)
 * Shared single-source math for Availability, Craftsmanship, Tiered Quantity, Variant Patterns,
 * Institutional Procurement, Operative-Class Caps, Trading In, +40 Sacrifice, and 3+/6+ DoF Failure Loss.
 */

export type CraftsmanshipTier = 'Poor' | 'Common' | 'Good' | 'Best';
export type QuantityBucket = '1' | '2-4' | '5-10' | '11-100' | '100+';
export type OperativeTier = 'reprobate' | 'auric' | 'exemplar';
export type SlipClass = OperativeTier;

export interface SlipWallet {
    reprobate: number;
    auric: number;
    exemplar: number;
}

export const SLIP_CLASSES: readonly SlipClass[] = ['reprobate', 'auric', 'exemplar'] as const;

export const SLIP_CLASS_META: Record<SlipClass, { label: string; shortLabel: string; cap: number | null; missionLabel: string }> = {
    reprobate: { label: 'Reprobate-Class Slip', shortLabel: 'Reprobate', cap: -20, missionLabel: 'Reprobate Missions' },
    auric: { label: 'Auric-Class Slip', shortLabel: 'Auric', cap: -40, missionLabel: 'Important Missions' },
    exemplar: { label: 'Exemplar-Class Slip', shortLabel: 'Exemplar', cap: null, missionLabel: 'Critical Missions' },
};

export function normalizeSlipClass(raw: unknown): SlipClass | null {
    const s = String(raw || '').trim().toLowerCase();
    if (s === 'reprobate' || s === 'auric' || s === 'exemplar') return s;
    return null;
}

export function getTotalSlips(slips?: Partial<SlipWallet> | null): number {
    if (!slips) return 0;
    return Math.max(0, Number(slips.reprobate) || 0)
        + Math.max(0, Number(slips.auric) || 0)
        + Math.max(0, Number(slips.exemplar) || 0);
}

/**
 * Pick the lowest owned Slip Class whose cap accommodates `preCapModifier`,
 * falling back to the highest owned Slip Class if none covers it (so the user
 * is notified of the cap breach), or null if the wallet is empty.
 */
export function getRecommendedSlipClass(slips: SlipWallet, preCapModifier: number): SlipClass | null {
    for (const cls of SLIP_CLASSES) {
        if ((slips[cls] || 0) <= 0) continue;
        const cap = SLIP_CLASS_META[cls].cap;
        if (cap === null || preCapModifier >= cap) return cls;
    }
    for (let i = SLIP_CLASSES.length - 1; i >= 0; i--) {
        const cls = SLIP_CLASSES[i];
        if ((slips[cls] || 0) > 0) return cls;
    }
    return null;
}

export interface AvailabilityDef {
    name: string;
    mod: number;
}

export const AVAILABILITY_LADDER: AvailabilityDef[] = [
    { name: 'Ubiquitous', mod: 50 },
    { name: 'Abundant', mod: 30 },
    { name: 'Plentiful', mod: 20 },
    { name: 'Common', mod: 10 },
    { name: 'Average', mod: 0 },
    { name: 'Scarce', mod: -10 },
    { name: 'Rare', mod: -20 },
    { name: 'Very Rare', mod: -30 },
    { name: 'Extremely Rare', mod: -40 },
    { name: 'Near Unique', mod: -50 },
    { name: 'Unique', mod: -60 },
];

export const CRAFTSMANSHIP_MODS: Record<CraftsmanshipTier, number> = {
    Poor: 20,
    Common: 0,
    Good: -20,
    Best: -40,
};

export const INSTITUTIONAL_PRESENCE_OPTIONS = [
    { id: 'none', label: 'None / Clear Presence', mod: null as number | null },
    { id: 'minimal', label: 'Minimal (–10) — Lone liaison / minor safe house', mod: -10 as number | null },
    { id: 'limited', label: 'Limited (+0) — Small office / modest warehouse', mod: 0 as number | null },
    { id: 'local', label: 'Local (+10) — Precinct / garrison / voidship / guildhall', mod: 10 as number | null },
    { id: 'major', label: 'Major (+20) — Planetary HQ / forge enclave / hive network', mod: 20 as number | null },
    { id: 'dominant', label: 'Dominant (+30) — Sector command / forge world / capital', mod: 30 as number | null },
] as const;

export const SUPPLY_CONDITIONS_OPTIONS = [
    { id: 'none', label: 'None / Clear Supply Conditions', mod: null as number | null },
    { id: 'collapsing', label: 'Collapsing (–30) — Routes severed / facilities destroyed', mod: -30 as number | null },
    { id: 'strained', label: 'Strained (–20) — Severe shortages / blockade', mod: -20 as number | null },
    { id: 'disrupted', label: 'Disrupted (–10) — Intermittent deliveries / raids', mod: -10 as number | null },
    { id: 'stable', label: 'Stable (+0) — Functioning at expected level', mod: 0 as number | null },
    { id: 'favorable', label: 'Favorable (+10) — Secure routes / recent resupply', mod: 10 as number | null },
    { id: 'abundant', label: 'Abundant (+20) — Immense stockpiles / distribution centre', mod: 20 as number | null },
    { id: 'saturated', label: 'Saturated (+30) — Principal production source / huge reserves', mod: 30 as number | null },
] as const;

export const ORG_REMIT_OPTIONS = [
    { id: 'none', label: 'None / Clear Organisational Remit', mod: null as number | null },
    { id: 'standard', label: 'Standard Issue (+20) — Routinely manufactures/issues item', mod: 20 as number | null },
    { id: 'routine', label: 'Routine Issue (+10) — Commonly stocks/acquires item', mod: 10 as number | null },
    { id: 'supported', label: 'Supported Issue (+0) — Within normal activities, not local stock', mod: 0 as number | null },
    { id: 'peripheral', label: 'Peripheral Issue (–10) — Outside routine priorities', mod: -10 as number | null },
    { id: 'specialist', label: 'Specialist Issue (–20) — Narrowly limited to specialists', mod: -20 as number | null },
    { id: 'special', label: 'Special Issue (–30) — Needs specialised dept/licence', mod: -30 as number | null },
    { id: 'unsupported', label: 'Unsupported / External (N/A — Cannot use Institutional)', mod: null as number | null },
    { id: 'proscribed', label: 'Proscribed Issue (GM custom remit mod)', mod: 0 as number | null },
] as const;

export const OPERATIVE_CAP_LIMITS: Record<OperativeTier, number | null> = {
    reprobate: -20,
    auric: -40,
    exemplar: null,
};

export function normalizeAvailability(raw: string | number | undefined | null): AvailabilityDef {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        const byMod = AVAILABILITY_LADDER.find(a => a.mod === raw);
        return byMod || { name: `Custom (${raw >= 0 ? '+' : ''}${raw})`, mod: raw };
    }
    const str = String(raw || '').trim();
    if (!str) return { name: 'Average', mod: 0 };
    const asNum = parseInt(str, 10);
    if (!isNaN(asNum) && /^[+-]?\d+$/.test(str)) {
        const byMod = AVAILABILITY_LADDER.find(a => a.mod === asNum);
        return byMod || { name: `Custom (${asNum >= 0 ? '+' : ''}${asNum})`, mod: asNum };
    }
    // Strip parenthetical modifiers like "Very Rare (-30)" or "Common (+10)" before matching
    const stripped = str.replace(/\([^)]*\)/g, '').trim();
    const clean = stripped.toLowerCase().replace(/[^a-z]/g, '');
    if (!clean) return { name: 'Average', mod: 0 };

    const exact = AVAILABILITY_LADDER.find(a => a.name.toLowerCase().replace(/[^a-z]/g, '') === clean);
    if (exact) return exact;

    // Prefer longest ladder name contained in input (e.g. "extremelyrare" / "veryrare" before "rare", "nearunique" before "unique")
    const byLongest = [...AVAILABILITY_LADDER].sort((a, b) => b.name.length - a.name.length);
    const contained = byLongest.find(a => clean.includes(a.name.toLowerCase().replace(/[^a-z]/g, '')));
    if (contained) return contained;

    const partial = AVAILABILITY_LADDER.find(a => a.name.toLowerCase().replace(/[^a-z]/g, '').includes(clean));
    return partial || { name: 'Average', mod: 0 };
}

export function shiftAvailabilityStep(avail: AvailabilityDef, stepsMoreAvailable: number): AvailabilityDef {
    const idx = AVAILABILITY_LADDER.findIndex(a => a.mod === avail.mod);
    if (idx === -1) {
        const shifted = Math.min(50, Math.max(-60, avail.mod + stepsMoreAvailable * 10));
        return normalizeAvailability(shifted);
    }
    // Ladder is sorted Ubiquitous (0) -> Unique (10), so more available = lower index
    const newIdx = Math.max(0, Math.min(AVAILABILITY_LADDER.length - 1, idx - stepsMoreAvailable));
    return AVAILABILITY_LADDER[newIdx];
}

export function normalizeCraftsmanship(raw: string | undefined | null): CraftsmanshipTier {
    const l = String(raw || 'Common').trim().toLowerCase();
    if (l.startsWith('p') || l === '1') return 'Poor';
    if (l.startsWith('g') || l === '3') return 'Good';
    if (l.startsWith('b') || l === '4') return 'Best';
    return 'Common';
}

export function normalizeQuantityBucket(raw: string | number | undefined | null): QuantityBucket {
    const s = String(raw ?? '1').trim().replace(/\s+/g, '').replace(/–|—/g, '-');
    if (s === '1' || s === '') return '1';
    if (s === '2-4') return '2-4';
    if (s === '5-10') return '5-10';
    if (s === '11-100') return '11-100';
    if (s === '100+' || s === '101+') return '100+';
    const n = parseInt(s, 10);
    if (!isNaN(n)) {
        if (n <= 1) return '1';
        if (n <= 4) return '2-4';
        if (n <= 10) return '5-10';
        if (n <= 100) return '11-100';
        return '100+';
    }
    return '1';
}

/**
 * Passion's 2.5E Tiered Quantity Requisition Modifier (dh25.txt:1463-1471).
 */
export function getQuantityModifier(
    bucket: QuantityBucket,
    effectiveAvailMod: number
): { mod: number | null; allowed: boolean; gmDiscretion: boolean } {
    if (bucket === '1') {
        return { mod: 0, allowed: true, gmDiscretion: false };
    }
    if (effectiveAvailMod >= -20) {
        if (bucket === '2-4') return { mod: -10, allowed: true, gmDiscretion: false };
        if (bucket === '5-10') return { mod: -20, allowed: true, gmDiscretion: false };
        if (bucket === '11-100') return { mod: -40, allowed: true, gmDiscretion: false };
        return { mod: -60, allowed: true, gmDiscretion: true };
    }
    if (effectiveAvailMod >= -50) {
        if (bucket === '2-4') return { mod: -30, allowed: true, gmDiscretion: false };
        if (bucket === '5-10') return { mod: -60, allowed: true, gmDiscretion: true };
        return { mod: null, allowed: false, gmDiscretion: true };
    }
    // -60 (Unique)
    if (bucket === '2-4') return { mod: -60, allowed: true, gmDiscretion: true };
    return { mod: null, allowed: false, gmDiscretion: true };
}

/**
 * Passion's 2.5E Trading In Items bonus (dh25.txt:1546).
 * Scarce or rarer (<= -10): +half of opposite Availability mod (e.g. Rare -20 -> +10).
 * Average or more available (>= 0): +5.
 */
export function getTradeInBonus(availRaw: string | number): number {
    const avail = normalizeAvailability(availRaw);
    if (avail.mod <= -10) {
        return Math.floor(Math.abs(avail.mod) / 2);
    }
    return 5;
}

/**
 * Compute an owned sheet item's effective Trade-In modifier and bonus:
 * 1. If the item has a recorded `reqMod` (the Requisition modifier AFTER Institutional Procurement,
 *    BEFORE Trade-Ins, Commerce, and Influence Sacrifice), use that directly.
 * 2. Otherwise fall back to Base Availability + Craftsmanship + any attached Variant Pattern features.
 */
export function computeSheetItemTradeInValue(input: {
    baseAvailName: string;
    baseAvailMod: number;
    reqMod?: number | null;
    quality?: string | null;
    mods?: (string | { name?: string })[];
    description?: string | null;
}): { effectiveMod: number; bonus: number; label: string; usedReqMod: boolean } {
    const fmt = (n: number) => `${n >= 0 ? '+' : ''}${n}`;
    if (input.reqMod !== undefined && input.reqMod !== null && Number.isFinite(Number(input.reqMod))) {
        const effectiveMod = Math.trunc(Number(input.reqMod));
        return {
            effectiveMod,
            bonus: getTradeInBonus(effectiveMod),
            label: `Mod ${fmt(effectiveMod)}`,
            usedReqMod: true,
        };
    }

    const craft = normalizeCraftsmanship(input.quality || 'Common');

    let posCount = 0;
    let negCount = 0;
    let hasExceptional = false;
    let hasCorrupted = false;
    for (const m of (Array.isArray(input.mods) ? input.mods : [])) {
        const mName = (typeof m === 'string' ? m : m?.name || '').trim();
        if (/^pattern\s*\(\+\):/i.test(mName)) {
            posCount++;
            if (mName.toLowerCase().includes('exceptional pattern')) hasExceptional = true;
        } else if (/^pattern\s*\(-\):/i.test(mName)) {
            negCount++;
            if (mName.toLowerCase().includes('corrupted pattern')) hasCorrupted = true;
        }
    }
    if (posCount === 0 && negCount === 0 && input.description) {
        const lines = String(input.description).split(/\r?\n/);
        for (const line of lines) {
            if (/^➕\s*pattern:/i.test(line.trim())) {
                posCount++;
                if (line.toLowerCase().includes('exceptional pattern')) hasExceptional = true;
            } else if (/^➖\s*pattern:/i.test(line.trim())) {
                negCount++;
                if (line.toLowerCase().includes('corrupted pattern')) hasCorrupted = true;
            }
        }
    }
    // Corrupted Pattern downgrades Common -> Poor on the sheet, so its original requisition craftsmanship was Common (+0)
    const craftMod = (hasCorrupted && craft === 'Poor') ? 0 : CRAFTSMANSHIP_MODS[craft];
    const cappedPos = Math.min(4, posCount);
    const cappedNeg = Math.min(4 - cappedPos, negCount);
    const exceptionalBonus = (hasExceptional && (craft === 'Good' || craft === 'Best')) ? 30 : 0;
    const patternMod = (cappedPos * -20) + (cappedNeg * 20) + exceptionalBonus;
    const effectiveMod = input.baseAvailMod + craftMod + patternMod;
    const isModified = craftMod !== 0 || cappedPos > 0 || cappedNeg > 0;
    return {
        effectiveMod,
        bonus: getTradeInBonus(effectiveMod),
        label: isModified ? `Mod ${fmt(effectiveMod)}` : input.baseAvailName,
        usedReqMod: false,
    };
}

/**
 * Passion's 2.5E Institutional Procurement modifier (dh25.txt:1472-1544).
 * Only sums factors explicitly selected by the GM (Presence / Supply / Remit), clamped to [-30, +30].
 * Unsupported = disabled (0). Leaving all unset returns active: false (0).
 */
export function calculateInstitutionalProcurement(input: {
    presence?: string;
    supply?: string;
    remit?: string;
    proscribedMod?: number;
}): { active: boolean; rawSum: number; clampedMod: number; label: string; unsupported?: boolean } {
    const presId = input.presence && input.presence !== 'none' ? input.presence : '';
    const supId = input.supply && input.supply !== 'none' ? input.supply : '';
    const remId = input.remit && input.remit !== 'none' ? input.remit : '';

    const rem = remId ? ORG_REMIT_OPTIONS.find(r => r.id === remId) : undefined;
    if (rem?.id === 'unsupported') {
        return { active: false, rawSum: 0, clampedMod: 0, label: 'Unsupported / External (N/A)', unsupported: true };
    }

    const pres = presId ? INSTITUTIONAL_PRESENCE_OPTIONS.find(p => p.id === presId && p.mod !== null) : undefined;
    const sup = supId ? SUPPLY_CONDITIONS_OPTIONS.find(s => s.id === supId && s.mod !== null) : undefined;
    const activeRem = rem && rem.id !== 'none' ? rem : undefined;

    if (!pres && !sup && !activeRem) {
        return { active: false, rawSum: 0, clampedMod: 0, label: 'None' };
    }

    const fmt = (n: number) => `${n >= 0 ? '+' : ''}${n}`;
    let rawSum = 0;
    const parts: string[] = [];

    if (pres && pres.mod !== null) {
        rawSum += pres.mod;
        parts.push(`${pres.label.split(' ')[0]} ${fmt(pres.mod)}`);
    }
    if (sup && sup.mod !== null) {
        rawSum += sup.mod;
        parts.push(`${sup.label.split(' ')[0]} ${fmt(sup.mod)}`);
    }
    if (activeRem) {
        const remMod = activeRem.id === 'proscribed'
            ? (Number.isFinite(Number(input.proscribedMod)) ? Math.trunc(Number(input.proscribedMod)) : 0)
            : (activeRem.mod ?? 0);
        rawSum += remMod;
        parts.push(`${activeRem.label.split(' (')[0]} ${fmt(remMod)}`);
    }

    const clampedMod = Math.max(-30, Math.min(30, rawSum));
    const clampTag = clampedMod !== rawSum ? ` (clamped from ${fmt(rawSum)})` : '';
    return {
        active: true,
        rawSum,
        clampedMod,
        label: `${parts.join(', ')}${clampTag}`,
    };
}

export interface TradeInEntry {
    name: string;
    bonus: number;
    availability?: string;
    sourceType?: 'inventory' | 'weapon' | 'armor' | 'manual';
    sourceId?: number;
}

export interface RequisitionCalcInput {
    baseStatValue: number;
    baseStatLabel: 'Influence' | 'Fellowship';
    operativeTier: OperativeTier;
    slipClass?: SlipClass;          // G-1289 Requisition Slip class governing the cap (defaults to operativeTier)
    availabilityRaw: string | number;
    availabilityShiftSteps?: number; // Sum of steps from sheet-owned Availability-shifting abilities
    availabilityShiftLabels?: string[]; // Names of active Availability-shifting abilities
    craftsmanship: CraftsmanshipTier;
    quantityBucket: QuantityBucket;
    positiveFeatures: string[];
    negativeFeatures: string[];
    positiveCountOverride?: number;
    negativeCountOverride?: number;
    usedPatternTable11?: boolean;
    institutional?: {
        presence?: string;
        supply?: string;
        remit?: string;
        proscribedMod?: number;
    };
    gmMiscMod?: number;
    specialJustificationMod?: number;
    specialReqApproved?: boolean;
    tradeIns?: TradeInEntry[];
    commerceMod?: number;
    sacrificeCount: number;
    fpPreRollBonus?: boolean;       // Spend 1 FP pre-roll for +10 mod (mutually exclusive with LoA)
}

export interface RequisitionCalcResult {
    baseAvail: AvailabilityDef;
    effectiveAvail: AvailabilityDef;
    craftMod: number;
    quantityResult: { mod: number | null; allowed: boolean; gmDiscretion: boolean };
    positiveCount: number;
    negativeCount: number;
    patternMod: number;
    exceptionalPatternBonus: number;
    institutionalResult: ReturnType<typeof calculateInstitutionalProcurement>;
    preCapModifier: number;         // Checked against Requisition Slip cap (before Trade-Ins, Commerce, Sacrifice, FP)
    slipClass: SlipClass;           // Slip class governing cap
    operativeCap: number | null;    // -20 Reprobate, -40 Auric, null Exemplar
    exceedsCap: boolean;
    quantityBlocked: boolean;
    tradeInTotal: number;
    commerceMod: number;
    sacrificeBonus: number;         // +40 per sacrifice
    fpPreRollMod: number;           // +10 when pre-roll FP is toggled on
    rawTotalModifier: number;       // Unclamped sum of all modifiers
    totalModifier: number;          // Final test modifier clamped to [-60, +60] per DH2E
    modifierClamped: boolean;       // True if rawTotalModifier exceeded ±60
    finalTarget: number;
    requiresDowntimeAction: boolean; // dh25.txt:271 (-30 or worse before Trade-Ins/Sacrifice)
    breakdownLines: string[];
}

export function calculateRequisition(input: RequisitionCalcInput): RequisitionCalcResult {
    const baseAvail = normalizeAvailability(input.availabilityRaw);
    const shift = input.availabilityShiftSteps || 0;
    const effectiveAvail = shift !== 0 ? shiftAvailabilityStep(baseAvail, shift) : baseAvail;
    const craftMod = CRAFTSMANSHIP_MODS[input.craftsmanship];
    const quantityResult = getQuantityModifier(input.quantityBucket, effectiveAvail.mod);

    const posCount = Math.max(0, Math.min(4, input.positiveCountOverride ?? input.positiveFeatures.length));
    const negCount = Math.max(0, Math.min(4 - posCount, input.negativeCountOverride ?? input.negativeFeatures.length));

    const hasExceptional = input.positiveFeatures.some(f => f.toLowerCase().includes('exceptional pattern'));
    const exceptionalPatternBonus = (hasExceptional && (input.craftsmanship === 'Good' || input.craftsmanship === 'Best')) ? 30 : 0;
    const table11Bonus = input.usedPatternTable11 ? 20 : 0;
    const patternMod = (posCount * -20) + (negCount * 20) + table11Bonus + exceptionalPatternBonus;

    const institutionalResult = calculateInstitutionalProcurement(input.institutional || {});
    const gmMiscMod = Number.isFinite(Number(input.gmMiscMod)) ? Math.trunc(Number(input.gmMiscMod)) : 0;
    const specialJustificationMod = Number.isFinite(Number(input.specialJustificationMod)) ? Math.trunc(Number(input.specialJustificationMod)) : 0;

    const qtyMod = quantityResult.mod ?? 0;
    const preCapModifier = effectiveAvail.mod + craftMod + qtyMod + patternMod + institutionalResult.clampedMod + gmMiscMod + specialJustificationMod;

    const slipClass: SlipClass = input.slipClass || input.operativeTier;
    const operativeCap = OPERATIVE_CAP_LIMITS[slipClass];
    const exceedsCap = operativeCap !== null && preCapModifier < operativeCap && !input.specialReqApproved;
    const quantityBlocked = !quantityResult.allowed && !input.specialReqApproved;

    const tradeInTotal = (input.tradeIns || []).reduce((s, t) => s + (Number.isFinite(t.bonus) ? t.bonus : 0), 0);
    const commerceMod = Number.isFinite(Number(input.commerceMod))
        ? Math.max(-60, Math.min(60, Math.trunc(Number(input.commerceMod))))
        : 0;
    const sacrificeBonus = Math.max(0, input.sacrificeCount) * 40;
    const fpPreRollMod = input.fpPreRollBonus ? 10 : 0;

    const rawTotalModifier = preCapModifier + tradeInTotal + commerceMod + sacrificeBonus + fpPreRollMod;
    const totalModifier = Math.max(-60, Math.min(60, rawTotalModifier));
    const modifierClamped = rawTotalModifier !== totalModifier;
    const finalTarget = input.baseStatValue + totalModifier;
    const requiresDowntimeAction = preCapModifier <= -30;

    const fmt = (n: number) => `${n >= 0 ? '+' : ''}${n}`;
    const breakdownLines: string[] = [];
    if (shift !== 0) {
        const via = (input.availabilityShiftLabels && input.availabilityShiftLabels.length > 0)
            ? ` via ${input.availabilityShiftLabels.join(' + ')}`
            : '';
        breakdownLines.push(`Availability: **${effectiveAvail.name} (${fmt(effectiveAvail.mod)})** *(shifted ${fmt(shift)} from ${baseAvail.name}${via})*`);
    } else {
        breakdownLines.push(`Availability: **${effectiveAvail.name} (${fmt(effectiveAvail.mod)})**`);
    }
    breakdownLines.push(`Craftsmanship: **${input.craftsmanship} (${fmt(craftMod)})**`);
    if (input.quantityBucket !== '1') {
        breakdownLines.push(
            quantityResult.allowed
                ? `Quantity (${input.quantityBucket}): **${fmt(qtyMod)}**${quantityResult.gmDiscretion ? ' *(GM discretion)*' : ''}`
                : `Quantity (${input.quantityBucket}): **N/A for ${effectiveAvail.name}** *(requires GM Special Approval)*`
        );
    }
    if (posCount > 0 || negCount > 0 || input.usedPatternTable11) {
        const parts: string[] = [];
        if (posCount > 0) parts.push(`${posCount} Pos (${fmt(posCount * -20)})`);
        if (negCount > 0) parts.push(`${negCount} Neg (${fmt(negCount * 20)})`);
        if (input.usedPatternTable11) parts.push(`Table 1–1 (+20)`);
        if (exceptionalPatternBonus > 0) parts.push(`Exceptional Pattern (+30)`);
        breakdownLines.push(`Variant Pattern: **${fmt(patternMod)}** *(${parts.join(', ')})*`);
    }
    if (institutionalResult.active) {
        breakdownLines.push(`Institutional Procurement: **${fmt(institutionalResult.clampedMod)}** *(${institutionalResult.label})*`);
    } else if (institutionalResult.unsupported) {
        breakdownLines.push(`Institutional Procurement: **Unsupported / External (N/A)**`);
    }
    if (specialJustificationMod !== 0) {
        breakdownLines.push(`Special Req Justification: **${fmt(specialJustificationMod)}**`);
    }
    if (gmMiscMod !== 0) {
        breakdownLines.push(`GM Adjustment: **${fmt(gmMiscMod)}**`);
    }
    for (const ti of (input.tradeIns || [])) {
        breakdownLines.push(`Trade-In (${ti.name}): **${fmt(ti.bonus)}**`);
    }
    if (commerceMod !== 0) {
        breakdownLines.push(`Commerce Negotiation: **${fmt(commerceMod)}**`);
    }
    if (sacrificeBonus > 0) {
        breakdownLines.push(`Sacrifice Influence (${input.sacrificeCount}×): **+${sacrificeBonus}**`);
    }
    if (fpPreRollMod > 0) {
        breakdownLines.push(`Fate Point (Pre-Roll): **+10** *(forgoes LoA)*`);
    }
    if (modifierClamped) {
        breakdownLines.push(`Test Modifier Cap (2E): **${fmt(totalModifier)}** *(raw ${fmt(rawTotalModifier)} clamped to ±60)*`);
    }

    return {
        baseAvail,
        effectiveAvail,
        craftMod,
        quantityResult,
        positiveCount: posCount,
        negativeCount: negCount,
        patternMod,
        exceptionalPatternBonus,
        institutionalResult,
        preCapModifier,
        slipClass,
        operativeCap,
        exceedsCap,
        quantityBlocked,
        tradeInTotal,
        commerceMod,
        sacrificeBonus,
        fpPreRollMod,
        rawTotalModifier,
        totalModifier,
        modifierClamped,
        finalTarget,
        requiresDowntimeAction,
        breakdownLines,
    };
}

/**
 * Passion's 2.5E Excessive or Reckless Use — Failure Influence Loss (dh25.txt:3649).
 * 3-5 DoF -> -1 Influence; 6+ DoF -> -1d5 Influence.
 */
export function evaluateFailureInfluenceLoss(
    isSuccess: boolean,
    dof: number,
    existingSevereD5?: number
): { tier: 'none' | 'minor' | 'severe'; amount: number; d5Roll?: number; note?: string } {
    if (isSuccess || dof < 3) {
        return { tier: 'none', amount: 0 };
    }
    if (dof >= 6) {
        const d5Roll = existingSevereD5 && existingSevereD5 >= 1 && existingSevereD5 <= 5
            ? existingSevereD5
            : (Math.floor(Math.random() * 5) + 1);
        return {
            tier: 'severe',
            amount: d5Roll,
            d5Roll,
            note: `Failed by ${dof} DoF (6+ DoF) → **–${d5Roll} Influence** (1d5)`,
        };
    }
    return {
        tier: 'minor',
        amount: 1,
        note: `Failed by ${dof} DoF (3–5 DoF) → **–1 Influence**`,
    };
}

/**
 * Passion's 2.5E Sacrifice Influence Loss roller (dh25.txt:3650-3652).
 * 1d5 per sacrifice (or 2d5 keep highest if Excessive Sacrifice is flagged by GM).
 */
export function rollSacrificeInfluenceLoss(
    sacrificeCount: number,
    excessive2d5kh1: boolean = false
): { total: number; rolls: { kept: number; raw: number[] }[] } {
    const rolls: { kept: number; raw: number[] }[] = [];
    let total = 0;
    for (let i = 0; i < sacrificeCount; i++) {
        if (excessive2d5kh1) {
            const d1 = Math.floor(Math.random() * 5) + 1;
            const d2 = Math.floor(Math.random() * 5) + 1;
            const kept = Math.max(d1, d2);
            rolls.push({ kept, raw: [d1, d2] });
            total += kept;
        } else {
            const d1 = Math.floor(Math.random() * 5) + 1;
            rolls.push({ kept: d1, raw: [d1] });
            total += d1;
        }
    }
    return { total, rolls };
}

export interface AvailabilityAbilityDef {
    id: string;
    name: string;
    source: string;
    steps: number; // +1 or +2 Availability steps
    scopeNote: string;
}

export const AVAILABILITY_ABILITIES: AvailabilityAbilityDef[] = [
    {
        id: 'master_of_paperwork',
        name: 'Master of Paperwork',
        source: 'Adeptus Administratum',
        steps: 1,
        scopeNote: 'all items',
    },
    {
        id: 'replace_the_weak_flesh',
        name: 'Replace the Weak Flesh',
        source: 'Adeptus Mechanicus',
        steps: 2,
        scopeNote: 'cybernetics',
    },
    {
        id: 'quest_for_the_profane',
        name: 'Quest for the Profane',
        source: 'Dark Mechanicum',
        steps: 2,
        scopeNote: 'combat cybernetics, maletech & Dark Mechanicum gear (GM discretion)',
    },
    {
        id: 'legionnaire_omnissiah',
        name: 'Legionnaire of the Omnissiah',
        source: 'Legiones Skitarii',
        steps: 2,
        scopeNote: 'combat cybernetics, AdMech weapons/armour & warfare gear (GM discretion)',
    },
    {
        id: 'legionnaire_true_mechanicum',
        name: 'Legionnaire of the True Mechanicum',
        source: 'Traitor Legiones Skitarii',
        steps: 2,
        scopeNote: 'combat cybernetics, Dark Mechanicum gear & warfare gear (GM discretion)',
    },
    {
        id: 'into_the_black',
        name: 'Into the Black',
        source: 'Peddler',
        steps: 1,
        scopeNote: 'all items in/accessing a market or trade hub',
    },
    {
        id: 'face_of_the_bureaucracy',
        name: 'Face of the Bureaucracy',
        source: 'Quartermaster',
        steps: 1,
        scopeNote: 'all items for an org you belong to or have authority over',
    },
];

/**
 * Detect which Availability-shifting abilities and Contact Network a character actually
 * possesses on their sheet (talents, traits/features, background, role).
 */
export function detectSheetRequisitionAbilities(input: {
    talentAndTraitNames: string[];
    background?: string;
    role?: string;
}): { hasContactNetwork: boolean; availAbilities: AvailabilityAbilityDef[] } {
    const entries = input.talentAndTraitNames.map(s => String(s || '').trim().toLowerCase()).filter(Boolean);
    const bg = String(input.background || '').trim().toLowerCase();
    const role = String(input.role || '').trim().toLowerCase();
    const hasEntry = (needle: string) => entries.some(e => e.includes(needle));

    const hasContactNetwork = hasEntry('contact network');
    const availAbilities: AvailabilityAbilityDef[] = [];
    const addIf = (id: string, cond: boolean) => {
        if (!cond) return;
        const def = AVAILABILITY_ABILITIES.find(a => a.id === id);
        if (def && !availAbilities.some(a => a.id === id)) availAbilities.push(def);
    };

    addIf('master_of_paperwork', hasEntry('master of paperwork') || bg.includes('adeptus administratum'));
    addIf('replace_the_weak_flesh', hasEntry('replace the weak flesh') || bg.includes('adeptus mechanicus'));
    addIf('quest_for_the_profane', hasEntry('quest for the profane') || bg.includes('dark mechanicum'));
    const isTraitorSkitarii = hasEntry('legionnaire of the true mechanicum') || bg.includes('traitor legiones skitarii');
    addIf('legionnaire_true_mechanicum', isTraitorSkitarii);
    addIf('legionnaire_omnissiah', hasEntry('legionnaire of the omnissiah') || (bg.includes('legiones skitarii') && !isTraitorSkitarii));
    addIf('into_the_black', hasEntry('into the black') || bg.includes('peddler') || role.includes('peddler'));
    addIf('face_of_the_bureaucracy', hasEntry('face of the bureaucracy') || bg.includes('quartermaster') || role.includes('quartermaster'));

    return { hasContactNetwork, availAbilities };
}

export interface OpposedCommerceOutcome {
    outcome: 'buyer_win' | 'vendor_win' | 'stalemate';
    rawNetDegrees: number;
    cappedDegrees: number;
    buyerCap: number;
    vendorCap: number;
    modifier: number; // +10 per capped buyer DoS, -10 per capped vendor DoS, 0 on stalemate
}

/**
 * Passion's 2.5E Opposed Commerce Negotiation (dh25.txt:270):
 * - Buyer wins: +10 per net DoS, capped at ceil(Buyer IntB / 2) times.
 * - Vendor wins: -10 per net DoS, capped at ceil(Vendor IntB / 2) times.
 * - Both fail or tied DoS: 0 modifier (stalemate).
 */
export function resolveOpposedCommerceMod(input: {
    buyerSuccess: boolean;
    buyerDos: number;
    buyerIntBonus: number;
    vendorSuccess: boolean;
    vendorDos: number;
    vendorIntBonus: number;
}): OpposedCommerceOutcome {
    const buyerCap = Math.ceil(Math.max(0, Math.trunc(Number(input.buyerIntBonus) || 0)) / 2);
    const vendorCap = Math.ceil(Math.max(0, Math.trunc(Number(input.vendorIntBonus) || 0)) / 2);
    const bDos = Math.max(0, Math.trunc(Number(input.buyerDos) || 0));
    const vDos = Math.max(0, Math.trunc(Number(input.vendorDos) || 0));

    if (!input.buyerSuccess && !input.vendorSuccess) {
        return { outcome: 'stalemate', rawNetDegrees: 0, cappedDegrees: 0, buyerCap, vendorCap, modifier: 0 };
    }
    if (input.buyerSuccess && !input.vendorSuccess) {
        const raw = Math.max(1, bDos);
        const capped = Math.min(raw, buyerCap);
        const modifier = Math.max(-60, Math.min(60, capped * 10));
        return { outcome: 'buyer_win', rawNetDegrees: raw, cappedDegrees: capped, buyerCap, vendorCap, modifier };
    }
    if (!input.buyerSuccess && input.vendorSuccess) {
        const raw = Math.max(1, vDos);
        const capped = Math.min(raw, vendorCap);
        const modifier = Math.max(-60, Math.min(60, -(capped * 10)));
        return { outcome: 'vendor_win', rawNetDegrees: raw, cappedDegrees: capped, buyerCap, vendorCap, modifier };
    }
    // Both succeeded — compare DoS
    if (bDos > vDos) {
        const raw = bDos - vDos;
        const capped = Math.min(raw, buyerCap);
        const modifier = Math.max(-60, Math.min(60, capped * 10));
        return { outcome: 'buyer_win', rawNetDegrees: raw, cappedDegrees: capped, buyerCap, vendorCap, modifier };
    }
    if (vDos > bDos) {
        const raw = vDos - bDos;
        const capped = Math.min(raw, vendorCap);
        const modifier = Math.max(-60, Math.min(60, -(capped * 10)));
        return { outcome: 'vendor_win', rawNetDegrees: raw, cappedDegrees: capped, buyerCap, vendorCap, modifier };
    }
    return { outcome: 'stalemate', rawNetDegrees: 0, cappedDegrees: 0, buyerCap, vendorCap, modifier: 0 };
}

/**
 * GM Influence Cost for a Commerce test (hired broker / favours):
 * - 'flat_1': subtracts 1 Influence
 * - 'd5_minus_1': rolls 1d5 - 1 (minimum 1) Influence
 */
export function rollCommerceInfluenceCost(
    mode: 'flat_1' | 'd5_minus_1',
    forcedD5?: number
): { mode: 'flat_1' | 'd5_minus_1'; amount: number; d5Roll?: number; label: string } {
    if (mode === 'flat_1') {
        return { mode, amount: 1, label: '–1 Influence' };
    }
    const d5 = (forcedD5 !== undefined && Number.isFinite(forcedD5))
        ? Math.max(1, Math.min(5, Math.trunc(forcedD5)))
        : (Math.floor(Math.random() * 5) + 1);
    const amount = Math.max(1, d5 - 1);
    const label = d5 === 1
        ? `–1 Influence (1d5[1]–1, min 1)`
        : `–${amount} Influence (1d5[${d5}]–1)`;
    return { mode, amount, d5Roll: d5, label };
}

// ==================== G-1289 REQUISITION FORM PAPERWORK TEST ====================
// Verbatim Passion's 2.5E (dh25.txt:4615-4618):
// Before making a Requisition test, the Operative must correctly complete the necessary paperwork
// with a Routine (+20) Intelligence test. If the Operative possesses Common Lore
// (Adeptus Administratum, Departmento Munitorum, Imperial Guard, or Imperial Navy), he may instead
// make an Easy (+30) Common Lore test using one applicable specialisation.
// On a failure, the requisition is improperly completed and cannot proceed (auto-denied & slip consumed).

export const PAPERWORK_QUALIFYING_LORES: readonly { canonical: string; aliases: readonly string[] }[] = [
    { canonical: 'Adeptus Administratum', aliases: ['adeptus administratum', 'administratum'] },
    { canonical: 'Departmento Munitorum', aliases: ['departmento munitorum', 'munitorum'] },
    { canonical: 'Imperial Guard', aliases: ['imperial guard', 'astra militarum'] },
    { canonical: 'Imperial Navy', aliases: ['imperial navy', 'navis imperialis'] },
] as const;

export interface PaperworkSkillInput {
    name: string;
    total: number;
    trained?: boolean;
}

export interface PaperworkTestOption {
    kind: 'common_lore' | 'intelligence';
    label: string;          // e.g. "Easy (+30) Common Lore (Adeptus Administratum)" or "Routine (+20) Intelligence"
    skillName?: string;     // Matched sheet skill name if kind === 'common_lore'
    baseValue: number;      // Base Int or Skill total before difficulty & assist modifiers
    difficultyMod: number;  // +30 for qualifying Common Lore, +20 for Intelligence
    extraMod: number;       // Additional modifier (e.g. +10 per assisting operative)
    totalMod: number;       // difficultyMod + extraMod clamped to [-60, +60] per DH2E
    target: number;         // Math.max(0, baseValue + totalMod)
}

export interface PaperworkTestResult extends PaperworkTestOption {
    roll: number;
    dos: number;
    isSuccess: boolean;
    outcomeStr: string;
    isLoA?: boolean;
}

function matchQualifyingPaperworkLore(skillName: string): { loreGroup: 'Common Lore' | 'Scholastic Lore'; canonical: string } | null {
    const clean = String(skillName || '').trim().toLowerCase();
    const m = clean.match(/^(common|scholastic)\s+lore\s*\(([^)]+)\)$/);
    if (!m) return null;
    const loreGroup = m[1] === 'scholastic' ? 'Scholastic Lore' : 'Common Lore';
    const spec = m[2].trim().replace(/\s+/g, ' ');
    for (const entry of PAPERWORK_QUALIFYING_LORES) {
        if (entry.aliases.includes(spec)) return { loreGroup, canonical: entry.canonical };
    }
    return null;
}

/**
 * Return all valid Paperwork Test options for a character, sorted best-first:
 * - Every trained (Rank 1+) qualifying Common Lore or Scholastic Lore specialisation at Easy (+30)
 * - Routine (+20) Intelligence
 */
export function listPaperworkTestOptions(input: {
    intValue: number;
    skills: PaperworkSkillInput[];
    extraMod?: number;
}): PaperworkTestOption[] {
    const baseInt = Math.max(0, Math.trunc(Number(input.intValue) || 0));
    const extraMod = Number.isFinite(Number(input.extraMod))
        ? Math.max(-60, Math.min(60, Math.trunc(Number(input.extraMod))))
        : 0;
    const buildOption = (
        kind: 'common_lore' | 'intelligence',
        baseLabel: string,
        baseValue: number,
        difficultyMod: number,
        skillName?: string
    ): PaperworkTestOption => {
        const totalMod = Math.max(-60, Math.min(60, difficultyMod + extraMod));
        const modSuffix = extraMod !== 0 ? ` (${extraMod > 0 ? '+' : ''}${extraMod} Mod)` : '';
        return {
            kind,
            label: `${baseLabel}${modSuffix}`,
            skillName,
            baseValue,
            difficultyMod,
            extraMod,
            totalMod,
            target: Math.max(0, baseValue + totalMod),
        };
    };

    const options: PaperworkTestOption[] = [];
    const seenKey = new Map<string, number>();

    for (const s of input.skills || []) {
        if (!s?.name) continue;
        if (s.trained === false) continue;
        const total = Math.max(0, Math.trunc(Number(s.total) || 0));
        if (s.trained === undefined && total < baseInt) continue;

        const matched = matchQualifyingPaperworkLore(s.name);
        if (!matched) continue;

        const displaySkill = `${matched.loreGroup} (${matched.canonical})`;
        const cand = buildOption('common_lore', `Easy (+30) ${displaySkill}`, total, 30, s.name);
        const key = displaySkill.toLowerCase();
        const existingIdx = seenKey.get(key);
        if (existingIdx === undefined) {
            seenKey.set(key, options.length);
            options.push(cand);
        } else if (cand.target > options[existingIdx].target) {
            options[existingIdx] = cand;
        }
    }

    options.push(buildOption('intelligence', 'Routine (+20) Intelligence', baseInt, 20));
    options.sort((a, b) => {
        if (b.target !== a.target) return b.target - a.target;
        if (a.kind !== b.kind) return a.kind === 'common_lore' ? -1 : 1;
        return 0;
    });
    return options;
}

/**
 * Determine the best applicable Requisition Form Paperwork Test for a character:
 * - Easy (+30) Common Lore (Adeptus Administratum / Departmento Munitorum / Imperial Guard / Imperial Navy)
 *   if the character possesses (Rank 1+) one of those specialisations, picking the highest total.
 * - Otherwise Routine (+20) Intelligence.
 * - Optional `extraMod` accounts for Assists (+10 each) or situational modifiers, with total test
 *   modifier clamped to [-60, +60] per DH2E rules.
 */
export function resolvePaperworkTestOption(input: {
    intValue: number;
    skills: PaperworkSkillInput[];
    extraMod?: number;
    preferredStatOrSkill?: string;
}): PaperworkTestOption {
    const options = listPaperworkTestOptions(input);
    const pref = String(input.preferredStatOrSkill || '').trim().toLowerCase();
    if (pref) {
        if (/^(int|intelligence)$/.test(pref)) {
            const intOpt = options.find(o => o.kind === 'intelligence');
            if (intOpt) return intOpt;
        }
        const matched = options.find(o =>
            o.label.toLowerCase().includes(pref)
            || (o.skillName && o.skillName.toLowerCase().includes(pref))
        );
        if (matched) return matched;
    }
    return options[0];
}
