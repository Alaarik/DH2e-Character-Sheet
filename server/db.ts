import Database, { type Database as DatabaseType } from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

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
    quality TEXT DEFAULT 'Common'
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
    quality TEXT DEFAULT 'Common'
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
    used_with TEXT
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
        mods TEXT DEFAULT '[]'
      );
      INSERT INTO character_armor_new SELECT id, character_id, location, name, ap, quality, mods FROM character_armor;
      DROP TABLE character_armor;
      ALTER TABLE character_armor_new RENAME TO character_armor;
    `);
  }
} catch (e) {
  console.error("Failed to migrate armor table", e);
}

// Idempotent migration: normalize Tested on Terra, reclassify non-trait Features, and stack Not Quite Human (X)
try {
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
  const NOT_QUITE_HUMAN_DEFAULT_DESC =
    'Suffer a -10 penalty per rank to Fellowship tests when interacting with baseline humans, and they gain a +10 bonus per rank to Scrutiny tests against you.';

  const rows = db.prepare(`SELECT id, traits FROM characters WHERE traits IS NOT NULL AND traits != ''`).all() as { id: number; traits: string }[];
  const updateTraits = db.prepare(`UPDATE characters SET traits = ? WHERE id = ?`);

  for (const row of rows) {
    let parsed: any[];
    try {
      const p = JSON.parse(row.traits);
      if (!Array.isArray(p)) continue;
      parsed = p;
    } catch {
      continue;
    }

    let changed = false;
    const cleaned: any[] = [];
    let nqhTotal = 0;
    let nqhDesc = '';
    let hasTestedOnTerra = false;

    for (const rawItem of parsed) {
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
      const nqhMatch = rawName.match(/^not\s+quite\s+human(?:\s*\((\d+)\))?$/i);
      if (nqhMatch) {
        const count = nqhMatch[1] ? parseInt(nqhMatch[1], 10) : 1;
        nqhTotal += Math.max(1, count);
        if (item.description && String(item.description).trim().length > nqhDesc.length) {
          nqhDesc = String(item.description).trim();
        }
        if (!nqhMatch[1] || item.type === 'ability') changed = true;
        continue;
      }

      // Reclassify known custom/background features out of Traits into Features (type: 'ability')
      if (item.type !== 'ability' && item.type !== 'divination' && FEATURE_NAMES_TO_RECLASSIFY.has(lower)) {
        item.type = 'ability';
        changed = true;
      }

      cleaned.push(item);
    }

    if (nqhTotal > 0) {
      // Check if stacking collapsed multiple entries
      const origNqhCount = parsed.filter((x: any) =>
        /^not\s+quite\s+human(?:\s*\(\d+\))?$/i.test(String(typeof x === 'string' ? x : x?.name || '').trim())
      ).length;
      if (origNqhCount > 1 || !nqhDesc) changed = true;
      cleaned.unshift({
        name: `Not Quite Human (${nqhTotal})`,
        description: nqhDesc || NOT_QUITE_HUMAN_DEFAULT_DESC,
      });
    }

    if (changed) {
      updateTraits.run(JSON.stringify(cleaned), row.id);
    }
  }
} catch (e) {
  console.error('Failed to normalize character traits/features', e);
}
