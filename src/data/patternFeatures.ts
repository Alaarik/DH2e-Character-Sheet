/**
 * Verbatim Dark Heresy 2.5E Variant Pattern Feature Tables (dh25.txt Tables 1-1 through 5-2).
 * Positive Feature: -20 Requisition mod | Negative Feature: +20 Requisition mod | Max 4 total features.
 * Rolling on Table 1-1 grants a +20 Requisition bonus.
 * Exceptional Pattern grants +30 on Good/Best Craftsmanship Requisition tests.
 */

export type PatternTableType = "ranged" | "melee" | "armour" | "gear";

export interface PatternFeatureEntry {
    roll: number;
    name: string;
    effect: string;
}

export interface Table11Entry {
    min: number;
    max: number;
    circumstance: string;
    positive: number;
    negative: number;
    narrative: string;
}

export const PATTERN_TABLE_1_1: Table11Entry[] = [
    { min: 1, max: 1, circumstance: "Sanctioned Pattern Canonization ‘Error’", positive: 0, negative: 4, narrative: "Irrecoverably flawed pattern approved via bribery, corruption, or clerical error." },
    { min: 2, max: 2, circumstance: "Maletech Pattern", positive: 0, negative: 3, narrative: "Adeptus Mechanicus condemned design due to extreme flaws." },
    { min: 3, max: 3, circumstance: "Defective Pattern", positive: 0, negative: 2, narrative: "Major unresolved flaws from pattern corruption and attrition." },
    { min: 4, max: 5, circumstance: "Substandard Pattern", positive: 0, negative: 1, narrative: "Pattern drift within tolerance, but notable performance issues." },
    { min: 6, max: 6, circumstance: "Impending Maletech Condemnation", positive: 1, negative: 3, narrative: "Under Mechanicus deliberation for extreme flaws." },
    { min: 7, max: 8, circumstance: "Overengineered Optimization", positive: 1, negative: 2, narrative: "Improving one metric caused cascading flaws elsewhere." },
    { min: 9, max: 11, circumstance: "Local Design Priorities", positive: 1, negative: 1, narrative: "Regional doctrine embodying one strength and one weakness." },
    { min: 12, max: 12, circumstance: "Conflicting Design Priorities", positive: 2, negative: 2, narrative: "Combined revisions creating a complex balance of strengths and weaknesses." },
    { min: 13, max: 14, circumstance: "Selective Optimization", positive: 2, negative: 1, narrative: "Deviations permitted due to superior performance." },
    { min: 15, max: 15, circumstance: "Expert Optimization", positive: 3, negative: 1, narrative: "Intentionally refined with acknowledged limited trade-offs." },
    { min: 16, max: 17, circumstance: "Outstanding Pattern", positive: 1, negative: 0, narrative: "Notably refined design from favorable service history." },
    { min: 18, max: 18, circumstance: "Exceptional Pattern", positive: 2, negative: 0, narrative: "Produced by a renowned forge such as Holy Mars or the Lathe Worlds." },
    { min: 19, max: 19, circumstance: "Archeotech Pattern", positive: 3, negative: 0, narrative: "Recovered STC proof that not all Archeotech was created equal." },
    { min: 20, max: 20, circumstance: "Archeotech Pattern", positive: 4, negative: 0, narrative: "Recovered STC proof that not all Archeotech was created equal." }
];

