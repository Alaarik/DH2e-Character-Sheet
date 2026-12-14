export interface ArmorSetPiece {
  name: string;
  location: 'Head' | 'Body' | 'Arms' | 'Legs';
  ap: number;
  weightKg: number;
  availability: string;
}

/**
 * Modular multi-piece full-body armor sets that split into 4 individual pieces
 * (Head, Body, Arms, Legs) when added or requisitioned so individual pieces can
 * be equipped or traded in separately.
 *
 * Single-piece / sealed suits (Survival Suit, Void Suit, Power Armour, Synskin,
 * Mould Suit, Flak Cloak/Uniform, Mesh Cloak, Chainmail Suit, etc.) are intentionally
 * omitted and remain indivisible single items.
 */
export const ARMOR_SET_COMPONENTS: Record<string, ArmorSetPiece[]> = {
  'imperial guard flak armour': [
    { name: 'Flak Helmet', location: 'Head', ap: 4, weightKg: 2, availability: 'Common' },
    { name: 'Flak Vest', location: 'Body', ap: 4, weightKg: 5, availability: 'Common' },
    { name: 'Flak Gauntlets', location: 'Arms', ap: 4, weightKg: 1, availability: 'Common' },
    { name: 'Flak Greaves', location: 'Legs', ap: 4, weightKg: 3, availability: 'Common' },
  ],
  'imperial guard flak armor': [
    { name: 'Flak Helmet', location: 'Head', ap: 4, weightKg: 2, availability: 'Common' },
    { name: 'Flak Vest', location: 'Body', ap: 4, weightKg: 5, availability: 'Common' },
    { name: 'Flak Gauntlets', location: 'Arms', ap: 4, weightKg: 1, availability: 'Common' },
    { name: 'Flak Greaves', location: 'Legs', ap: 4, weightKg: 3, availability: 'Common' },
  ],
  'enforcer light carapace': [
    { name: 'Light Carapace Helmet', location: 'Head', ap: 5, weightKg: 2, availability: 'Scarce' },
    { name: 'Light Carapace Chestplate', location: 'Body', ap: 5, weightKg: 6, availability: 'Scarce' },
    { name: 'Light Carapace Gauntlets', location: 'Arms', ap: 5, weightKg: 1.5, availability: 'Scarce' },
    { name: 'Light Carapace Greaves', location: 'Legs', ap: 5, weightKg: 3.5, availability: 'Scarce' },
  ],
  'militarum tempestus carapace': [
    { name: 'Carapace Helm', location: 'Head', ap: 6, weightKg: 2, availability: 'Rare' },
    { name: 'Carapace Chestplate', location: 'Body', ap: 6, weightKg: 7, availability: 'Rare' },
    { name: 'Carapace Gauntlets', location: 'Arms', ap: 6, weightKg: 2, availability: 'Rare' },
    { name: 'Carapace Greaves', location: 'Legs', ap: 6, weightKg: 4, availability: 'Rare' },
  ],
  'feudal world plate': [
    { name: 'Feudal World Plate Helmet', location: 'Head', ap: 5, weightKg: 5, availability: 'Scarce' },
    { name: 'Feudal World Plate Cuirass', location: 'Body', ap: 5, weightKg: 11, availability: 'Scarce' },
    { name: 'Feudal World Plate Gauntlets', location: 'Arms', ap: 5, weightKg: 3, availability: 'Scarce' },
    { name: 'Feudal World Plate Greaves', location: 'Legs', ap: 5, weightKg: 6, availability: 'Scarce' },
  ],
  'civitas full body armour': [
    { name: 'Civitas Full Body Helmet', location: 'Head', ap: 3, weightKg: 1.5, availability: 'Plentiful' },
    { name: 'Civitas Full Body Vest', location: 'Body', ap: 3, weightKg: 4, availability: 'Plentiful' },
    { name: 'Civitas Full Body Gauntlets', location: 'Arms', ap: 3, weightKg: 1, availability: 'Plentiful' },
    { name: 'Civitas Full Body Greaves', location: 'Legs', ap: 3, weightKg: 2, availability: 'Plentiful' },
  ],
  'civitas full body armor': [
    { name: 'Civitas Full Body Helmet', location: 'Head', ap: 3, weightKg: 1.5, availability: 'Plentiful' },
    { name: 'Civitas Full Body Vest', location: 'Body', ap: 3, weightKg: 4, availability: 'Plentiful' },
    { name: 'Civitas Full Body Gauntlets', location: 'Arms', ap: 3, weightKg: 1, availability: 'Plentiful' },
    { name: 'Civitas Full Body Greaves', location: 'Legs', ap: 3, weightKg: 2, availability: 'Plentiful' },
  ],
  'scrap full body armor': [
    { name: 'Scrap Full Body Helmet', location: 'Head', ap: 3, weightKg: 3, availability: 'Common' },
    { name: 'Scrap Full Body Chestplate', location: 'Body', ap: 3, weightKg: 6, availability: 'Common' },
    { name: 'Scrap Full Body Gauntlets', location: 'Arms', ap: 3, weightKg: 1.5, availability: 'Common' },
    { name: 'Scrap Full Body Greaves', location: 'Legs', ap: 3, weightKg: 2.5, availability: 'Common' },
  ],
  'scrap full body armour': [
    { name: 'Scrap Full Body Helmet', location: 'Head', ap: 3, weightKg: 3, availability: 'Common' },
    { name: 'Scrap Full Body Chestplate', location: 'Body', ap: 3, weightKg: 6, availability: 'Common' },
    { name: 'Scrap Full Body Gauntlets', location: 'Arms', ap: 3, weightKg: 1.5, availability: 'Common' },
    { name: 'Scrap Full Body Greaves', location: 'Legs', ap: 3, weightKg: 2.5, availability: 'Common' },
  ],
};

function normArmorName(name: string): string {
  return String(name || '')
    .replace(/\s*\((?:poor|common|good|best)(?:\s+craftsmanship)?\)\s*$/i, '')
    .trim()
    .toLowerCase();
}

export function lookupArmorSetComponents(armorName: string): ArmorSetPiece[] | null {
  return ARMOR_SET_COMPONENTS[normArmorName(armorName)] || null;
}

const PIECE_BY_NAME: Map<string, ArmorSetPiece> = (() => {
  const map = new Map<string, ArmorSetPiece>();
  for (const pieces of Object.values(ARMOR_SET_COMPONENTS)) {
    for (const p of pieces) {
      map.set(p.name.toLowerCase(), p);
    }
  }
  return map;
})();

export function lookupArmorSetPiece(itemName: string): ArmorSetPiece | null {
  return PIECE_BY_NAME.get(normArmorName(itemName)) || null;
}
