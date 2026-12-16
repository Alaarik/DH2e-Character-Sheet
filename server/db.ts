import Database, { type Database as DatabaseType } from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { normalizeCharacterTraits } from './traitUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Works identically from server/ (dev) and dist/server/ (prod) regardless of cwd
const REPO_ROOT = path.basename(path.dirname(__dirname)) === 'dist'
  ? path.resolve(__dirname, '..', '..')
  : path.resolve(__dirname, '..');
const DATA_DIR = path.join(REPO_ROOT, 'data');
const DB_PATH = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(DATA_DIR, 'charsheet.db');

// Ensure data directory exists
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

console.log(`[DB] Using SQLite database at: ${DB_PATH}`);

const db: DatabaseType = new Database(DB_PATH);

// Enable WAL mode for better performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    discord_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    avatar_url TEXT,
    last_login TEXT
  );

  CREATE TABLE IF NOT EXISTS characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    discord_user_id TEXT NOT NULL REFERENCES users(discord_id),
    name TEXT NOT NULL,
    portrait_url TEXT,
    psy_rating INTEGER,
    psyker_type TEXT CHECK(psyker_type IN ('Bound','Unbound','Daemonic')),
    psy_focus INTEGER DEFAULT 0,
    theme_color TEXT DEFAULT '#8b5cf6',
    wounds INTEGER,
    fate_points_current INTEGER,
    fate_points_max INTEGER,
    fatigue INTEGER DEFAULT 0,
    corruption INTEGER DEFAULT 0,
    insanity_points INTEGER DEFAULT 0,
    influence INTEGER DEFAULT 0,
    heretic_pips INTEGER DEFAULT 0,
    corr_khorne INTEGER DEFAULT 0,
    corr_nurgle INTEGER DEFAULT 0,
    corr_slaanesh INTEGER DEFAULT 0,
    corr_tzeentch INTEGER DEFAULT 0,
    corr_scorn INTEGER DEFAULT 0,
    corr_test_30 BOOLEAN DEFAULT 0,
    corr_test_60 BOOLEAN DEFAULT 0,
    corr_test_90 BOOLEAN DEFAULT 0,
    insanity_tests TEXT DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(discord_user_id, name)
  );

  CREATE TABLE IF NOT EXISTS characteristics (
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    abbrev TEXT NOT NULL,
    base INTEGER DEFAULT 0,
    modifier INTEGER DEFAULT 0,
    talent INTEGER DEFAULT 0,
    advances INTEGER DEFAULT 0,
    total INTEGER DEFAULT 0,
    unnatural INTEGER DEFAULT 0,
    bonus INTEGER DEFAULT 0,
    temp_damage INTEGER DEFAULT 0,
    perm_damage INTEGER DEFAULT 0,
    PRIMARY KEY (character_id, abbrev)
  );

  CREATE TABLE IF NOT EXISTS skills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    characteristic TEXT NOT NULL,
    category TEXT DEFAULT 'General',
    talent INTEGER DEFAULT 0,
    trained BOOLEAN DEFAULT 0,
    plus_10 BOOLEAN DEFAULT 0,
    plus_20 BOOLEAN DEFAULT 0,
    plus_30 BOOLEAN DEFAULT 0,
    total INTEGER DEFAULT 0,
    UNIQUE(character_id, name)
  );

  CREATE TABLE IF NOT EXISTS weapons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    alias TEXT,
    display_name TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('Melee','Ranged')),
    family TEXT,
    weapon_class TEXT,
    range TEXT,
    rof TEXT,
    damage TEXT,
    type TEXT,
    pen INTEGER,
    magazine INTEGER,
    qualities TEXT,
    weight TEXT,
    mods TEXT,
    image_url TEXT,
    is_equipped BOOLEAN DEFAULT 0,
    quality TEXT DEFAULT 'Common',
    req_mod INTEGER,
    magazines TEXT DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS powers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    discipline TEXT,
    technique TEXT,
    UNIQUE(character_id, name)
  );

  CREATE TABLE IF NOT EXISTS character_armor (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    location TEXT,
    name TEXT NOT NULL,
    ap INTEGER NOT NULL DEFAULT 0,
    quality TEXT DEFAULT 'Common',
    req_mod INTEGER
  );

  CREATE TABLE IF NOT EXISTS inventory_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    quantity INTEGER DEFAULT 1,
    weight TEXT,
    category TEXT DEFAULT 'Gear',
    quality TEXT DEFAULT 'Common',
    effects TEXT,
    used_with TEXT,
    req_mod INTEGER,
    is_equipped BOOLEAN DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS talents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    specialisation TEXT,
    tier INTEGER DEFAULT 1,
    description TEXT,
    prerequisites TEXT
  );

  CREATE TABLE IF NOT EXISTS xp_purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    advance_level TEXT NOT NULL,
    xp_cost INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS requisition_slip_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    slip_class TEXT NOT NULL CHECK(slip_class IN ('reprobate', 'auric', 'exemplar')),
    delta INTEGER NOT NULL,
    action TEXT NOT NULL,
    mission_name TEXT,
    item_name TEXT,
    outcome TEXT,
    note TEXT,
    req_id TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS xp_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    delta INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    reason TEXT NOT NULL,
    mission_id TEXT,
    actor_discord_id TEXT,
    actor_name TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS influence_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    delta INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    reason TEXT NOT NULL,
    mission_id TEXT,
    req_id TEXT,
    actor_discord_id TEXT,
    actor_name TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS downtime_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    delta INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    reason TEXT NOT NULL,
    mission_id TEXT,
    actor_discord_id TEXT,
    actor_name TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS social_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    delta INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    reason TEXT NOT NULL,
    mission_id TEXT,
    actor_discord_id TEXT,
    actor_name TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