export const PATTERN_FEATURE_TABLES: Record<PatternTableType, { positive: PatternFeatureEntry[]; negative: PatternFeatureEntry[] }> = {
    "ranged": {
        "positive": [
            {
                "roll": 1,
                "name": "Braced Pattern",
                "effect": "The weapon incorporates improved recoil buffers, counterweights, or other mechanisms designed to keep it stable during sustained fire. When making a Semi-Auto Burst or Full Auto Burst attack with the weapon, the attack uses a +10 modifier for Semi-Auto Burst or +0 for Full Auto Burst in place of the action’s normal modifier. This Positive Feature may only be applied to a weapon with a Semi-Auto or Full Auto Rate of Fire that does not possess the Recoilless quality."
            },
            {
                "roll": 2,
                "name": "Brutal Construction",
                "effect": "The weapon is deliberately overbuilt with heavy, rugged components intended to withstand abuse that would ruin lesser arms. Increase its weight by ¼, rounding to the nearest multiple of .5, and grant it the Ogryn-Proof quality. When used as an Improvised Weapon, it counts as a Truncheon instead. If sustained damage would reduce its Craftsmanship, roll 1d2; on a result of 1, its Craftsmanship is not reduced."
            },
            {
                "roll": 3,
                "name": "Bullpup",
                "effect": "The weapon’s action and ammunition feed are arranged behind or around the firing grip, shortening its overall profile without sacrificing barrel length. A Basic weapon may be fired one-handed at only a –10 penalty and may be used in close combat. A Heavy weapon without the Unwieldy quality may be fired without bracing and without the normal penalty. This Positive Feature cannot be combined with the Modified Stock Weapon Modification."
            },
            {
                "roll": 4,
                "name": "Caliber Increase",
                "effect": "The weapon is chambered for a larger or more powerful round, increasing terminal effect at the expense of ammunition capacity and controllability. Increase its damage and penetration by 1, with the GM adjusting its RoF and magazine size as appropriate for the increased calibre. This Positive Feature may only be applied to Bolt or Solid Projectile weapons."
            },
            {
                "roll": 5,
                "name": "Cylinder Ammunition Feed",
                "effect": "The weapon uses a robust revolving cylinder that permits different ammunition types to be loaded and selected individually. Reduce its magazine to 6, or 8 for Basic and Heavy weapons, its RoF to S/–/–, and its reload time to a Full Action; it gains the Reliable quality. Ammunition within the cylinder may be mixed, and the wielder may select any loaded round as a Free Action before firing. Individual rounds may be loaded as a Half Action. This Positive Feature may only be applied to Bolt or Solid Projectile weapons."
            },
            {
                "roll": 6,
                "name": "Doughty Machine-Spirit",
                "effect": "The weapon houses an unusually resilient and cooperative machine-spirit that continues functioning despite environmental abuse and minor mechanical failures. It ignores the effects of extreme environments at GM discretion, and the Action required to clear a Jam is reduced by a Half Action, to a minimum of a Free Action."
            },
            {
                "roll": 7,
                "name": "Efficient Ammunition/Fuel Feed",
                "effect": "The weapon’s feed systems, capacitors, or fuel regulators make unusually efficient use of its ammunition supply. It expends half the normal ammunition whenever fired, to a minimum of 1. This Positive Feature may only be applied to Las, Melta, Plasma, or Flame weapons."
            },
            {
                "roll": 8,
                "name": "Empowered Impact",
                "effect": "The weapon is optimized to deliver unusually destructive energy to the target through enhanced discharge, propellant, focusing, or equivalent mechanisms. Increase its damage by 2. If it is a Pistol without the Unwieldy quality, increase its damage by 1 instead. This Positive Feature may not be applied to weapons with the Spray quality."
            },
            {
                "roll": 9,
                "name": "Exceptional Pattern",
                "effect": "The pattern’s unusually successful design and respected provenance make superior examples comparatively desirable and well supported. Good and Best Craftsmanship versions of the weapon gain a +30 bonus to Requisition tests."
            },
            {
                "roll": 10,
                "name": "Headhunter Pattern",
                "effect": "The weapon is carefully aligned and configured for precise fire against exposed or vulnerable targets. It gains the Accurate quality. If it has the Inaccurate quality, it loses it instead; if it already has Accurate, it gains Proven (3) instead. This Positive Feature may not be applied to weapons with the Spray quality."
            },
            {
                "roll": 11,
                "name": "Incapacitation Pattern",
                "effect": "The weapon is designed to inflict wounds that continue to impair a target after the initial impact. It gains Crippling (2). If it already possesses Crippling (X), increase X by 2 instead. This Positive Feature may not be applied to Flame weapons."
            },
            {
                "roll": 12,
                "name": "Intimidating Report",
                "effect": "The weapon produces an unusually violent discharge, roar, crack, or mechanical report that makes sustained fire especially unnerving. When fired as part of a Semi-Auto Burst, Full Auto Burst, or Suppressing Fire action, targets able to hear its report and without the Jaded talent suffer a –10 penalty to tests made to resist Pinning."
            },
            {
                "roll": 13,
                "name": "Lightweight Construction",
                "effect": "The weapon uses lighter materials and carefully reduced components without seriously compromising its function. Reduce its weight by ¼, rounding to the nearest multiple of .5. If it is a Basic weapon, it may be fired one-handed at only a –10 penalty rather than –20. This Positive Feature is always resolved last when determining the weapon’s weight."
            },
            {
                "roll": 14,
                "name": "Maximal Pattern",
                "effect": "The weapon incorporates reinforced power systems capable of releasing an exceptionally intense discharge at the cost of weight and reliability. Increase its weight by .5kg, 3kg if Basic, or 10kg if Heavy. It gains the Maximal and Unreliable qualities; if it already possesses Reliable, it loses Reliable instead of gaining Unreliable. If it already possesses Maximal, it gains Proven (3) instead. This Positive Feature may only be applied to weapons that inflict Energy damage and do not benefit from the Las Weapon Variable Setting rules."
            },
            {
                "roll": 15,
                "name": "Optimized Barrel Length",
                "effect": "The weapon’s barrel or equivalent projection assembly is lengthened and tuned to preserve velocity, cohesion, or focusing over greater distances. Increase its Range by 20%, rounding up to the nearest multiple of 5. If it is a Basic or Heavy weapon without the Scatter quality, also increase its penetration by 1."
            },
            {
                "roll": 16,
                "name": "Perfected Momentum",
                "effect": "The weapon is optimized to retain exceptional velocity, energy, or coherence after leaving the barrel. Increase its penetration by 2, or by 1 if it possesses the Scatter quality."
            },
            {
                "roll": 17,
                "name": "Quick-Release Pattern",
                "effect": "The weapon incorporates accessible loading ports, detachable feeds, or rapid-release mechanisms intended to minimize downtime between volleys. Halve its reload time, rounding down; a Half Action becomes a Free Action, a Full Action becomes a Half Action, and so on."
            },
            {
                "roll": 18,
                "name": "Storm Receiver",
                "effect": "The weapon’s firing mechanism has been modified to unleash multiple shots almost simultaneously, greatly increasing its volume of fire at the expense of reliability. It gains the Storm and Unreliable qualities; if it possesses Reliable, it loses Reliable instead of gaining Unreliable. This Positive Feature may only be applied to a weapon with a Semi-Auto or Full Auto RoF."
            },
            {
                "roll": 19,
                "name": "Twin-Linked",
                "effect": "The pattern mounts two matched weapons into a single synchronized firing assembly. Increase its weight by ⅔, rounding up to the nearest multiple of .5, and grant it the Twin-Linked quality. If it possesses the Carbine quality, it loses it."
            },
            {
                "roll": 20,
                "name": "Variable Draw Weight",
                "effect": "The weapon incorporates an adjustable or exceptionally powerful draw mechanism capable of converting the wielder’s strength into greater projectile force. It loses the Primitive quality and adds half the wielder’s Strength bonus to damage. A wielder with a Strength bonus below 4 gains no benefit from this Positive Feature. This Positive Feature may only be applied to Low-Tech weapons."
            }
        ],
        "negative": [
            {
                "roll": 1,
                "name": "Awkward Ergonomics",
                "effect": "Poorly positioned controls, loading mechanisms, and selectors make the weapon slow and awkward to manipulate. Increase its reload time by a Half Action. If it possesses selectable firing modes, such as Las Weapon Variable Settings or Maximal, changing between them requires a Half Action."
            },
            {
                "roll": 2,
                "name": "Caliber Decrease",
                "effect": "The weapon is chambered for a smaller or less powerful round, sacrificing terminal effect for reduced mechanical demands. Reduce its damage and penetration by 1, with the GM adjusting its RoF and magazine size as appropriate for the reduced calibre. This Negative Feature may only be applied to Bolt or Solid Projectile weapons."
            },
            {
                "roll": 3,
                "name": "Corrupted Pattern",
                "effect": "The pattern has suffered sufficient drift, substitution, or degradation that ordinary examples fall below accepted manufacturing standards. Common Craftsmanship versions of the weapon count as Poor Craftsmanship instead."
            },
            {
                "roll": 4,
                "name": "Delicate Firing Mechanism(s)",
                "effect": "The weapon relies upon fragile, temperamental, or excessively precise internal mechanisms prone to failure under combat conditions. It gains the Unreliable quality; if it possesses Reliable, it loses Reliable instead. Whenever the weapon Jams, roll 1d2. On a result of 1, its internal mechanisms seize or break and it cannot be fired again until repaired with a Hard (–20) Tech-Use test."
            },
            {
                "roll": 5,
                "name": "Extended-Cycle Pattern",
                "effect": "The weapon’s action or power system requires an unusually long period to reset between discharges. It gains the Recharge quality. If it already possesses Recharge, it gains Unreliable instead; if it possesses Reliable, it loses Reliable instead."
            },
            {
                "roll": 6,
                "name": "Feckless Safety Features",
                "effect": "The weapon’s safeties and firing mechanisms are dangerously prone to accidental discharge when dropped, jolted, or mishandled. If the wielder fails a Movement Skill test by more degrees of failure than his Agility bonus, drops the weapon, or handles it similarly roughly, it fires at the highest RoF available. Use the Scatter Diagram to determine direction, with a 7 indicating the wielder and a 0 indicating a harmless shot into the air."
            },
            {
                "roll": 7,
                "name": "Flamboyant Muzzle Discharge",
                "effect": "The weapon produces an excessive flash, roar, plume, or other conspicuous discharge whenever fired. Until the end of the Round, Awareness (Sight or Hearing) tests made to detect the wielder gain +10. If the weapon inflicts Energy damage, this bonus increases to +20."
            },
            {
                "roll": 8,
                "name": "Hazardous Construction",
                "effect": "Toxic materials, radiation leakage, unstable power cells, or other unsafe components make prolonged proximity to the weapon harmful. Whenever it is carried for one or more Narrative turns, the wielder must pass a Difficult (–10) Toughness test or suffer –3 Toughness damage, to a maximum of –3, which cannot be removed until the weapon is no longer on his person."
            },
            {
                "roll": 9,
                "name": "High Maintenance",
                "effect": "The weapon’s temperamental mechanisms require frequent cleaning, calibration, or ritual attention to remain dependable. If it is fired during an encounter, at GM discretion, it gains the Unreliable quality until it receives routine maintenance requiring a Routine (+20) Tech-Use test."
            },
            {
                "roll": 10,
                "name": "Inadequate Muzzle Velocity",
                "effect": "The weapon launches its projectile or discharge with insufficient velocity, force, or coherence to reliably defeat armour. Reduce its penetration by 2. If its penetration is already 0, reduce its damage by 2 instead."
            },
            {
                "roll": 11,
                "name": "Inefficient Ammunition/Fuel Feed",
                "effect": "The weapon’s feed systems, capacitors, or fuel regulators waste an unusual amount of its ammunition supply. It expends twice the normal ammunition whenever fired with no additional effect. This Negative Feature may only be applied to Las, Melta, Plasma, or Flame weapons."
            },
            {
                "roll": 12,
                "name": "Insufficient Barrel Length",
                "effect": "The weapon’s shortened or poorly proportioned barrel or projection assembly fails to preserve velocity, cohesion, or focusing over distance. Reduce its damage by 2 when fired beyond Short Range."
            },
            {
                "roll": 13,
                "name": "Integrated Magazine",
                "effect": "The weapon incorporates an oversized internal ammunition supply that is reliable in battle but impractical to replenish in the field. Double its ammunition capacity and grant it the Reliable quality; if it possesses Unreliable, it loses Unreliable instead. It cannot be reloaded except at a workshop, where it must be disassembled and refilled. This Negative Feature cannot be combined with Weapon Modifications that alter ammunition capacity."
            },
            {
                "roll": 14,
                "name": "Nonexistent Recoil Buffering",
                "effect": "The weapon lacks effective recoil buffers, counterweights, or other mechanisms needed to keep it stable during sustained fire. It suffers a –10 penalty to hit when fired on Semi-Auto or Full Auto. A Pistol fired with both hands ignores this penalty. This Negative Feature may only be applied to a weapon with a Semi-Auto or Full Auto RoF and without the Recoilless quality."
            },
            {
                "roll": 15,
                "name": "Overloaded Frame",
                "effect": "The weapon uses unnecessarily heavy materials or poorly distributed components that make it cumbersome for its class. Increase its weight by ¼, rounding up to the nearest multiple of .5. If it is a Pistol, it gains the Unwieldy quality. This Negative Feature is always resolved first when determining the weapon’s weight."
            },
            {
                "roll": 16,
                "name": "Poor Heat Dissipation",
                "effect": "The weapon’s barrel, cooling systems, or heat sinks are inadequate for prolonged automatic fire. After firing on Full Auto for two consecutive Rounds, roll 1d10; on a result of 10, the weapon gains the Inaccurate quality until its barrel is replaced. For each consecutive Round of Full Auto fire thereafter, increase the range that causes failure by 1; on the third Round it fails on 9–10, on the fourth on 8–10, and so on. Replacing the barrel requires a spare and a Routine (+20) Tech-Use test. Spare barrels have an Availability two levels more difficult than the weapon. This Negative Feature may only be applied to a weapon with a Full Auto RoF."
            },
            {
                "roll": 17,
                "name": "Primitive Pattern",
                "effect": "The weapon relies upon crude or degraded construction incapable of matching more sophisticated arms. It gains the Primitive quality. This Negative Feature may only be applied to a weapon without the Primitive quality."
            },
            {
                "roll": 18,
                "name": "Single-Shot Pattern",
                "effect": "The weapon sacrifices repeat fire for a simpler and more dependable action. Reduce its RoF to S/–/–. If it already has this RoF, reduce its magazine size to 1 and its reload time to a Half Action instead. It gains the Reliable quality; if it possesses Unreliable, it loses Unreliable instead, and if it already possesses Reliable, it gains Proven (3) instead."
            },
            {
                "roll": 19,
                "name": "Small Magazine",
                "effect": "The weapon’s ammunition feed is unusually compact or constrained by the pattern’s internal layout. Reduce its magazine capacity by half, rounding down. This Negative Feature may only be applied to a weapon with a magazine capacity of 2 or greater."
            },
            {
                "roll": 20,
                "name": "Suboptimal Accuracy",
                "effect": "Poor alignment, loose tolerances, or inadequate sights make the weapon inherently difficult to place accurately on target. It gains the Inaccurate quality. If it possesses Accurate, it loses Accurate instead; if it already possesses Inaccurate, the wielder suffers a –10 penalty to all Ballistic Skill tests made with it instead. This Negative Feature may not be applied to weapons with the Spray quality."
            }
        ]
    },
    "melee": {
        "positive": [
            {
                "roll": 1,
                "name": "Ballistic Weapon Integration",
                "effect": "The weapon incorporates a compact firearm directly into its frame, allowing its wielder to transition between melee and ranged combat without changing weapons. It may be combined with any Pistol weapon possessing the Compact modification and without the Unwieldy quality; if it is a two-handed melee weapon, it may instead be combined with a Basic weapon possessing Compact. The combined weapon uses the lower Availability level of the two weapons and gains the Unbalanced quality; if it possesses Balanced, it loses Balanced instead."
            },
            {
                "roll": 2,
                "name": "Brutal Construction",
                "effect": "The weapon is deliberately overbuilt with thick, rugged components intended to survive punishment that would ruin lesser arms. Increase its weight by ¼, rounding to the nearest multiple of .5, and grant it the Ogryn-Proof quality. If sustained damage would reduce its Craftsmanship, roll 1d2; on a result of 1, its Craftsmanship is not reduced."
            },
            {
                "roll": 3,
                "name": "Complex Guard",
                "effect": "The weapon incorporates an elaborate basket, quillons, hooks, or similar defensive fittings that protect the wielder’s grip and frustrate attempts to control his weapon. Increase its weight by ⅛, rounding to the nearest multiple of .5. Opponents require 1 additional degree of success to make a Riposte Attack against the wielder and suffer a –10 penalty to Disarm attempts."
            },
            {
                "roll": 4,
                "name": "Disarming Hook",
                "effect": "The weapon incorporates hooks, catches, or projecting surfaces designed to wrench weapons away or pull opponents from their footing. It gains a +10 bonus to Disarm and Takedown tests. If it is two-handed and the target is mounted, it gains a +20 bonus to Takedown tests instead. If applied to a Power weapon, this Positive Feature has no effect while its power field is active."
            },
            {
                "roll": 5,
                "name": "Devastating Momentum",
                "effect": "The weapon concentrates exceptional mass or striking force into each blow. Increase its damage by 2."
            },
            {
                "roll": 6,
                "name": "Disruption Field",
                "effect": "The weapon projects a disruptive field that weakens armour and other resilient materials where it strikes. It gains the Razor Sharp quality and increases its penetration by 2. This Positive Feature may not be applied to Power weapons."
            },
            {
                "roll": 7,
                "name": "Exceptional Pattern",
                "effect": "The pattern’s unusually successful design and respected provenance make superior examples comparatively desirable and well supported. Good and Best Craftsmanship versions of the weapon gain a +30 bonus to Requisition tests."
            },
            {
                "roll": 8,
                "name": "Extended Reach",
                "effect": "The weapon possesses an elongated haft, blade, chain, or other striking surface that allows it to threaten opponents from farther away. Increase its Reach by 1 metre."
            },
            {
                "roll": 9,
                "name": "Fencing Pattern",
                "effect": "The weapon is exceptionally responsive in the bind, allowing a skilled wielder to deceive an opponent and answer openings with rapid counters. It gains a +10 bonus to Feint tests, and the wielder requires 1 fewer degree of success to make a Riposte Attack. This Positive Feature may only be applied to one-handed weapons with the Balanced quality and without the Unbalanced or Unwieldy qualities."
            },
            {
                "roll": 10,
                "name": "Glorious Charge",
                "effect": "The weapon is shaped and weighted to concentrate the force of a charging wielder into a devastating impact. It gains the Lance quality and increases its damage and penetration by 1 when used during a Charge action. If it is a one-handed weapon without the Unbalanced or Unwieldy quality, it instead gains Lance and increases only its penetration by 1 during a Charge."
            },
            {
                "roll": 11,
                "name": "Guard-Breaker Pattern",
                "effect": "The weapon’s reach, leverage, or threatening geometry is optimized for overpowering defensive fighters. It gains a +10 bonus to All Out Attack and Feint tests. This Positive Feature may only be applied to two-handed weapons, weapons with at least 1 metre of Reach, or weapons with the Unbalanced quality, and may not be applied to weapons with the Unwieldy quality."
            },
            {
                "roll": 12,
                "name": "Incapacitation Pattern",
                "effect": "The weapon is designed to leave crippling wounds that continue to impair a target after the initial strike. It gains Crippling (3). If it already possesses Crippling (X), increase X by 3 instead."
            },
            {
                "roll": 13,
                "name": "Incinerant Pattern",
                "effect": "The weapon incorporates a flame projector, burning edge, or similar system that wreathes its striking surface in fire. It gains the Flame quality. If the wielder fails a Weapon Skill test by more degrees of failure than his Agility bonus, he must pass a Challenging (+0) Agility test or catch fire. If applied to a Power weapon, this Positive Feature has no effect while its power field is active."
            },
            {
                "roll": 14,
                "name": "Lightweight Construction",
                "effect": "The weapon uses lighter materials and carefully reduced components without seriously compromising its effectiveness. Reduce its weight by ¼, rounding to the nearest multiple of .5. If it is a two-handed weapon, it instead becomes one-handed. This Positive Feature is always resolved last when determining the weapon’s weight."
            },
            {
                "roll": 15,
                "name": "Precisely Weighted",
                "effect": "The weapon’s balance and distribution of mass are carefully tuned for responsive handling and recovery. It gains the Balanced quality. If it possesses Unbalanced, it loses Unbalanced instead; if it possesses Unwieldy, it loses Unwieldy and gains Unbalanced instead."
            },
            {
                "roll": 16,
                "name": "Serration Pattern",
                "effect": "The weapon incorporates serrated, toothed, or otherwise vicious striking surfaces designed to tear through flesh and material. It gains the Tearing quality. If it already possesses Tearing, it gains Proven (3) instead. If applied to a Power weapon, this Positive Feature has no effect while its power field is active."
            },
            {
                "roll": 17,
                "name": "Shock Field",
                "effect": "The weapon incorporates conductive surfaces or discharge mechanisms that deliver a powerful electrical shock on impact. It gains the Shocking quality. If it already possesses Shocking, it gains Proven (3) instead. This Positive Feature may not be applied to Power weapons and changes the weapon’s group to Shock."
            },
            {
                "roll": 18,
                "name": "Skull-Breaker Pattern",
                "effect": "The weapon concentrates additional mass behind its striking surfaces to deliver concussive blows capable of staggering even resilient targets. Increase its weight by ¼, rounding up to the nearest multiple of .5, and grant it Concussive (0). If it already possesses Concussive (X), increase X by 1 instead."
            },
            {
                "roll": 19,
                "name": "Tox Pattern",
                "effect": "The weapon incorporates venom reservoirs, toxin channels, or similarly lethal delivery mechanisms into its striking surfaces. It gains Toxic (0). If it already possesses Toxic (X), increase X by 1 instead. If applied to a Power weapon, this Positive Feature has no effect while its power field is active."
            },
            {
                "roll": 20,
                "name": "Vanguard Pattern",
                "effect": "The weapon is compact and readily brought to bear, allowing its wielder to answer sudden threats with immediate aggression. Once per combat, the wielder may take the Ready and Charge or Standard Attack actions as an Agility-based Reaction. A Charge made this way cannot be combined with another Action with the Movement subtype to exceed the movement distances permitted by Table 7–23: Structured Time Movement. This Positive Feature may not be applied to two-handed weapons or weapons with the Defensive or Unwieldy qualities."
            }
        ],
        "negative": [
            {
                "roll": 1,
                "name": "Awkward Recovery",
                "effect": "The weapon’s weight and balance make it difficult to recover cleanly after committing to a strike. Increase its weight by ⅛, rounding up to the nearest multiple of .5. After scoring a successful hit, it gains the Unbalanced quality until the start of the wielder’s next turn; if it possesses Balanced, it loses Balanced instead, and if it already possesses Unbalanced, it loses Unbalanced and gains Unwieldy instead."
            },
            {
                "roll": 2,
                "name": "Awkwardly Weighted",
                "effect": "The weapon’s poorly distributed mass makes it cumbersome to position and redirect. Increase its weight by ⅛, rounding up to the nearest multiple of .5, and grant it the Unbalanced quality. If it possesses Balanced, it loses Balanced instead. This Negative Feature may only be applied to a weapon without the Unwieldy quality."
            },
            {
                "roll": 3,
                "name": "Blunt Edge/Underweight Head",
                "effect": "The weapon lacks sufficient edge geometry or striking mass to deliver effective blows without full commitment. Reduce its damage by 2 when it is not used with an All Out Attack action."
            },
            {
                "roll": 4,
                "name": "Brittle Blade/Haft",
                "effect": "The weapon’s primary striking or supporting components are prone to catastrophic fracture under heavy impact. Whenever the wielder Parries an attack that would have inflicted 12 or more damage, roll 1d2; on a result of 1, the blade or haft breaks and the weapon becomes an Improvised Weapon."
            },
            {
                "roll": 5,
                "name": "Corrupted Pattern",
                "effect": "The pattern has suffered sufficient drift, substitution, or degradation that ordinary examples fall below accepted manufacturing standards. Common Craftsmanship versions of the weapon count as Poor Craftsmanship instead."
            },
            {
                "roll": 6,
                "name": "Fatiguing Mass",
                "effect": "The weapon’s excessive or badly distributed weight rapidly exhausts a wielder forced to attack continuously. After taking an Attack action with it for a number of consecutive Rounds equal to his Strength bonus, the wielder must pass an Ordinary (+10) Strength test or gain 1 level of Fatigue."
            },
            {
                "roll": 7,
                "name": "Faulty Discharge Spout",
                "effect": "If the user of this weapon rolls a natural 10 on damage, resolve the hit as normal in Dark Heresy 2E, before it counts as an Improvised Weapon until the spout is cleared. Clearing the spout is a Full Action that requires a Weapon Skill test; If he has the Technical Knock talent, he may attempt to do so as a Free Action instead. Note that this Negative Feature may only be applied to Chain weapons."
            },
            {
                "roll": 8,
                "name": "Fragile Hilt/Grip",
                "effect": "The weapon’s hilt, grip, or primary handhold is dangerously prone to failure when subjected to a violent impact. Whenever the wielder rolls a natural 10 on a damage die, resolve the hit normally and then roll 1d2; on a result of 1, the weapon breaks at the hilt or grip and becomes an Improvised Weapon."
            },
            {
                "roll": 9,
                "name": "Hazardous Construction",
                "effect": "Toxic materials, radiation leakage, unstable power systems, or other unsafe components make prolonged proximity to the weapon harmful. Whenever it is carried for one or more Narrative turns, the wielder must pass a Difficult (–10) Toughness test or suffer –3 Toughness damage, to a maximum of –3, which cannot be removed until the weapon is no longer on his person."
            },
            {
                "roll": 10,
                "name": "Limited Lethality",
                "effect": "The weapon’s design sacrifices terminal effect, leaving even successful blows less capable of producing catastrophic injuries. Reduce its damage by 1. When it inflicts Critical damage, reduce the result by 2, to a minimum of 0, unless the damage was inflicted as part of a Called Shot action."
            },
            {
                "roll": 11,
                "name": "Loose Grip",
                "effect": "The weapon’s poorly secured or badly shaped grip makes it liable to slip free during failed attacks or defensive movements. If the wielder fails a Weapon Skill or Parry test by more degrees of failure than the lower of his Weapon Skill bonus or Agility bonus, he drops the weapon. Use the Scatter Diagram to determine direction, with a 7 or 0 indicating that it falls beneath him. The wielder ignores this Negative Feature while using the weapon two-handed. This Negative Feature may only be applied to one-handed weapons."
            },
            {
                "roll": 12,
                "name": "Misaligned Edge/Head",
                "effect": "The weapon’s striking surface is badly aligned, requiring a particularly clean blow to deliver its full armour-defeating force. On a successful attack with 2 or fewer degrees of success, reduce its penetration by 2. If its penetration is 0, reduce its damage by 2 instead."
            },
            {
                "roll": 13,
                "name": "Overloaded Frame",
                "effect": "The weapon uses unnecessarily heavy materials or poorly distributed components that make it cumbersome for its class. Increase its weight by ¼, rounding up to the nearest multiple of .5. If it is a one-handed weapon, it becomes two-handed. This Negative Feature is always resolved first when determining the weapon’s weight."
            },
            {
                "roll": 14,
                "name": "Power-Cycler Pattern",
                "effect": "The weapon’s power system cannot maintain its full output continuously and must cycle between active and dormant states. Before making an Attack, the wielder may activate its Power Field or Shocking quality as a Free Action; when he does so, the weapon gains the Recharge quality. While Recharge prevents the power system from functioning, the weapon counts as an analogous Low-Tech weapon until its Power Field or Shocking quality is reactivated. This Negative Feature may only be applied to Power or Shock weapons."
            },
            {
                "roll": 15,
                "name": "Primitive Pattern",
                "effect": "The weapon relies upon crude or degraded construction incapable of matching more sophisticated arms. It gains the Primitive quality. This Negative Feature may only be applied to a weapon without the Power Field or Primitive quality."
            },
            {
                "roll": 16,
                "name": "Shuddering Construction",
                "effect": "Loose fittings, unstable mechanisms, or severe vibration make the weapon difficult to control accurately. It gains the Inaccurate quality. If it possesses Accurate, it loses Accurate instead; if it already possesses Inaccurate, the wielder suffers a –10 penalty to all Weapon Skill and Skill tests made with it instead."
            },
            {
                "roll": 17,
                "name": "Short Grip",
                "effect": "The weapon’s abbreviated grip or restrictive construction prevents the wielder from gaining additional leverage with a second hand. It cannot be used two-handed. This Negative Feature may not be applied to two-handed weapons."
            },
            {
                "roll": 18,
                "name": "Slow Draw",
                "effect": "The weapon’s awkward sheath, securing mechanism, or cumbersome shape makes it unusually slow to bring into action. Increase the time required to Ready it by a Half Action; a Free Action becomes a Half Action, and a Half Action becomes a Full Action. If this increases the Ready action to a Full Action, the weapon cannot be Readied as a Reaction, regardless of other modifiers."
            },
            {
                "roll": 19,
                "name": "Small Guard",
                "effect": "The weapon’s minimal hand protection leaves its wielder vulnerable to binds, counters, and attempts to wrench it away. Reduce its weight by ⅛, rounding to the nearest multiple of .5. Opponents require 1 fewer degree of success to make a Riposte Attack against the wielder and gain a +10 bonus to Disarm attempts."
            },
            {
                "roll": 20,
                "name": "Soft Edge/Head",
                "effect": "The weapon’s striking surface lacks the hardness or geometry needed to defeat armour effectively. Reduce its penetration by 1. If its penetration is 0, reduce its damage by 1 instead. If applied to a Power weapon, this Negative Feature has no effect while its power field is active."
            }
        ]
    },
    "armour": {
        "positive": [
            {
                "roll": 1,
                "name": "Assault Pattern",
                "effect": "The armour concentrates additional protection across the wearer’s front and fighting surfaces at the expense of rear coverage. Increase its weight by ¼, rounding up to the nearest multiple of .5, its AP on the Head, Arms, and Legs by 1, and its AP on the Body by 2. Attacks from the wearer’s rear that do not hit the Head reduce the armour’s AP by half, rounding down."
            },
            {
                "roll": 2,
                "name": "Auto-stabilised",
                "effect": "The armour incorporates powered stabilisers, gyroscopic systems, or equivalent mechanisms that help anchor the wearer against recoil and impacts. It grants the Auto-stabilised trait. This Positive Feature may only be applied to armour covering the Body and/or Arms."
            },
            {
                "roll": 3,
                "name": "Bio-monitor and Stimm-injectors",
                "effect": "The armour incorporates diagnostic systems and automatic injectors intended to keep a critically wounded wearer fighting. If the wearer suffers Critical damage, he is automatically injected with Stimm or another loaded drug. If the armour is Poor Craftsmanship, roll 1d10; on a result of 10, this Positive Feature fails to activate."
            },
            {
                "roll": 4,
                "name": "Brutal Construction",
                "effect": "The armour is deliberately overbuilt with thick plates, reinforced fastenings, and rugged components intended to survive punishment that would ruin lesser protection. Increase its weight by ¼, rounding to the nearest multiple of .5. Whenever its AP would be reduced, reduce the amount lost by half, to a minimum of 0. If sustained damage would reduce its Craftsmanship, roll 1d2; on a result of 1, its Craftsmanship is not reduced."
            },
            {
                "roll": 5,
                "name": "Chem-Sealed Pattern",
                "effect": "The armour incorporates chemical seals, filtered closures, and resistant materials intended for toxic environments. Increase its weight by 2kg and reduce its Max Ag by 10. The wearer gains +20 to Toughness tests made to resist Toxic and +40 to tests made to withstand toxic environments. If the armour does not cover all locations, these bonuses may be reduced or lost at GM discretion."
            },
            {
                "roll": 6,
                "name": "Cryo Pattern",
                "effect": "The armour incorporates insulation, thermal retention layers, and cold-resistant components intended for extreme low temperatures. Increase its weight by 2kg and reduce its Max Ag by 10. The wearer gains +40 to tests made to withstand extreme cold environments. If the armour does not cover all locations, this bonus may be reduced or lost at GM discretion."
            },
            {
                "roll": 7,
                "name": "Exceptional Pattern",
                "effect": "The pattern’s unusually successful design and respected provenance make superior examples comparatively desirable and well supported. Good and Best Craftsmanship versions of the armour gain a +30 bonus to Requisition tests."
            },
            {
                "roll": 8,
                "name": "Flak Lining",
                "effect": "The armour incorporates layers designed to disperse fragmentation and secondary blast effects. When the wearer is not on the target spot of a Blast, the armour counts as having 2 AP higher against damage from weapons with the Blast quality. This Positive Feature may only be applied to non-Flak armour."
            },
            {
                "roll": 9,
                "name": "Gear Integration(s)",
                "effect": "The armour incorporates equipment directly into its structure, controls, or load-bearing systems. It may be combined with one or more gear items, using whichever Availability level is lower and adding their weight to the armour. Integrated gear has a Craftsmanship equal to that of the armour."
            },
            {
                "roll": 10,
                "name": "Infernus Pattern",
                "effect": "The armour incorporates refractory materials, insulation, and heat-resistant seals intended to protect against flame and extreme temperatures. Increase its weight by 2kg and reduce its Max Ag by 10. The wearer counts as having 2 AP higher against damage from weapons with the Flame quality, gains +20 to Agility tests made to avoid catching fire or extinguish himself, and +40 to tests made to withstand extreme heat environments. If the armour does not cover all locations, these bonuses may be reduced or lost at GM discretion."
            },
            {
                "roll": 11,
                "name": "Iron Jaw Pattern",
                "effect": "The armour reinforces the head, neck, and impact-bearing surfaces to better protect the wearer from stunning blows. Increase its weight by ¼, rounding to the nearest multiple of .5. The wearer gains +20 to Toughness tests made to resist being Stunned when struck on a covered location."
            },
            {
                "roll": 12,
                "name": "Lightweight Construction",
                "effect": "The armour uses lighter materials and carefully reduced components without seriously compromising its protection. Reduce its weight by ¼, rounding to the nearest multiple of .5. This Positive Feature is always resolved last when determining the armour’s weight."
            },
            {
                "roll": 13,
                "name": "Perfected Ergonomics",
                "effect": "The armour is carefully articulated and fitted to preserve the wearer’s natural range of movement. Increase its Max Ag by 10."
            },
            {
                "roll": 14,
                "name": "Quiet Fit",
                "effect": "The armour uses secured fittings, dampened joints, and carefully fitted plates to reduce noise while moving. When the wearer takes an Action with the Movement subtype, reduce the bonus the armour grants to Awareness (Hearing) tests made to detect him by 10, to a minimum of +0. This Positive Feature may only be applied to armour covering the All, Arms, Body, or Legs locations."
            },
            {
                "roll": 15,
                "name": "Regal Design",
                "effect": "The armour is deliberately styled to project authority, prestige, or martial splendour. The wearer gains +5 to tests in social situations where the armour’s appearance would be beneficial."
            },
            {
                "roll": 16,
                "name": "Savior Pattern",
                "effect": "The armour is designed to sacrifice its own integrity when struck catastrophically, absorbing force that would otherwise kill its wearer. When it is Penetrated or Structurally Compromised by a hit, reduce its Craftsmanship by two levels and halve the damage inflicted by that hit for the purpose of determining Wounds and Critical damage suffered by the wearer."
            },
            {
                "roll": 17,
                "name": "Servo-Powered",
                "effect": "The armour incorporates powered actuators that amplify the wearer’s upper-body strength, though their machinery is difficult to conceal. It grants the Unnatural Strength (1) trait, and Awareness (Hearing) tests made to detect the wearer gain +10. This Positive Feature may only be applied to armour covering the Body and/or Arms."
            },
            {
                "roll": 18,
                "name": "Servo-Stabilised",
                "effect": "The armour incorporates powered bracing and stabilisation systems that make the wearer difficult to move from his footing. It grants the Sturdy trait, and Awareness (Hearing) tests made to detect the wearer gain +10. This Positive Feature may only be applied to armour covering the Body and/or Legs."
            },
            {
                "roll": 19,
                "name": "Small Weakpoints",
                "effect": "The armour’s joints, seams, and vulnerable openings are unusually small or carefully protected. Called Shots against the wearer’s Body are made at a –30 penalty to Weapon Skill or Ballistic Skill instead."
            },
            {
                "roll": 20,
                "name": "Trauma Padding",
                "effect": "The armour incorporates shock-absorbing padding and impact-dispersing layers intended to protect the wearer from blunt trauma. Increase its weight by ⅛, rounding to the nearest multiple of .5. The wearer gains +10 to Toughness tests made to resist being Stunned and reduces Critical damage by 2, to a minimum of 1, when struck on a covered location."
            }
        ],
        "negative": [
            {
                "roll": 1,
                "name": "Asymmetrical Armouring",
                "effect": "The armour concentrates protection on one side of the wearer, sacrificing coverage elsewhere to save weight. Reduce its weight by ⅛. Increase the AP provided to the Body, Right Arm, and Right Leg by 1, but reduce the AP provided to the Left Arm and Left Leg by 2. Left-handed variants may be Requisitioned at a –10 penalty. This Negative Feature may only be applied to armour covering All, or the Body, Arms, and Legs."
            },
            {
                "roll": 2,
                "name": "Awkwardly Weighted",
                "effect": "The armour’s poorly distributed mass interferes with rapid movement, balance, and evasive action. The wearer suffers a –10 penalty to Acrobatics, Athletics, and Dodge tests."
            },
            {
                "roll": 3,
                "name": "Chafing Seams",
                "effect": "Poorly placed seams, rigid fittings, or abrasive internal surfaces make extended wear exhausting. Whenever the armour is worn for a Narrative turn, the wearer must pass an Ordinary (+10) Toughness test or gain 1 level of Fatigue. This Negative Feature may only be applied to armour covering the All, Body, or Legs locations."
            },
            {
                "roll": 4,
                "name": "Corrupted Pattern",
                "effect": "The pattern has suffered sufficient drift, substitution, or degradation that ordinary examples fall below accepted manufacturing standards. Common Craftsmanship versions of the armour count as Poor Craftsmanship instead."
            },
            {
                "roll": 5,
                "name": "Cumbersome Face Shield",
                "effect": "The armour incorporates an oversized or intrusive face shield that prevents other equipment from fitting correctly. While wearing it, the wearer cannot use certain forms of headgear, at GM discretion. This Negative Feature may only be applied to armour covering the All or Head location."
            },
            {
                "roll": 6,
                "name": "Cumbersome Weight Distribution",
                "effect": "The armour shifts and drags under sudden movement, making repeated evasive manoeuvres increasingly difficult. Each time the wearer succeeds on a Dodge test, he suffers a cumulative –10 penalty to Dodge and Manoeuvre tests, to a maximum of –20, until the start of his next turn."
            },
            {
                "roll": 7,
                "name": "Fragile Construction",
                "effect": "The armour uses lighter or inferior components that reduce its mass at the expense of durability. Reduce its weight by ¼, rounding to the nearest multiple of .5. Whenever the wearer is hit, roll 1d10; on a result of 2 or lower, the armour loses 1 AP, to a minimum of 1, until repaired. If sustained damage would reduce its Craftsmanship, reduce it by two levels instead."
            },
            {
                "roll": 8,
                "name": "Glaring Finish",
                "effect": "The armour’s polished, reflective, luminous, or otherwise conspicuous surfaces make concealment difficult. While the wearer is in light or Shadow, Awareness (Sight) tests made to detect him gain +10; in bright light, this increases to +20."
            },
            {
                "roll": 9,
                "name": "Hazardous Construction",
                "effect": "Toxic materials, radiation leakage, unstable components, or other unsafe materials make prolonged wear harmful. Whenever the armour is worn for one or more Narrative turns, the wearer must pass a Difficult (–10) Toughness test or suffer –3 Toughness damage, to a maximum of –3, which cannot be removed until the armour is removed."
            },
            {
                "roll": 10,
                "name": "Heat Trap",
                "effect": "The armour retains heat and moisture with little ventilation, making extended wear exhausting in warm conditions. Whenever it is worn for a Narrative turn, the wearer must pass an Ordinary (+10) Toughness (Exposure (Heat)) test. Whenever he must make a Toughness (Exposure (Cold or Heat)) test, the armour imposes a –10 penalty instead."
            },
            {
                "roll": 11,
                "name": "Loose Buckling",
                "effect": "Poorly secured straps, catches, or fastenings can shift out of position during vigorous movement. If the wearer fails a Movement Skill test by more degrees of failure than his Intelligence bonus, the armour counts as Poor Craftsmanship until readjusted and refastened. Doing so requires a Full Action."
            },
            {
                "roll": 12,
                "name": "Martyr Pattern",
                "effect": "The armour strips away rear protection to achieve an exceptionally light and aggressive frontal profile. Reduce its weight by half, rounding to the nearest multiple of .5. Attacks from the wearer’s rear reduce the AP it provides to 0, except on the Head. This Negative Feature may only be applied to non-Power Armour covering the All, Arms, Body, or Legs locations."
            },
            {
                "roll": 13,
                "name": "Noisy Fit",
                "effect": "Loose plates, exposed fittings, and badly dampened joints make the armour conspicuous whenever the wearer moves. When the wearer takes an Action with the Movement subtype, Awareness (Hearing) tests made to detect him gain +10 until the start of his next turn. This Negative Feature may only be applied to armour covering the All, Arms, Body, or Legs locations."
            },
            {
                "roll": 14,
                "name": "Occluding Face Shield",
                "effect": "The armour incorporates a heavily protected but restrictive face shield that sacrifices visibility for additional protection. Increase its weight by .5kg and the AP it provides to the Head by 1. The wearer suffers –10 to Awareness (Sight) tests and cannot use certain forms of headgear, at GM discretion. This Negative Feature may only be applied to armour covering the All or Head location."
            },
            {
                "roll": 15,
                "name": "Overloaded Frame",
                "effect": "The armour uses unnecessarily heavy materials or poorly distributed structural components that restrict movement. Increase its weight by ¼, rounding up to the nearest multiple of .5, and reduce its Max Ag by 10; if it has no Max Ag, it gains Max Ag 60 instead. This Negative Feature is always resolved first when determining the armour’s weight."
            },
            {
                "roll": 16,
                "name": "Partial Pattern",
                "effect": "Large sections of the armour are left comparatively exposed to save weight and improve mobility and access. Reduce its weight by half, rounding to the nearest multiple of .5, and increase its Max Ag by 10. Called Shots against the wearer may be made as a Half Action and suffer only a –10 penalty to Weapon Skill or Ballistic Skill."
            },
            {
                "roll": 17,
                "name": "Penitent Pattern",
                "effect": "The armour incorporates painful restraints, spikes, bindings, or other deliberately punishing features that injure the wearer when his movement falters. If he fails a Movement Skill test by more degrees of failure than his Toughness bonus, he suffers 1d5–1 Wounds, minimum 1, ignoring Armour and Toughness bonus."
            },
            {
                "roll": 18,
                "name": "Primitive Pattern",
                "effect": "The armour relies upon crude or degraded protective materials that are particularly vulnerable to similarly primitive weaponry. It counts as Primitive Armour when calculating damage inflicted by weapons with the Primitive quality. This Negative Feature may only be applied to non-Primitive armour."
            },
            {
                "roll": 19,
                "name": "Ridiculous Design",
                "effect": "The armour’s gaudy, absurd, crude, or socially inappropriate appearance makes a poor impression where presentation matters. The wearer suffers –10 to tests in social situations where the armour’s appearance would be detrimental."
            },
            {
                "roll": 20,
                "name": "Zero Padding",
                "effect": "The armour lacks adequate internal padding, causing impacts to transmit directly through its protective shell. Reduce its weight by ⅛, rounding to the nearest multiple of .5. The wearer suffers a –5 penalty per point of AP, to a maximum of –10, on tests made to resist being Stunned when struck on a covered location."
            }
        ]
    },
    "gear": {
        "positive": [
            {
                "roll": 1,
                "name": "Brutal Construction",
                "effect": "The gear item is deliberately overbuilt with heavy, rugged components intended to withstand abuse that would ruin lesser equipment. Increase its weight by ¼, rounding to the nearest multiple of .5. If sustained damage would reduce its Craftsmanship or destroy it, roll 1d2; on a result of 1, its Craftsmanship is not reduced, or it loses one level of Craftsmanship instead of being destroyed."
            },
            {
                "roll": 2,
                "name": "Cooperative Machine-Spirit",
                "effect": "The gear item houses an unusually responsive machine-spirit that actively assists its user's efforts. It may assist the user with any test made using it, increasing his degrees of success by 1. If this reduces his degrees of failure to 0, he instead counts as having passed the test with 1 degree of success. This Positive Feature may only be applied to Best Craftsmanship gear."
            },
            {
                "roll": 3,
                "name": "Doughty Machine-Spirit",
                "effect": "The gear item houses an unusually resilient machine-spirit capable of functioning despite conditions that would disable lesser devices. It ignores the effects of extreme environments, at GM discretion."
            },
            {
                "roll": 4,
                "name": "Discrete Usage",
                "effect": "The gear item is designed to conceal or suppress the signs of its operation. Reduce any bonus it grants to Awareness tests made to detect the user by 10, to a minimum of +0. This Positive Feature may only be applied to gear that would normally grant such a bonus when used."
            },
            {
                "roll": 5,
                "name": "Chem-Sealed Pattern",
                "effect": "The gear item incorporates chemical seals, filters, and resistant materials intended for toxic environments. Increase its weight by 2kg and impose a –10 penalty to Agility-based tests while it is worn. The wearer gains +20 to Toughness tests made to resist the Toxic quality and +40 to tests made to withstand toxic environments. This Positive Feature may only be applied to worn gear; if it does not cover all locations, these bonuses may be reduced or lost at GM discretion."
            },
            {
                "roll": 6,
                "name": "Cryo Pattern",
                "effect": "The gear item incorporates insulation, thermal retention layers, and cold-resistant components intended for extreme low temperatures. Increase its weight by 2kg and impose a –10 penalty to Agility-based tests while it is worn. The wearer gains +40 to tests made to withstand extreme cold environments. This Positive Feature may only be applied to worn gear; if it does not cover all locations, this bonus may be reduced or lost at GM discretion."
            },
            {
                "roll": 7,
                "name": "Energy Efficient",
                "effect": "The gear item's power systems make unusually efficient use of their available energy supply. It consumes half the normal amount of energy, doubling its operating duration or providing an equivalent benefit at GM discretion. This Positive Feature may only be applied to gear that requires energy to function."
            },
            {
                "roll": 8,
                "name": "Exceptional Pattern",
                "effect": "The pattern's unusually successful design and respected provenance make superior examples comparatively desirable and well supported. Good and Best Craftsmanship versions of the gear gain a +30 bonus to Requisition tests."
            },
            {
                "roll": 9,
                "name": "Failsafe Pattern",
                "effect": "The gear incorporates safeguards and corrective systems that mitigate errors before they become serious failures. After failing a test made using it, the user reduces his degrees of failure by half the applicable Characteristic bonus."
            },
            {
                "roll": 10,
                "name": "Flak Lining",
                "effect": "The gear item incorporates layers designed to disperse fragmentation and secondary blast effects. As long as the wearer is not on the target spot of a Blast, it counts as having 2 AP higher against damage from weapons with the Blast quality. This Positive Feature may only be applied to worn gear."
            },
            {
                "roll": 11,
                "name": "Gear Integration(s)",
                "effect": "The item is designed to incorporate other equipment directly into its structure, controls, or load-bearing systems. It may be combined with one or more gear items, changing its Availability to whichever level is lower and adding their weight to it. Integrated gear has a Craftsmanship equal to that of the original gear item."
            },
            {
                "roll": 12,
                "name": "Infernus Pattern",
                "effect": "The gear item incorporates refractory materials, insulation, and heat-resistant components intended for flame and extreme temperatures. Increase its weight by 2kg and impose a –10 penalty to Agility-based tests while it is worn. The wearer counts as having 2 AP higher against damage from weapons with the Flame quality, gains +20 to Agility tests made to avoid catching fire or extinguish himself, and +40 to tests made to withstand extreme heat environments. This Positive Feature may only be applied to worn gear; if it does not cover all locations, these bonuses may be reduced or lost at GM discretion."
            },
            {
                "roll": 13,
                "name": "Intuitive Ergonomics",
                "effect": "The gear item's controls, fastenings, or operating mechanisms are arranged for exceptionally rapid use. If it requires an Action to use, reduce the time required by a Half Action, to a minimum of a Free Action. This Positive Feature may only be applied to gear that requires an Action to use."
            },
            {
                "roll": 14,
                "name": "Lightweight Construction",
                "effect": "The gear item uses lighter materials and carefully reduced components without seriously compromising its function. Reduce its weight by ¼, rounding to the nearest multiple of .5. This Positive Feature is always resolved last when determining the gear item's weight."
            },
            {
                "roll": 15,
                "name": "Optimized Range",
                "effect": "The gear item's emitters, optics, projectors, or equivalent systems are tuned to function effectively at greater distances. Increase its Range by 20%, rounding up to the nearest multiple of 5. This Positive Feature may only be applied to gear with a Range."
            },
            {
                "roll": 16,
                "name": "Perfected Functionality",
                "effect": "The gear item's core function has been carefully refined to perform its intended task with exceptional effectiveness. It grants an additional +10 bonus to all tests made using it."
            },
            {
                "roll": 17,
                "name": "Precision Instrument",
                "effect": "The gear item is exceptionally sensitive and finely calibrated, allowing successful use to produce unusually precise results. After succeeding on a test made using it, the user increases his degrees of success by half the applicable Characteristic bonus."
            },
            {
                "roll": 18,
                "name": "Redundant Systems",
                "effect": "The gear item incorporates duplicate components and backup systems capable of compensating when its primary mechanisms fail. After failing a test made using it, the user may re-roll the test at a –10 penalty."
            },
            {
                "roll": 19,
                "name": "Regal Design",
                "effect": "The gear item is deliberately styled to project status, refinement, authority, or conspicuous quality. The user gains +5 to tests in social situations where the item's appearance would be beneficial."
            },
            {
                "roll": 20,
                "name": "Thwartful Machine-Spirit",
                "effect": "The gear item possesses a machine-spirit deliberately conditioned to deny its use to the unworthy, unauthorized, or otherwise unacceptable. When predetermined trigger conditions are met, it self-destructs through mechanical, chemical, electrical, or more esoteric means, destroying the item and potentially harming or killing an unauthorized user. The precise trigger conditions and consequences are limited only by the intentions and capabilities of its manufacturer or authorized user."
            }
        ],
        "negative": [
            {
                "roll": 1,
                "name": "Awkward Ergonomics",
                "effect": "The gear item’s controls, fastenings, or operating mechanisms are awkward and unnecessarily slow to use. If it requires an Action to use, or is used as part of a test, increase the time required by a Half Action. If it would not normally require an Action, using it instead requires a Half Action."
            },
            {
                "roll": 2,
                "name": "Conspicuous Design",
                "effect": "The gear item is unusually conspicuous, whether through excessive noise, light, emissions, appearance, or other obvious signs. Whenever it is carried, worn, or used, Awareness tests made to detect the user gain an additional +10 bonus."
            },
            {
                "roll": 3,
                "name": "Corrupted Pattern",
                "effect": "The pattern has suffered sufficient drift, substitution, or degradation that ordinary examples fall below accepted manufacturing standards. Common Craftsmanship versions of the gear count as Poor Craftsmanship instead."
            },
            {
                "roll": 4,
                "name": "Cumbersome Fit",
                "effect": "The gear item is bulky, restrictive, or poorly fitted, interfering with the wearer’s freedom of movement. While worn, the user suffers a –10 penalty to Agility-based tests. This Negative Feature may only be applied to gear that is worn."
            },
            {
                "roll": 5,
                "name": "Disposable Pattern",
                "effect": "The gear item is designed for a limited service life, incorporating components intended to be replaced rather than maintained indefinitely. At the end of an encounter or Narrative turn in which a test made using the gear achieved 3 or more degrees of success or failure, roll 1d10; on a result of 1–2, reduce its Craftsmanship by one level. The GM may require this roll instead after similarly substantial use of gear that does not normally involve tests. If Poor Craftsmanship gear would be reduced again, it becomes nonfunctional instead."
            },
            {
                "roll": 6,
                "name": "Energy Inefficient",
                "effect": "The gear item’s power systems make unusually inefficient use of their available energy supply. It consumes twice the normal amount of energy, halving its operating duration or imposing an equivalent disadvantage at GM discretion. This Negative Feature may only be applied to gear that requires energy to function."
            },
            {
                "roll": 7,
                "name": "Environmental Sensitivity",
                "effect": "The gear item incorporates delicate components, poor seals, or temperamental mechanisms unusually susceptible to hostile conditions. While exposed to an extreme environment, at GM discretion, it counts as one Craftsmanship level lower; if already Poor Craftsmanship, it instead becomes nonfunctional until removed from those conditions."
            },
            {
                "roll": 8,
                "name": "Fragile Construction",
                "effect": "The gear item uses lighter or inferior components that reduce its mass at the expense of durability. Reduce its weight by ¼, rounding to the nearest multiple of .5. If sustained damage would reduce its Craftsmanship, reduce it by two levels instead."
            },
            {
                "roll": 9,
                "name": "Hazardous Construction",
                "effect": "Toxic materials, radiation leakage, unstable power systems, or other unsafe components make prolonged proximity to the gear harmful. Whenever it is carried or worn for one or more Narrative turns, the user must pass a Difficult (–10) Toughness test or suffer –3 Toughness damage, to a maximum of –3, which cannot be removed until the gear is no longer on his person."
            },
            {
                "roll": 10,
                "name": "High Maintenance",
                "effect": "The gear item’s temperamental mechanisms require frequent cleaning, calibration, or ritual attention to remain functional. If it is used during an encounter or Narrative turn, at GM discretion, reduce its Craftsmanship by one level until it receives routine maintenance requiring a Routine (+20) Tech-Use test. If it is already Poor Craftsmanship, it instead becomes nonfunctional until it receives this maintenance."
            },
            {
                "roll": 11,
                "name": "Imprecise Instrument",
                "effect": "The gear item lacks the calibration or sensitivity required to produce consistently precise results. After succeeding on a test made using it, reduce the user's degrees of success by half the applicable Characteristic bonus, to a minimum of 1 degree of success."
            },
            {
                "roll": 12,
                "name": "Limited Capacity",
                "effect": "The gear item incorporates undersized storage, reservoirs, fuel tanks, power supplies, or similar capacity-limited components. Halve its normal capacity, number of uses, or operating duration before requiring replenishment or recharging, rounding down where necessary. This Negative Feature may only be applied to gear with a defined capacity, number of uses, or operating duration."
            },
            {
                "roll": 13,
                "name": "Nonstandard Fittings",
                "effect": "The gear item uses unusual dimensions, connectors, mountings, or interfaces that make it incompatible with more widespread patterns. It cannot normally be worn, attached to, or used in conjunction with otherwise compatible equipment until adapted for that purpose with a Routine (+20) Tech-Use test. This Negative Feature may only be applied to gear that could normally be worn, attached to, or used in conjunction with other equipment."
            },
            {
                "roll": 14,
                "name": "Obstinate Machine-Spirit",
                "effect": "The gear item houses an uncooperative machine-spirit that resists, second-guesses, or otherwise frustrates its user's efforts. Whenever a test is made using it, reduce its degrees of success by 1 or increase its degrees of failure by 1. If this reduces a successful test to 0 degrees of success, it instead fails with 1 degree of failure. This Negative Feature may only be applied to Best Craftsmanship gear."
            },
            {
                "roll": 15,
                "name": "Overloaded Frame",
                "effect": "The gear item uses unnecessarily heavy materials or poorly distributed components that make it cumbersome for its purpose. Increase its weight by ¼, rounding up to the nearest multiple of .5. This Negative Feature is always resolved first when determining the gear item's weight."
            },
            {
                "roll": 16,
                "name": "Reduced Range",
                "effect": "The gear item's emitters, optics, projectors, or equivalent systems function effectively only at comparatively short distances. Reduce its Range by 20%, rounding down to the nearest multiple of 5. This Negative Feature may only be applied to gear with a Range."
            },
            {
                "roll": 17,
                "name": "Ridiculous Design",
                "effect": "The gear item's gaudy, absurd, crude, or socially inappropriate appearance makes a poor impression where presentation matters. The user suffers –10 to tests in social situations where the item's appearance would be detrimental."
            },
            {
                "roll": 18,
                "name": "Single Point of Failure",
                "effect": "The gear item relies upon a vulnerable component or system whose failure renders the entire device useless. After failing a test made using it by 3 or more degrees of failure, the gear becomes nonfunctional until repaired with a Routine (+20) Tech-Use test. This Negative Feature may only be applied to gear used as part of a test."
            },
            {
                "roll": 19,
                "name": "Suboptimal Functionality",
                "effect": "The gear item's core function is poorly implemented, calibrated, or otherwise compromised. It imposes an additional –10 penalty to all tests made using it."
            },
            {
                "roll": 20,
                "name": "Temperamental Mechanisms",
                "effect": "The gear item’s unreliable components are prone to intermittent malfunction. The first time during each encounter or Narrative turn that the gear is used or its benefits would apply, roll 1d10. On a result of 1, it fails to function for the remainder of that encounter or Narrative turn.."
            }
        ]
    }
};

