import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware/auth.js';

const router = Router();
router.use(authMiddleware);

// Cache configurations
let cachedPowers: any[] | null = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

export function clearPowersCache(): void {
  cachedPowers = null;
  lastFetchTime = 0;
}

const POWERS_CSV_URL = 'https://docs.google.com/spreadsheets/d/1lyE5dr0l18JeUxGj_jrkZ0P4bhj2VgYJbB3Oy5-0CrA/export?format=csv&gid=1431635962';

/**
 * Verbatim Passion 2.5E Psychic Power tree parent prerequisites (Root Power -> Technique chain).
 * The Google Sheet CSV omits the "; <Parent Power>" suffix on many powers; enriching here ensures
 * players must purchase a Discipline's Root power (and intermediate tree powers) before downstream powers.
 */
const POWER_PARENT_PREREQS: Record<string, string> = {
  // === BIOMANCY (Root: Influence) ===
  'distortion': 'Influence',
  'cloud senses': 'Distortion',
  'deprive senses': 'Cloud Senses',
  'enrage': 'Cloud Senses',
  'truth seeker': 'Influence',
  'trusting aura': 'Truth Seeker',
  'obsession': 'Trusting Aura',
  'enfeeble': 'Influence',
  'drain vigour': 'Enfeeble',
  'life leech': 'Drain Vigour',
  'choke': 'Influence',
  'last breath': 'Choke',
  'mass asphyxiation': 'Choke',
  'annihilate': 'Last Breath',
  'agony': 'Influence',
  'blood boil': 'Agony',
  'haemorrhage': 'Blood Boil',
  'mass exsanguination': 'Blood Boil',
  'open wounds': 'Agony',
  'mass mortification': 'Open Wounds',

  // === BIOMANCY (Root: Invigorate) ===
  'mutable features': 'Invigorate',
  'enhanced senses': 'Mutable Features',
  'cellular control': 'Enhanced Senses',
  'shape flesh': 'Cellular Control',
  'warp speed': 'Cellular Control',
  'smite': 'Invigorate',
  'lightning storm': 'Smite',
  'lightning field': 'Smite',
  'lightning pulse': 'Lightning Field',
  'iron arm': 'Invigorate',
  'chitinous shell': 'Iron Arm',
  'chitinous weapon': 'Iron Arm',
  'the flesh is strong': 'Chitinous Shell or Chitinous Weapon',

  // === BIOMANCY (Root: Staunch Bleeding) ===
  'seal wounds': 'Staunch Bleeding',
  'restitute': 'Seal Wounds',
  'return to reason': 'Restitute',
  'warp regeneration': 'Restitute',
  'dull pain': 'Staunch Bleeding',
  'siphon poison': 'Dull Pain',
  'purge sickness': 'Siphon Poison',
  'induce toxins': 'Siphon Poison',
  'mass dysregulation': 'Induce Toxins',
  'expel corruption': 'Purge Sickness',
  'arrest death': 'Staunch Bleeding',
  'mask life': 'Arrest Death',
  'mask death': 'Mask Life',
  'thanatic galvanism': 'Arrest Death',
  'thanatic recall': 'Thanatic Galvanism',
  'galvanise the dead': 'Thanatic Galvanism',
  'the vengeful dead': 'Thanatic Galvanism',

  // === DIVINATION (Root: Precognition) ===
  'fortune': 'Precognition',
  'wring fortune': 'Fortune',
  'misfortune': 'Wring Fortune',
  'prescience': 'Precognition',
  'perfect strike': 'Prescience',
  'perfect timing': 'Perfect Strike',
  'foreboding': 'Prescience',
  'forewarning': 'Foreboding',
  'fulcrum': 'Precognition',
  'portent': 'Fulcrum',
  'pivot': 'Fulcrum',
  'foreordain': 'Portent',
  'turning point': 'Pivot',
  'kairos': 'Foreordain or Turning Point',

  // === DIVINATION (Root: Aura Reading) ===
  'personal augury': 'Aura Reading',
  'augury': 'Personal Augury',
  'grand augury': 'Augury',
  'psychometry': 'Aura Reading',
  'séance': 'Psychometry',
  'seance': 'Psychometry',
  'lift the veil': 'Séance',

  // === DIVINATION (Root: Warp Perception) ===
  'glimpse': 'Warp Perception',
  'scrier\'s gaze': 'Glimpse',
  'scrier’s gaze': 'Glimpse',
  'eye of the seer': 'Scrier’s Gaze',
  'dowsing': 'Warp Perception',
  'far sight': 'Dowsing',
  'trace the thread': 'Far Sight',

  // === PYROMANCY (Root: Call Flame) ===
  'spray flame': 'Call Flame',
  'flame breath': 'Spray Flame',
  'molten beam': 'Flame Breath',
  'firebolt': 'Call Flame',
  'sun sear': 'Firebolt',
  'star fire': 'Firebolt',
  'star burst': 'Star Fire',
  'star sear': 'Sun Sear',
  'spontaneous combustion': 'Call Flame',
  'immolate': 'Spontaneous Combustion',
  'mass combustion': 'Spontaneous Combustion',
  'holocaust': 'Immolate',
  'pyre': 'Call Flame',
  'flash fire': 'Pyre',
  'inferno': 'Flash Fire',

  // === PYROMANCY (Root: Endure Flame) ===
  'firefists': 'Endure Flame',
  'molten fists': 'Firefists',
  'fiery form': 'Molten Fists',
  'flare shield': 'Endure Flame',
  'fire shield': 'Flare Shield',
  'flare phalanx': 'Fire Shield',

  // === PYROMANCY (Root: Manipulate Flame) ===
  'sculpt flame': 'Manipulate Flame',
  'wall of flame': 'Sculpt Flame',
  'calefaction': 'Sculpt Flame',
  'liquefaction': 'Calefaction',
  'cauterize': 'Manipulate Flame',
  'light of fire': 'Cauterize',
  'calcination of the soul': 'Light of Fire',
  'hoarfrost': 'Manipulate Flame',
  'spray frost': 'Hoarfrost',
  'ice shards': 'Spray Frost',
  'ice lance': 'Ice Shards',
  'blizzard': 'Ice Shards',
  'endure frost': 'Hoarfrost',
  'winter\'s grasp': 'Endure Frost',
  'winter’s grasp': 'Endure Frost',
  'rime armour': 'Endure Frost',
  'frost form': 'Winter’s Grasp or Rime Armour',
  'flashfreeze': 'Hoarfrost',
  'sculpt ice': 'Flashfreeze',
  'killing cold': 'Flashfreeze',
  'whiteout': 'Hoarfrost',
  'heart of winter': 'Killing Cold',
};