export default db;

// Migrations — add columns that may not exist in older databases
try {
  db.exec(`ALTER TABLE characteristics ADD COLUMN modifier INTEGER DEFAULT 0`);
} catch {
  // Column already exists — safe to ignore
}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN influence INTEGER DEFAULT 0`);
} catch {
  // Column already exists
}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN downtime_actions INTEGER`);
} catch {
  // Column already exists
}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN social_actions INTEGER`);
} catch {
  // Column already exists
}
try {
  db.exec(`ALTER TABLE weapons ADD COLUMN image_url TEXT`);
} catch {
  // Column already exists
}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN current_focus TEXT DEFAULT 'Unfettered'`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN current_push_amount INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN main_discipline TEXT`);
} catch {}
try {
  db.exec(`ALTER TABLE characteristics ADD COLUMN temp_damage INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characteristics ADD COLUMN perm_damage INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN heretic_pips INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN corr_khorne INTEGER DEFAULT 0`);
  db.exec(`ALTER TABLE characters ADD COLUMN corr_nurgle INTEGER DEFAULT 0`);
  db.exec(`ALTER TABLE characters ADD COLUMN corr_slaanesh INTEGER DEFAULT 0`);
  db.exec(`ALTER TABLE characters ADD COLUMN corr_tzeentch INTEGER DEFAULT 0`);
  db.exec(`ALTER TABLE characters ADD COLUMN corr_scorn INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN corr_test_30 BOOLEAN DEFAULT 0`);
  db.exec(`ALTER TABLE characters ADD COLUMN corr_test_60 BOOLEAN DEFAULT 0`);
  db.exec(`ALTER TABLE characters ADD COLUMN corr_test_90 BOOLEAN DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN insanity_tests TEXT DEFAULT '[]'`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN total_xp INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN aptitudes TEXT DEFAULT '[]'`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN traits TEXT DEFAULT '[]'`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN elite_advances TEXT DEFAULT '[]'`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN cybernetics TEXT DEFAULT '[]'`);
} catch {}
try {
  db.exec(`ALTER TABLE talents ADD COLUMN source TEXT`);
} catch {}
try {
  db.exec(`ALTER TABLE weapons ADD COLUMN ammo TEXT DEFAULT '[]'`);
} catch {}
try {
  db.exec(`ALTER TABLE character_armor ADD COLUMN mods TEXT DEFAULT '[]'`);
} catch {}
try {
  db.exec(`ALTER TABLE weapons ADD COLUMN is_equipped BOOLEAN DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE inventory_items ADD COLUMN quality TEXT DEFAULT 'Common'`);
} catch {}
try {
  db.exec(`ALTER TABLE inventory_items ADD COLUMN effects TEXT`);
} catch {}
try {
  db.exec(`ALTER TABLE inventory_items ADD COLUMN used_with TEXT`);
} catch {}
try {
  db.exec(`ALTER TABLE weapons ADD COLUMN quality TEXT DEFAULT 'Common'`);
} catch {}
try {
  db.exec(`ALTER TABLE character_armor ADD COLUMN quality TEXT DEFAULT 'Common'`);
} catch {}
try {
  db.exec(`ALTER TABLE weapons ADD COLUMN current_ammo INTEGER`);
} catch {}
try {
  db.exec(`ALTER TABLE weapons ADD COLUMN magazines TEXT DEFAULT '[]'`);
} catch {}
try {
  db.exec(`ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'player'`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN chargen_log TEXT`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN psychic_potential INTEGER DEFAULT 4`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN armour_monger_maintained INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN wounds_max INTEGER`);
  db.exec(`UPDATE characters SET wounds_max = wounds WHERE wounds_max IS NULL AND wounds IS NOT NULL`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN sound_const_wounds INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN req_slips_reprobate INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN req_slips_auric INTEGER DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE characters ADD COLUMN req_slips_exemplar INTEGER DEFAULT 0`);
} catch {}
try {
  // Migrate character_armor to remove UNIQUE constraint and location CHECK
  // SQLite doesn't support DROP CONSTRAINT, so we must recreate the table
  // We check if it still has the UNIQUE index. If so, we migrate.
  const pragma = db.prepare(`PRAGMA index_list('character_armor')`).all() as any[];
  const hasUnique = pragma.some(p => p.unique === 1);
  
  if (hasUnique) {
    db.exec(`
      CREATE TABLE character_armor_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
        location TEXT,
        name TEXT NOT NULL,
        ap INTEGER NOT NULL DEFAULT 0,
        quality TEXT DEFAULT 'Common',
        mods TEXT DEFAULT '[]',
        req_mod INTEGER
      );
      INSERT INTO character_armor_new (id, character_id, location, name, ap, quality, mods) SELECT id, character_id, location, name, ap, quality, mods FROM character_armor;
      DROP TABLE character_armor;
      ALTER TABLE character_armor_new RENAME TO character_armor;
    `);
  }
} catch (e) {
  console.error("Failed to migrate armor table", e);
}
try {
  db.exec(`ALTER TABLE weapons ADD COLUMN req_mod INTEGER`);
} catch {}
try {
  db.exec(`ALTER TABLE character_armor ADD COLUMN req_mod INTEGER`);
} catch {}
try {
  db.exec(`ALTER TABLE inventory_items ADD COLUMN req_mod INTEGER`);
} catch {}
try {
  db.exec(`ALTER TABLE inventory_items ADD COLUMN is_equipped BOOLEAN DEFAULT 0`);
} catch {}
try {
  db.exec(`ALTER TABLE inventory_items ADD COLUMN container TEXT`);
} catch {}
try {
  db.exec(`ALTER TABLE weapons ADD COLUMN container TEXT`);
} catch {}
try {
  db.exec(`ALTER TABLE character_armor ADD COLUMN container TEXT`);
} catch {}

// Idempotent migration: normalize Tested on Terra, reclassify non-trait Features, stack Not Quite Human (X),
// and ensure all 7 mandatory G-1289 character generation Features exist on every Character Sheet
try {
  const rows = db.prepare(`SELECT id, traits FROM characters`).all() as { id: number; traits: string | null }[];
  const updateTraits = db.prepare(`UPDATE characters SET traits = ? WHERE id = ?`);

  for (const row of rows) {
    let parsed: any[] = [];
    if (row.traits && row.traits.trim()) {
      try {
        const p = JSON.parse(row.traits);
        if (Array.isArray(p)) parsed = p;
      } catch {
        continue;
      }
    }

    const { traits: normalized, changed } = normalizeCharacterTraits(parsed);
    if (changed || !row.traits || !row.traits.trim()) {
      updateTraits.run(JSON.stringify(normalized), row.id);
    }
  }
} catch (e) {
  console.error('Failed to normalize character traits/features', e);
}

/**
 * Passion's 2.5E Sound Constitution (dh25.txt:677-680):
 * Grants Wounds equal to Toughness Bonus (TB, including Unnatural Toughness),
 * dynamically recalculated whenever Sound Constitution is gained/lost or TB changes.
 */
export function syncSoundConstitutionWounds(charId: number): { applied: number; delta: number } {
  const char = db.prepare(
    `SELECT wounds, wounds_max, sound_const_wounds FROM characters WHERE id = ?`
  ).get(charId) as { wounds: number | null; wounds_max: number | null; sound_const_wounds: number | null } | undefined;
  if (!char) return { applied: 0, delta: 0 };
  if (char.wounds === null && char.wounds_max === null) return { applied: 0, delta: 0 };

  const hasTalent = Boolean(
    db.prepare(
      `SELECT 1 FROM talents WHERE character_id = ? AND (LOWER(TRIM(name)) = 'sound constitution' OR LOWER(TRIM(name)) LIKE 'sound constitution (%') LIMIT 1`
    ).get(charId)
  );

  const tRow = db.prepare(
    `SELECT total, unnatural FROM characteristics WHERE character_id = ? AND UPPER(abbrev) = 'T' LIMIT 1`
  ).get(charId) as { total: number | null; unnatural: number | null } | undefined;

  const tb = tRow
    ? Math.max(0, Math.floor(Math.max(0, Number(tRow.total) || 0) / 10) + (Number(tRow.unnatural) || 0))
    : 0;

  const targetBonus = hasTalent ? tb : 0;
  const prevBonus = Number(char.sound_const_wounds ?? 0) || 0;
  const delta = targetBonus - prevBonus;

  if (delta !== 0) {
    const baseMax = char.wounds_max !== null && char.wounds_max !== undefined
      ? Number(char.wounds_max)
      : Number(char.wounds ?? 0);
    const baseCur = Number(char.wounds ?? baseMax);
    const nextMax = Math.max(0, baseMax + delta);
    let nextCur = baseCur + delta;
    if (delta < 0 && baseCur <= baseMax && nextCur > nextMax) {
      nextCur = nextMax;
    }
    db.prepare(
      `UPDATE characters SET wounds = ?, wounds_max = ?, sound_const_wounds = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(nextCur, nextMax, targetBonus, charId);
  }

  return { applied: targetBonus, delta };
}

// Idempotent startup sync: apply 2.5E Sound Constitution (+TB Wounds) to any existing characters who already have it
try {
  const scChars = db.prepare(`
    SELECT DISTINCT c.id
    FROM characters c
    LEFT JOIN talents t ON t.character_id = c.id AND (LOWER(TRIM(t.name)) = 'sound constitution' OR LOWER(TRIM(t.name)) LIKE 'sound constitution (%')
    WHERE t.id IS NOT NULL OR COALESCE(c.sound_const_wounds, 0) != 0
  `).all() as { id: number }[];
  for (const row of scChars) {
    syncSoundConstitutionWounds(row.id);
  }
} catch (e) {
  console.error('Failed to sync Sound Constitution wounds on startup', e);
}