export function rollPatternTable11(): { roll: number; entry: Table11Entry } {
    const roll = Math.floor(Math.random() * 20) + 1;
    const entry = PATTERN_TABLE_1_1.find(e => roll >= e.min && roll <= e.max) || PATTERN_TABLE_1_1[6];
    return { roll, entry };
}

export function getPatternTableForCategory(category: string): PatternTableType {
    const c = (category || "").toLowerCase();
    if (c.includes("ranged")) return "ranged";
    if (c.includes("melee")) return "melee";
    if ((c.includes("armor") || c.includes("armour")) && !c.includes("mod")) return "armour";
    return "gear";
}

export interface PatternItemContext {
    category?: string;
    craftsmanship?: string;
    name?: string;
    family?: string;
    weaponClass?: string;
    rof?: string;
    magazine?: number | null;
    damageType?: string;
    range?: string;
    qualities?: string[];
    notes?: string;
    armorType?: string;
    armorLocation?: string;
}

export interface PatternEligibilityResult {
    eligible: boolean;
    reason?: string;
}

function normQualBase(q: string): string {
    return String(q || "").replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase();
}

function ctxHasQuality(ctx: PatternItemContext | undefined, baseName: string): boolean {
    if (!ctx || !Array.isArray(ctx.qualities)) return false;
    const target = baseName.toLowerCase();
    return ctx.qualities.some(q => normQualBase(q) === target);
}