function enrichPowerPrerequisite(name: string, rawPrereq: string | null): string | null {
  const cleanPrereq = rawPrereq?.trim() || '';
  if (cleanPrereq.includes(';')) return cleanPrereq;
  const parent = POWER_PARENT_PREREQS[name.trim().toLowerCase()];
  if (!parent) return cleanPrereq || null;
  if (!cleanPrereq || cleanPrereq === '-' || cleanPrereq.toLowerCase() === 'none') {
    return `None; ${parent}`;
  }
  return `${cleanPrereq}; ${parent}`;
}

function parseCsvRows(csvText: string): string[][] {
  return csvText.split('\n').map(line => {
    const row: string[] = [];
    let currentCell = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        row.push(currentCell.trim());
        currentCell = '';
      } else if (char !== '\r') {
        currentCell += char;
      }
    }
    row.push(currentCell.trim());
    return row;
  });
}

async function fetchTemplates() {
  const res = await fetch(POWERS_CSV_URL);

  if (!res.ok) {
    throw new Error('Failed to fetch from Google Sheets');
  }

  const text = await res.text();
  const rows = parseCsvRows(text);
  const templates: any[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 10 || !r[0]) continue;
    templates.push({
      name: r[0],
      discipline: r[1] || null,
      technique: r[2] || null,
      xp_cost: parseInt(r[3], 10) || 0,
      prerequisite: enrichPowerPrerequisite(r[0], r[4] || null),
      test: r[6] || null,
      mod: r[7] || null,
      opposed: r[8] || null,
      action: r[11] || null,
      sustain: r[12] || null,
      effect: r[13] || null,
      range: r[14] || null,
      radius: r[15] || null,
      damage: r[17] || null,
      damage_type: r[18] || null,
      pen: r[19] || null,
      special: r[20] || null
    });
  }

  return templates;
}

// GET /api/powers/templates
router.get('/templates', async (req: Request, res: Response) => {
  const forceRefresh = req.query.refresh === 'true';
  const now = Date.now();

  if (forceRefresh || !cachedPowers || (now - lastFetchTime) > CACHE_TTL_MS) {
    try {
      cachedPowers = await fetchTemplates();
      lastFetchTime = now;
      console.log(`[Powers] Fetched ${cachedPowers.length} templates from Google Sheets`);
    } catch (err) {
      console.error('[Powers] Failed to fetch layout:', err);
      if (!cachedPowers) {
        return res.status(502).json({ error: 'Failed to fetch templates from upstream' });
      }
    }
  }

  res.json(cachedPowers);
});

export default router;