function parseRofFlags(rof?: string): { known: boolean; hasSemi: boolean; hasFull: boolean } {
    if (!rof || !rof.includes("/")) return { known: false, hasSemi: false, hasFull: false };
    const parts = rof.split("/").map(p => p.trim());
    if (parts.length < 3) return { known: false, hasSemi: false, hasFull: false };
    const semiNum = parseInt(parts[1], 10);
    const fullNum = parseInt(parts[2], 10);
    return {
        known: true,
        hasSemi: Number.isFinite(semiNum) && semiNum > 0,
        hasFull: Number.isFinite(fullNum) && fullNum > 0,
    };
}

/**
 * Verbatim Dark Heresy 2.5E Variant Pattern Feature eligibility rules (dh25.txt Tables 2-1 through 5-2).
 * Evaluates Craftsmanship, Weapon Family/Class/RoF/Magazine/Damage Type/Qualities/Handedness,
 * and Armour Type/Coverage restrictions so ineligible features cannot be selected or randomly rolled.
 */
export function getPatternFeatureEligibility(
    tableType: PatternTableType,
    polarity: "positive" | "negative",
    featureName: string,
    ctx?: PatternItemContext
): PatternEligibilityResult {
    if (!ctx) return { eligible: true };

    const feat = String(featureName || "").trim().toLowerCase();
    const craft = String(ctx.craftsmanship || "").trim().toLowerCase();
    const name = String(ctx.name || "").trim();
    const family = String(ctx.family || "").trim();
    const weaponClass = String(ctx.weaponClass || "").trim();
    const damageType = String(ctx.damageType || "").trim();
    const notes = String(ctx.notes || "").trim();
    const armorType = String(ctx.armorType || "").trim();
    const armorLocation = String(ctx.armorLocation || "").trim();
    const hasQualData = Array.isArray(ctx.qualities);

    // ─── Cross-table Craftsmanship Restrictions ─────────────────────────────
    if (polarity === "negative" && feat === "corrupted pattern") {
        if (craft && craft !== "common") {
            return { eligible: false, reason: "Common Craftsmanship only" };
        }
    }
    if (polarity === "positive" && feat === "exceptional pattern") {
        if (craft && craft !== "good" && craft !== "best") {
            return { eligible: false, reason: "Good or Best Craftsmanship only" };
        }
    }

    // ─── RANGED WEAPONS (Tables 2-1 & 2-2) ─────────────────────────────────
    if (tableType === "ranged") {
        const rof = parseRofFlags(ctx.rof);
        const hasSemiOrFull = rof.hasSemi || rof.hasFull;
        const hasFamily = family.length > 0;
        const hasClass = weaponClass.length > 0 && weaponClass !== "-";
        const isBolt = /\bbolt\b/i.test(family);
        const isSolid = /solid\s+projectile/i.test(family);
        const isLas = /\blas\b/i.test(family);
        const isMelta = /\bmelta\b/i.test(family);
        const isPlasma = /\bplasma\b/i.test(family);
        const isFlame = /\bflame\b/i.test(family);
        const isLowTech = /low[\s-]?tech/i.test(family);
        const isEnergy = /\benergy\b/i.test(damageType);
        const isBasicOrHeavy = /\b(basic|heavy)\b/i.test(weaponClass);
        const hasLasVariableSetting = isLas && !/hot[\s-]?shot|las[\s-]?cannon|las[\s-]?lock|multi[\s-]?laser|hellgun|hellpistol|volley/i.test(name);

        if (polarity === "positive") {
            if (feat === "braced pattern") {
                if (rof.known && !hasSemiOrFull) return { eligible: false, reason: "Requires Semi-Auto or Full Auto RoF" };
                if (ctxHasQuality(ctx, "Recoilless")) return { eligible: false, reason: "Cannot apply to Recoilless weapons" };
            } else if (feat === "bullpup") {
                if (hasClass && !isBasicOrHeavy) return { eligible: false, reason: "Basic or Heavy weapons only" };
            } else if (feat === "caliber increase" || feat === "cylinder ammunition feed") {
                if (hasFamily && !isBolt && !isSolid) return { eligible: false, reason: "Bolt or Solid Projectile weapons only" };
            } else if (feat === "efficient ammunition/fuel feed") {
                if (hasFamily && !isLas && !isMelta && !isPlasma && !isFlame) {
                    return { eligible: false, reason: "Las, Melta, Plasma, or Flame weapons only" };
                }
            } else if (feat === "empowered impact" || feat === "headhunter pattern") {
                if (ctxHasQuality(ctx, "Spray")) return { eligible: false, reason: "Cannot apply to Spray weapons" };
            } else if (feat === "incapacitation pattern") {
                if (hasFamily && isFlame) return { eligible: false, reason: "Cannot apply to Flame weapons" };
            } else if (feat === "maximal pattern") {
                if (damageType && !isEnergy) return { eligible: false, reason: "Energy damage weapons only" };
                if (hasLasVariableSetting) return { eligible: false, reason: "Cannot apply to Las weapons with Variable Settings" };
            } else if (feat === "storm receiver") {
                if (rof.known && !hasSemiOrFull) return { eligible: false, reason: "Requires Semi-Auto or Full Auto RoF" };
            } else if (feat === "variable draw weight") {
                if (hasFamily && !isLowTech) return { eligible: false, reason: "Low-Tech weapons only" };
            }
        } else {
            if (feat === "caliber decrease") {
                if (hasFamily && !isBolt && !isSolid) return { eligible: false, reason: "Bolt or Solid Projectile weapons only" };
            } else if (feat === "inefficient ammunition/fuel feed") {
                if (hasFamily && !isLas && !isMelta && !isPlasma && !isFlame) {
                    return { eligible: false, reason: "Las, Melta, Plasma, or Flame weapons only" };
                }
            } else if (feat === "nonexistent recoil buffering") {
                if (rof.known && !hasSemiOrFull) return { eligible: false, reason: "Requires Semi-Auto or Full Auto RoF" };
                if (ctxHasQuality(ctx, "Recoilless")) return { eligible: false, reason: "Cannot apply to Recoilless weapons" };
            } else if (feat === "poor heat dissipation") {
                if (rof.known && !rof.hasFull) return { eligible: false, reason: "Requires Full Auto RoF" };
            } else if (feat === "primitive pattern") {
                if (ctxHasQuality(ctx, "Primitive")) return { eligible: false, reason: "Weapon already has Primitive" };
            } else if (feat === "small magazine") {
                if (ctx.magazine !== undefined) {
                    if (ctx.magazine === null || ctx.magazine < 2) {
                        return { eligible: false, reason: "Requires Magazine capacity of 2+" };
                    }
                }
            } else if (feat === "suboptimal accuracy") {
                if (ctxHasQuality(ctx, "Spray")) return { eligible: false, reason: "Cannot apply to Spray weapons" };
            }
        }
    }

    // ─── MELEE WEAPONS (Tables 3-1 & 3-2) ──────────────────────────────────
    if (tableType === "melee") {
        const hasCatalogMeleeInfo = family.length > 0 || hasQualData || notes.length > 0;
        const isTwoHanded = /(?:^|[.;†]\s*)(?:weapon\s+is\s+)?two[\s-]?handed\b/i.test(notes)
            || ctxHasQuality(ctx, "Two-Handed")
            || /two[\s-]?hand/i.test(weaponClass);
        const isOneHanded = hasCatalogMeleeInfo && !isTwoHanded;
        const isPower = /\bpower\b/i.test(family) || ctxHasQuality(ctx, "Power Field");
        const isShock = /\bshock\b/i.test(family) || ctxHasQuality(ctx, "Shocking") || ctxHasQuality(ctx, "Shock");
        const isChain = /\bchain\b/i.test(family);
        const reachMatch = String(ctx.range || "").match(/(\d+(?:\.\d+)?)/);
        const reachMeters = reachMatch ? parseFloat(reachMatch[1]) : 0;

        if (polarity === "positive") {
            if (feat === "disruption field" || feat === "shock field") {
                if (isPower) return { eligible: false, reason: "Cannot apply to Power weapons" };
            } else if (feat === "fencing pattern") {
                if (hasCatalogMeleeInfo) {
                    if (isTwoHanded) return { eligible: false, reason: "One-handed weapons only" };
                    if (!ctxHasQuality(ctx, "Balanced")) return { eligible: false, reason: "Requires Balanced quality" };
                    if (ctxHasQuality(ctx, "Unbalanced") || ctxHasQuality(ctx, "Unwieldy")) {
                        return { eligible: false, reason: "Cannot apply to Unbalanced or Unwieldy weapons" };
                    }
                }
            } else if (feat === "guard-breaker pattern") {
                if (hasCatalogMeleeInfo) {
                    if (ctxHasQuality(ctx, "Unwieldy")) return { eligible: false, reason: "Cannot apply to Unwieldy weapons" };
                    if (!isTwoHanded && reachMeters < 1 && !ctxHasQuality(ctx, "Unbalanced")) {
                        return { eligible: false, reason: "Requires Two-Handed, Reach 1m+, or Unbalanced" };
                    }
                }
            } else if (feat === "vanguard pattern") {
                if (isTwoHanded) return { eligible: false, reason: "Cannot apply to Two-Handed weapons" };
                if (ctxHasQuality(ctx, "Defensive") || ctxHasQuality(ctx, "Unwieldy")) {
                    return { eligible: false, reason: "Cannot apply to Defensive or Unwieldy weapons" };
                }
            }
        } else {
            if (feat === "awkwardly weighted") {
                if (ctxHasQuality(ctx, "Unwieldy")) return { eligible: false, reason: "Cannot apply to Unwieldy weapons" };
            } else if (feat === "faulty discharge spout") {
                if (family && !isChain) return { eligible: false, reason: "Chain weapons only" };
            } else if (feat === "loose grip") {
                if (isTwoHanded) return { eligible: false, reason: "One-handed weapons only" };
            } else if (feat === "power-cycler pattern") {
                if (hasCatalogMeleeInfo && !isPower && !isShock) return { eligible: false, reason: "Power or Shock weapons only" };
            } else if (feat === "primitive pattern") {
                if (isPower) return { eligible: false, reason: "Cannot apply to Power Field weapons" };
                if (ctxHasQuality(ctx, "Primitive")) return { eligible: false, reason: "Weapon already has Primitive" };
            } else if (feat === "short grip") {
                if (isTwoHanded || (hasCatalogMeleeInfo && !isOneHanded)) {
                    return { eligible: false, reason: "Cannot apply to Two-Handed weapons" };
                }
            }
        }
    }

    // ─── ARMOUR (Tables 4-1 & 4-2) ─────────────────────────────────────────
    if (tableType === "armour") {
        const hasLoc = armorLocation.length > 0;
        const locLow = armorLocation.toLowerCase();
        const coversHead = locLow.includes("all") || locLow.includes("head");
        const coversBody = locLow.includes("all") || locLow.includes("body");
        const coversArms = locLow.includes("all") || /\barms?\b/.test(locLow);
        const coversLegs = locLow.includes("all") || /\blegs?\b/.test(locLow);
        const coversAll = locLow.includes("all") || (coversHead && coversBody && coversArms && coversLegs);
        const isFlak = /\bflak\b/i.test(armorType) || /\bflak\b/i.test(name);
        const isPowerArmor = /\bpower\b/i.test(armorType) || /\bpower\s+armou?r\b/i.test(name);
        const isPrimitiveArmor = /primitive|feudal\s+world\s+plate|chainmail|heavy\s+leather|plate\s+(?:cuirass|gauntlets|greaves|helmet)|xenos\s+hide/i.test(`${name} ${notes}`);

        if (polarity === "positive") {
            if (feat === "auto-stabilised" || feat === "servo-powered") {
                if (hasLoc && !coversBody && !coversArms) return { eligible: false, reason: "Requires Body and/or Arms coverage" };
            } else if (feat === "flak lining") {
                if (isFlak) return { eligible: false, reason: "Non-Flak armour only" };
            } else if (feat === "quiet fit") {
                if (hasLoc && !coversAll && !coversArms && !coversBody && !coversLegs) {
                    return { eligible: false, reason: "Requires All, Arms, Body, or Legs coverage" };
                }
            } else if (feat === "servo-stabilised") {
                if (hasLoc && !coversBody && !coversLegs) return { eligible: false, reason: "Requires Body and/or Legs coverage" };
            }
        } else {
            if (feat === "asymmetrical armouring") {
                if (hasLoc && !coversAll && !(coversBody && coversArms && coversLegs)) {
                    return { eligible: false, reason: "Requires All, or Body + Arms + Legs coverage" };
                }
            } else if (feat === "chafing seams") {
                if (hasLoc && !coversAll && !coversBody && !coversLegs) {
                    return { eligible: false, reason: "Requires All, Body, or Legs coverage" };
                }
            } else if (feat === "cumbersome face shield" || feat === "occluding face shield") {
                if (hasLoc && !coversAll && !coversHead) return { eligible: false, reason: "Requires All or Head coverage" };
            } else if (feat === "martyr pattern") {
                if (isPowerArmor) return { eligible: false, reason: "Non-Power Armour only" };
                if (hasLoc && !coversAll && !coversArms && !coversBody && !coversLegs) {
                    return { eligible: false, reason: "Requires All, Arms, Body, or Legs coverage" };
                }
            } else if (feat === "noisy fit") {
                if (hasLoc && !coversAll && !coversArms && !coversBody && !coversLegs) {
                    return { eligible: false, reason: "Requires All, Arms, Body, or Legs coverage" };
                }
            } else if (feat === "primitive pattern") {
                if (isPrimitiveArmor) return { eligible: false, reason: "Non-Primitive armour only" };
            }
        }
    }

    // ─── GEAR (Tables 5-1 & 5-2) ───────────────────────────────────────────
    if (tableType === "gear") {
        if (polarity === "positive" && feat === "cooperative machine-spirit") {
            if (craft && craft !== "best") return { eligible: false, reason: "Best Craftsmanship gear only" };
        }
        if (polarity === "negative" && feat === "obstinate machine-spirit") {
            if (craft && craft !== "best") return { eligible: false, reason: "Best Craftsmanship gear only" };
        }
    }

    return { eligible: true };
}

export function getEligiblePatternFeatures(
    tableType: PatternTableType,
    polarity: "positive" | "negative",
    ctx?: PatternItemContext
): PatternFeatureEntry[] {
    return PATTERN_FEATURE_TABLES[tableType][polarity].filter(
        f => getPatternFeatureEligibility(tableType, polarity, f.name, ctx).eligible
    );
}

export function rollRandomPatternFeatures(
    tableType: PatternTableType,
    polarity: "positive" | "negative",
    count: number,
    excludeNames: string[] = [],
    ctx?: PatternItemContext
): PatternFeatureEntry[] {
    const eligiblePool = getEligiblePatternFeatures(tableType, polarity, ctx);
    const pool = eligiblePool.length > 0 ? [...eligiblePool] : [...PATTERN_FEATURE_TABLES[tableType][polarity]];
    const excluded = new Set(excludeNames.map(n => n.toLowerCase()));
    const available = pool.filter(f => !excluded.has(f.name.toLowerCase()));
    const picked: PatternFeatureEntry[] = [];
    while (picked.length < count && available.length > 0) {
        const idx = Math.floor(Math.random() * available.length);
        picked.push(available[idx]);
        available.splice(idx, 1);
    }
    return picked;
}
