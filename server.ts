import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.resolve(__dirname, 'brutal_era.db');

function configureDatabase(targetDb: DatabaseSync) {
  targetDb.exec('PRAGMA busy_timeout = 5000;');
  targetDb.exec('PRAGMA foreign_keys = ON;');
  targetDb.exec('PRAGMA journal_mode = DELETE;');
  targetDb.exec('PRAGMA synchronous = NORMAL;');
}

function rescueDatabaseSnapshot(dbPath: string): Record<string, Record<string, unknown>[]> | null {
  if (!fs.existsSync(dbPath)) return null;
  let reader: DatabaseSync | null = null;
  try {
    reader = new DatabaseSync(dbPath);
    const tables = [
      'users',
      'sessions',
      'tournaments',
      'registrations',
      'registration_slots',
      'transactions',
      'wallet_requests',
      'tickets',
      'faqs',
      'notifications',
      'app_settings',
      'promo_banners',
      'audit_logs',
      'referrals',
      'leaderboard_entries',
      'user_badges',
      'match_points_table',
    ];
    const snapshot: Record<string, Record<string, unknown>[]> = {};
    for (const table of tables) {
      try {
        snapshot[table] = reader.prepare(`SELECT * FROM ${table}`).all() as Record<
          string,
          unknown
        >[];
      } catch {
        snapshot[table] = [];
      }
    }
    return snapshot;
  } catch {
    return null;
  } finally {
    try {
      reader?.close();
    } catch {
      // Ignore close error on damaged handle
    }
  }
}

function removeDatabaseFiles(dbPath: string) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}

function openHealthyDatabase(): {
  db: DatabaseSync;
  rescuedSnapshot: Record<string, Record<string, unknown>[]> | null;
} {
  let candidate: DatabaseSync | null = null;
  try {
    candidate = new DatabaseSync(DB_PATH);
    configureDatabase(candidate);
    candidate.exec(`
      CREATE TABLE IF NOT EXISTS _db_health (id INTEGER PRIMARY KEY);
      INSERT OR REPLACE INTO _db_health (id) VALUES (1);
    `);
    return { db: candidate, rescuedSnapshot: null };
  } catch (err) {
    console.warn('Recovering SQLite database after I/O or WAL issue:', err);
    try {
      candidate?.close();
    } catch {
      // Ignore
    }
    const rescuedSnapshot = rescueDatabaseSnapshot(DB_PATH);
    removeDatabaseFiles(DB_PATH);
    const fresh = new DatabaseSync(DB_PATH);
    configureDatabase(fresh);
    fresh.exec(`
      CREATE TABLE IF NOT EXISTS _db_health (id INTEGER PRIMARY KEY);
      INSERT OR REPLACE INTO _db_health (id) VALUES (1);
    `);
    return { db: fresh, rescuedSnapshot };
  }
}

const { db, rescuedSnapshot } = openHealthyDatabase();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      identifier TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      ign TEXT NOT NULL,
      uid TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      wallet_balance INTEGER NOT NULL DEFAULT 0,
      notify_reminders INTEGER NOT NULL DEFAULT 1,
      sound_haptics INTEGER NOT NULL DEFAULT 1,
      card_view TEXT NOT NULL DEFAULT 'detailed',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tournaments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      mode TEXT NOT NULL,
      format TEXT NOT NULL,
      map TEXT NOT NULL,
      entry_type TEXT NOT NULL,
      entry_fee INTEGER NOT NULL DEFAULT 0,
      prize_pool INTEGER NOT NULL DEFAULT 0,
      prize_table_json TEXT NOT NULL DEFAULT '[]',
      start_time TEXT NOT NULL,
      total_slots INTEGER NOT NULL,
      joined_slots INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Upcoming',
      rules TEXT NOT NULL,
      featured INTEGER NOT NULL DEFAULT 0,
      image_url TEXT NOT NULL DEFAULT '',
      room_id TEXT NOT NULL DEFAULT '',
      room_password TEXT NOT NULL DEFAULT '',
      room_locked INTEGER NOT NULL DEFAULT 0,
      winner_summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slot_number INTEGER NOT NULL,
      team_name TEXT NOT NULL DEFAULT '',
      ign TEXT NOT NULL,
      uid TEXT NOT NULL,
      teammates_json TEXT NOT NULL DEFAULT '[]',
      joined_at TEXT NOT NULL,
      UNIQUE(tournament_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS registration_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      slot_number INTEGER NOT NULL,
      UNIQUE(tournament_id, slot_number)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Completed',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallet_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      method TEXT NOT NULL,
      account_detail TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      admin_note TEXT NOT NULL DEFAULT '',
      screenshot_url TEXT NOT NULL DEFAULT '',
      transaction_id INTEGER,
      created_at TEXT NOT NULL,
      resolved_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      match_id TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      admin_reply TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Open',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS faqs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promo_banners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      tag TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT 'All',
      link_url TEXT NOT NULL DEFAULT '',
      button_label TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      accent TEXT NOT NULL DEFAULT 'crimson',
      image_url TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS referrals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      referred_user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      referral_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      qualifying_rule TEXT NOT NULL DEFAULT 'first_match',
      reward_amount INTEGER NOT NULL DEFAULT 0,
      referee_bonus_amount INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      completed_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS leaderboard_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'Weekly',
      player_name TEXT NOT NULL,
      ign TEXT NOT NULL,
      team_name TEXT NOT NULL DEFAULT '',
      wins INTEGER NOT NULL DEFAULT 0,
      kills INTEGER NOT NULL DEFAULT 0,
      points INTEGER NOT NULL DEFAULT 0,
      bc_earned INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_badges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      badge_key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'gold',
      granted_by INTEGER NOT NULL DEFAULT 0,
      granted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS match_points_table (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      rank_order INTEGER NOT NULL DEFAULT 0,
      team_name TEXT NOT NULL DEFAULT '',
      ign TEXT NOT NULL,
      uid TEXT NOT NULL DEFAULT '',
      kills INTEGER NOT NULL DEFAULT 0,
      placement_points INTEGER NOT NULL DEFAULT 0,
      total_points INTEGER NOT NULL DEFAULT 0,
      bc_reward INTEGER NOT NULL DEFAULT 0,
      updated_by INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const ensureColumn = (table: string, column: string, definition: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  };
  ensureColumn('users', 'is_suspended', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('users', 'firebase_uid', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'staff_permissions_json', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn('users', 'referral_code', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'avatar_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'bio', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('users', 'pinned_badges_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('users', 'matches_played', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('users', 'wins_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('users', 'kills_count', 'INTEGER NOT NULL DEFAULT 0');
  const tournamentColsBeforeMigrate = db
    .prepare('PRAGMA table_info(tournaments)')
    .all() as { name: string }[];
  const hadPrizesCreditedCol = tournamentColsBeforeMigrate.some((c) => c.name === 'prizes_credited');

  ensureColumn('tournaments', 'image_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('tournaments', 'prize_table_json', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('tournaments', 'room_locked', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('tournaments', 'pending_winner_summary', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('tournaments', 'has_draft_result', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('tournaments', 'prizes_credited', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('tournaments', 'prizes_credited_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('tournaments', 'mvp_user_id', 'INTEGER');
  ensureColumn('tournaments', 'mvp_ign', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('promo_banners', 'image_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('promo_banners', 'link_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('promo_banners', 'button_label', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('promo_banners', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('wallet_requests', 'screenshot_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'slots_count', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('registrations', 'fee_paid', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('match_points_table', 'rank_order', 'INTEGER NOT NULL DEFAULT 0');

  if (!hadPrizesCreditedCol) {
    db.exec(
      "UPDATE tournaments SET prizes_credited = 1 WHERE status = 'Completed' AND winner_summary != '' AND prizes_credited = 0"
    );
  }

  // Backfill default prize tables for legacy rows that have not explicitly configured one
  const emptyPrizeRows = db
    .prepare("SELECT id, format, prize_pool FROM tournaments WHERE prize_table_json = ''")
    .all() as { id: number; format: string; prize_pool: number }[];
  if (emptyPrizeRows.length > 0) {
    const updatePrizeStmt = db.prepare('UPDATE tournaments SET prize_table_json = ? WHERE id = ?');
    for (const r of emptyPrizeRows) {
      updatePrizeStmt.run(
        JSON.stringify(buildDefaultPrizeTable(String(r.format), Number(r.prize_pool))),
        r.id
      );
    }
  }

  // Upgrade legacy 'admin' role to 'owner' (Super Admin)
  db.exec("UPDATE users SET role = 'owner' WHERE role = 'admin'");

  const ensureSetting = db.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)');
  ensureSetting.run('telegram_url', 'https://t.me/brutalera_esports');
  ensureSetting.run('instagram_url', 'https://instagram.com/brutalera.gg');
  ensureSetting.run('whatsapp_url', 'https://wa.me/919999999999');
  ensureSetting.run('discord_url', 'https://discord.gg/brutalera');
  ensureSetting.run('support_email', 'support@brutalera.gg');
  ensureSetting.run('brand_emblem_url', '');
  ensureSetting.run('brand_banner_url', '');
  ensureSetting.run('brand_app_name', 'ROYAL ESPORTS');
  ensureSetting.run('brand_short_tag', 'RE');
  ensureSetting.run('brand_tagline', 'Dominate the Arena');
  ensureSetting.run('brand_currency_name', 'Brutal Coins');
  ensureSetting.run('brand_currency_symbol', 'BC');
  ensureSetting.run('brand_accent_color', '#7C3AED');
  ensureSetting.run('client_clean_mode', '0');
  ensureSetting.run('mode_image_br', '');
  ensureSetting.run('mode_image_cs', '');
  ensureSetting.run('mode_image_lw', '');
  ensureSetting.run('mode_image_free', '');
  ensureSetting.run('mode_image_all', '');
  ensureSetting.run('referral_enabled', '1');
  ensureSetting.run('referral_reward_bc', '100');
  ensureSetting.run('referral_referee_bonus_bc', '50');
  ensureSetting.run('referral_qualifying_rule', 'first_match');
  ensureSetting.run('signup_bonus_bc', '0');
  ensureSetting.run('platform_recovery_key_hash', '');
  ensureSetting.run('super_admin_karan_initialized', '0');
  ensureSetting.run('royal_esports_rebrand_v1', '0');

  const rebrandRow = db
    .prepare("SELECT value FROM app_settings WHERE key = 'royal_esports_rebrand_v1'")
    .get() as { value: string } | undefined;
  if (rebrandRow?.value !== '1') {
    db.exec(`
      UPDATE app_settings
        SET value = 'ROYAL ESPORTS'
        WHERE key = 'brand_app_name' AND (TRIM(value) = '' OR LOWER(TRIM(value)) = 'brutal era');
      UPDATE app_settings
        SET value = 'RE'
        WHERE key = 'brand_short_tag' AND (TRIM(value) = '' OR UPPER(TRIM(value)) = 'BE');
      UPDATE promo_banners
        SET subtitle = REPLACE(subtitle, 'Brutal Era', 'ROYAL ESPORTS')
        WHERE subtitle LIKE '%Brutal Era%';
      UPDATE faqs
        SET answer = REPLACE(answer, 'Brutal Era', 'ROYAL ESPORTS')
        WHERE answer LIKE '%Brutal Era%';
      UPDATE tournaments
        SET title = REPLACE(title, 'Brutal Era', 'ROYAL ESPORTS'),
            rules = REPLACE(rules, 'Brutal Era', 'ROYAL ESPORTS')
        WHERE title LIKE '%Brutal Era%' OR rules LIKE '%Brutal Era%';
    `);
    db.prepare(
      "INSERT INTO app_settings (key, value) VALUES ('royal_esports_rebrand_v1', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"
    ).run();
  }

  if (rescuedSnapshot && (rescuedSnapshot.users?.length ?? 0) > 0) {
    restoreSnapshot(rescuedSnapshot);
    db.exec("UPDATE users SET role = 'owner' WHERE role = 'admin'");
  }

  const clientCleanRow = db
    .prepare("SELECT value FROM app_settings WHERE key = 'client_clean_mode'")
    .get() as { value: string } | undefined;
  const isClientCleanMode = clientCleanRow?.value === '1';

  const userCount = (db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number }).count;
  if (userCount === 0) {
    seedInitialData();
  }

  // One-time initialization / migration for configured Super Admin account
  const envAdminEmail = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const envAdminPass = (process.env.SUPER_ADMIN_PASSWORD || '').trim();
  const karanInitRow = db
    .prepare("SELECT value FROM app_settings WHERE key = 'super_admin_karan_initialized'")
    .get() as { value: string } | undefined;

  if (envAdminEmail && envAdminPass) {
    const existingEnvOwner = db
      .prepare('SELECT id FROM users WHERE identifier = ?')
      .get(envAdminEmail) as { id: number } | undefined;
    if (existingEnvOwner) {
      db.prepare("UPDATE users SET password_hash = ?, role = 'owner', is_suspended = 0 WHERE id = ?").run(
        hashPassword(envAdminPass),
        existingEnvOwner.id
      );
    } else {
      db.prepare(
        `INSERT INTO users (identifier, full_name, ign, uid, password_hash, role, wallet_balance, notify_reminders, sound_haptics, card_view, created_at)
         VALUES (?, ?, ?, ?, ?, 'owner', 5000, 1, 1, 'detailed', ?)`
      ).run(
        envAdminEmail,
        'Super Admin',
        'BE丨MARSHAL',
        '1004829104',
        hashPassword(envAdminPass),
        new Date().toISOString()
      );
    }
    db.prepare(
      "INSERT INTO app_settings (key, value) VALUES ('super_admin_karan_initialized', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"
    ).run();
  } else if (karanInitRow?.value !== '1') {
    const targetEmail = 'karan50762@gmail.com';
    const targetPassHash = hashPassword('Karan9988');
    const existingTarget = db
      .prepare('SELECT id FROM users WHERE identifier = ?')
      .get(targetEmail) as { id: number } | undefined;
    const legacySeedOwner = db
      .prepare('SELECT id FROM users WHERE identifier = ?')
      .get('admin@brutalera.gg') as { id: number } | undefined;

    if (existingTarget) {
      db.prepare("UPDATE users SET password_hash = ?, role = 'owner', is_suspended = 0 WHERE id = ?").run(
        targetPassHash,
        existingTarget.id
      );
    } else if (legacySeedOwner) {
      db.prepare(
        "UPDATE users SET identifier = ?, full_name = 'Karan', ign = 'BE丨KARAN', password_hash = ?, role = 'owner', is_suspended = 0 WHERE id = ?"
      ).run(targetEmail, targetPassHash, legacySeedOwner.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(legacySeedOwner.id);
    } else {
      db.prepare(
        `INSERT INTO users (identifier, full_name, ign, uid, password_hash, role, wallet_balance, notify_reminders, sound_haptics, card_view, created_at)
         VALUES (?, 'Karan', 'BE丨KARAN', '1004829104', ?, 'owner', 5000, 1, 1, 'detailed', ?)`
      ).run(targetEmail, targetPassHash, new Date().toISOString());
    }

    db.prepare(
      "INSERT INTO app_settings (key, value) VALUES ('super_admin_karan_initialized', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"
    ).run();
  }

  // Idempotently ensure Demo Staff account exists on non-cleaned demo databases
  if (!isClientCleanMode) {
    const existingStaff = db
      .prepare('SELECT id FROM users WHERE identifier = ?')
      .get('staff@brutalera.gg');
    if (!existingStaff) {
      const defaultStaffPerms = JSON.stringify({
        createEditMatch: false,
        publishRoom: true,
        managePlayers: true,
        replyTickets: true,
        submitResults: true,
      });
      db.prepare(
        `INSERT INTO users (identifier, full_name, ign, uid, password_hash, role, wallet_balance, is_suspended, staff_permissions_json, notify_reminders, sound_haptics, card_view, created_at)
         VALUES (?, ?, ?, ?, ?, 'staff', 0, 0, ?, 1, 1, 'detailed', ?)`
      ).run(
        'staff@brutalera.gg',
        'Rahul Nair',
        'BE丨STAFF_RAHUL',
        '1008427391',
        hashPassword('BrutalStaff#2026'),
        defaultStaffPerms,
        new Date().toISOString()
      );
    }

    const auditCount = (db.prepare('SELECT COUNT(*) as count FROM audit_logs').get() as { count: number }).count;
    if (auditCount === 0) {
      const ownerRow = db.prepare("SELECT id, full_name FROM users WHERE role = 'owner' LIMIT 1").get() as
        | { id: number; full_name: string }
        | undefined;
      const staffRow = db.prepare("SELECT id, full_name FROM users WHERE role = 'staff' LIMIT 1").get() as
        | { id: number; full_name: string }
        | undefined;
      const insertAudit = db.prepare(
        'INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      );
      if (staffRow) {
        insertAudit.run(
          staffRow.id,
          staffRow.full_name,
          'staff',
          'Room Published',
          'Staff Rahul Nair updated Room ID for Midnight Rush — Clash Squad 4v4',
          new Date(Date.now() - 25 * 60_000).toISOString()
        );
      }
      if (ownerRow) {
        insertAudit.run(
          ownerRow.id,
          ownerRow.full_name,
          'owner',
          'RBAC Initialized',
          'Super Admin enabled Staff / Moderator access control & audit logging',
          new Date(Date.now() - 10 * 60_000).toISOString()
        );
      }
    }
  }

  const bannerCount = (db.prepare('SELECT COUNT(*) as count FROM promo_banners').get() as { count: number }).count;
  if (!isClientCleanMode && bannerCount === 0) {
    const nowIso = new Date().toISOString();
    const insertBanner = db.prepare(`
      INSERT INTO promo_banners (title, subtitle, tag, target, accent, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertBanner.run(
      'MEGA SUNDAY BR SQUAD',
      'Win Big Rewards! Join Now',
      'Flagship Circuit',
      'Battle Royale',
      'crimson',
      1,
      nowIso
    );
    insertBanner.run(
      'LONE WOLF SOLO & DUO',
      'Fast Matches, Instant Results',
      'Solo & Duo Duel',
      'Lone Wolf',
      'amber',
      2,
      nowIso
    );
    insertBanner.run(
      'REFER & EARN',
      'Invite Your Squad to Brutal Era',
      'Squad Rewards',
      'Referrals',
      'slate',
      3,
      nowIso
    );
  }

  const loneWolfCount = (
    db.prepare("SELECT COUNT(*) as count FROM tournaments WHERE format = 'Lone Wolf'").get() as { count: number }
  ).count;
  if (!isClientCleanMode && loneWolfCount === 0) {
    const now = new Date();
    const iso = (offsetMinutes: number) =>
      new Date(now.getTime() + offsetMinutes * 60_000).toISOString();
    const insertTournament = db.prepare(`
      INSERT INTO tournaments (title, mode, format, map, entry_type, entry_fee, prize_pool, start_time, total_slots, joined_slots, status, rules, featured, room_id, room_password, winner_summary, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', ?)
    `);
    insertTournament.run(
      'Lone Wolf Solo — Iron Cage Showdown',
      'Solo',
      'Lone Wolf',
      'Iron Cage',
      'Points',
      30,
      550,
      iso(75),
      2,
      1,
      'Upcoming',
      'Best of 9 rounds in Iron Cage. First to 5 round wins advances. Character skills ON, no toxic emotes or glitch abuse.',
      1,
      iso(-120)
    );
    insertTournament.run(
      'Lone Wolf Duo — Crimson Reflex',
      'Duo',
      'Lone Wolf',
      'Iron Cage',
      'Free',
      0,
      400,
      iso(195),
      4,
      2,
      'Upcoming',
      'Free Duo Lone Wolf bracket in Iron Cage. Desert Eagle, M1887, and Woodpecker rounds.',
      0,
      iso(-100)
    );
  }

  // Idempotently update legacy PTS / points copy and legacy VS match types (1v1/2v2/4v4/6v6 -> Solo/Duo/Squad)
  db.exec(`
    UPDATE tournaments
      SET mode = 'Solo'
      WHERE mode = '1v1 vs';
    UPDATE tournaments
      SET mode = 'Duo'
      WHERE mode = '2v2 vs';
    UPDATE tournaments
      SET mode = CASE WHEN format = 'Lone Wolf' THEN 'Duo' ELSE 'Squad' END,
          total_slots = CASE
            WHEN format != 'Battle Royale' AND total_slots = 12 AND joined_slots <= 8 THEN 8
            ELSE total_slots
          END
      WHERE mode IN ('4v4 vs', '6v6 vs');
    UPDATE tournaments
      SET rules = REPLACE(REPLACE(rules, 'PTS', 'BC'), 'Brutal Era points', 'Brutal Coins (BC)'),
          winner_summary = REPLACE(winner_summary, 'PTS', 'BC');
    UPDATE faqs
      SET answer = REPLACE(REPLACE(answer, 'reward points', 'Brutal Coins (BC)'), 'entry points', 'entry Brutal Coins');
    UPDATE notifications
      SET title = REPLACE(title, 'PTS', 'BC'),
          body = REPLACE(body, 'PTS', 'BC');
    UPDATE transactions
      SET description = REPLACE(REPLACE(description, 'PTS', 'BC'), 'Add Points', 'Add Brutal Coins');
    UPDATE audit_logs
      SET details = REPLACE(details, 'PTS', 'BC');
    UPDATE promo_banners
      SET target = 'Referrals'
      WHERE UPPER(title) LIKE '%REFER%' AND target = 'Support';
  `);

  // Ensure every user has a unique referral_code
  const missingCodeUsers = db
    .prepare("SELECT id, ign FROM users WHERE referral_code IS NULL OR TRIM(referral_code) = ''")
    .all() as { id: number; ign: string }[];
  const checkCodeStmt = db.prepare('SELECT id FROM users WHERE referral_code = ?');
  const setCodeStmt = db.prepare('UPDATE users SET referral_code = ? WHERE id = ?');
  for (const u of missingCodeUsers) {
    const cleanBase = u.ign.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5) || 'BRUTAL';
    let candidate = `BE${cleanBase}${u.id}`;
    while (checkCodeStmt.get(candidate)) {
      candidate = `BE${cleanBase}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    }
    setCodeStmt.run(candidate, u.id);
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code)');

  // Seed realistic demo referrals & sample profiles/badges/leaderboard only when not in client-clean mode
  if (!isClientCleanMode) {
  const refCount = (db.prepare('SELECT COUNT(*) as count FROM referrals').get() as { count: number }).count;
  if (refCount === 0) {
    const viper = db
      .prepare("SELECT id, referral_code FROM users WHERE identifier = 'viper@brutalera.gg'")
      .get() as { id: number; referral_code: string } | undefined;
    const nyx = db
      .prepare("SELECT id FROM users WHERE identifier = 'nyx@brutalera.gg'")
      .get() as { id: number } | undefined;
    const drake = db
      .prepare("SELECT id FROM users WHERE identifier = 'drake@brutalera.gg'")
      .get() as { id: number } | undefined;

    if (viper && nyx) {
      const completedAt = new Date(Date.now() - 20 * 60 * 60_000).toISOString();
      const createdAt = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
      db.prepare(
        `INSERT OR IGNORE INTO referrals (referrer_id, referred_user_id, referral_code, status, qualifying_rule, reward_amount, referee_bonus_amount, created_at, completed_at)
         VALUES (?, ?, ?, 'completed', 'first_match', 100, 50, ?, ?)`
      ).run(viper.id, nyx.id, viper.referral_code, createdAt, completedAt);
      db.prepare(
        `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
         VALUES (?, 'Referral Reward', 100, 'Referral bonus — BE丨NYX_FF completed 1st match', 'Completed', ?)`
      ).run(viper.id, completedAt);
    }
    if (viper && drake) {
      const pendingAt = new Date(Date.now() - 3 * 60 * 60_000).toISOString();
      db.prepare(
        `INSERT OR IGNORE INTO referrals (referrer_id, referred_user_id, referral_code, status, qualifying_rule, reward_amount, referee_bonus_amount, created_at, completed_at)
         VALUES (?, ?, ?, 'pending', 'first_match', 0, 0, ?, '')`
      ).run(viper.id, drake.id, viper.referral_code, pendingAt);
    }
  }

  // Backfill profile avatars, bios, gaming stats, custom badges, and leaderboard entries
  const presetAvatars = [
    '/src/assets/images/avatar_phantom_sniper_1795771885151.jpg',
    '/src/assets/images/avatar_cyber_ronin_1795771885171.jpg',
    '/src/assets/images/avatar_apex_wolf_1795771886392.jpg',
    '/src/assets/images/avatar_crimson_striker_1795771886408.jpg',
  ];
  const seedProfiles: {
    identifier: string;
    avatar: string;
    bio: string;
    matches: number;
    wins: number;
    kills: number;
    pinned: string[];
  }[] = [
    {
      identifier: 'viper@brutalera.gg',
      avatar: presetAvatars[0],
      bio: 'IGL & Primary Sniper for Team Viper. Drop Bermuda Clock Tower.',
      matches: 14,
      wins: 4,
      kills: 46,
      pinned: ['verified_slayer', 'booyah_master', 'fragger'],
    },
    {
      identifier: 'kaze@brutalera.gg',
      avatar: presetAvatars[1],
      bio: 'Obsidian Finals Champion · Squad Kaze Rusher.',
      matches: 22,
      wins: 7,
      kills: 68,
      pinned: ['season_winner', 'tournament_mvp', 'fragger'],
    },
    {
      identifier: 'nyx@brutalera.gg',
      avatar: presetAvatars[2],
      bio: 'Clash Squad 4v4 flanker. Precision Desert Eagle main.',
      matches: 9,
      wins: 2,
      kills: 28,
      pinned: ['first_blood', 'booyah_master', 'fragger'],
    },
    {
      identifier: 'drake@brutalera.gg',
      avatar: presetAvatars[3],
      bio: 'Lone Wolf grinder climbing the Weekly Brutal Era ladder.',
      matches: 4,
      wins: 1,
      kills: 11,
      pinned: ['first_blood', 'booyah_master'],
    },
    {
      identifier: 'admin@brutalera.gg',
      avatar: presetAvatars[1],
      bio: 'Brutal Era Head Marshal & Tournament Commissioner.',
      matches: 30,
      wins: 10,
      kills: 82,
      pinned: ['tournament_mvp', 'booyah_master', 'brutal_collector'],
    },
  ];
  const seedProfileCheck = db.prepare(
    'SELECT id, avatar_url, matches_played FROM users WHERE identifier = ?'
  );
  const seedProfileUpdate = db.prepare(
    `UPDATE users
     SET avatar_url = CASE WHEN TRIM(avatar_url) = '' THEN ? ELSE avatar_url END,
         bio = CASE WHEN TRIM(bio) = '' THEN ? ELSE bio END,
         matches_played = CASE WHEN matches_played = 0 THEN ? ELSE matches_played END,
         wins_count = CASE WHEN wins_count = 0 THEN ? ELSE wins_count END,
         kills_count = CASE WHEN kills_count = 0 THEN ? ELSE kills_count END,
         pinned_badges_json = CASE WHEN pinned_badges_json = '[]' OR TRIM(pinned_badges_json) = '' THEN ? ELSE pinned_badges_json END
     WHERE id = ?`
  );
  for (const sp of seedProfiles) {
    const row = seedProfileCheck.get(sp.identifier) as { id: number } | undefined;
    if (row) {
      seedProfileUpdate.run(
        sp.avatar,
        sp.bio,
        sp.matches,
        sp.wins,
        sp.kills,
        JSON.stringify(sp.pinned),
        row.id
      );
    }
  }

  const badgeCount = (db.prepare('SELECT COUNT(*) as count FROM user_badges').get() as { count: number }).count;
  if (badgeCount === 0) {
    const ownerRow = db.prepare("SELECT id FROM users WHERE role = 'owner' LIMIT 1").get() as
      | { id: number }
      | undefined;
    const viper = db.prepare("SELECT id FROM users WHERE identifier = 'viper@brutalera.gg'").get() as
      | { id: number }
      | undefined;
    const kaze = db.prepare("SELECT id FROM users WHERE identifier = 'kaze@brutalera.gg'").get() as
      | { id: number }
      | undefined;
    const nowIso = new Date().toISOString();
    const insertBadge = db.prepare(
      `INSERT INTO user_badges (user_id, badge_key, title, description, tier, granted_by, granted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const granterId = ownerRow?.id ?? 1;
    if (viper) {
      insertBadge.run(
        viper.id,
        'verified_slayer',
        'Verified Slayer',
        'Confirmed high-KD observer replay & fair-play verified.',
        'crimson',
        granterId,
        nowIso
      );
    }
    if (kaze) {
      insertBadge.run(
        kaze.id,
        'season_winner',
        'Season Winner',
        '1st Place Booyah Champions — Obsidian Finals.',
        'gold',
        granterId,
        nowIso
      );
      insertBadge.run(
        kaze.id,
        'tournament_mvp',
        'Tournament MVP',
        'Highest elimination count across the flagship weekend circuit.',
        'gold',
        granterId,
        nowIso
      );
    }
  }

  // Remove deprecated 'Overall' category and ensure >= 100 competitors in Weekly, Solo BR, and Squad
  db.prepare("DELETE FROM leaderboard_entries WHERE category = 'Overall'").run();

  {
    const getUid = (identifier: string) =>
      (db.prepare('SELECT id FROM users WHERE identifier = ?').get(identifier) as { id: number } | undefined)
        ?.id ?? null;
    const kazeUid = getUid('kaze@brutalera.gg');
    const viperUid = getUid('viper@brutalera.gg');
    const nyxUid = getUid('nyx@brutalera.gg');
    const drakeUid = getUid('drake@brutalera.gg');
    const nowIso = new Date().toISOString();
    const insertLb = db.prepare(
      `INSERT INTO leaderboard_entries (user_id, category, player_name, ign, team_name, wins, kills, points, bc_earned, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const firstNames = [
      'Aarav', 'Kabir', 'Rohan', 'Vihaan', 'Aditya', 'Arjun', 'Siddharth', 'Karan', 'Dev', 'Yash',
      'Pranav', 'Nikhil', 'harsh', 'Rishabh', 'Vikram', 'Ankit', 'Sagar', 'Tushar', 'Manish', 'Vivek',
      'Meera', 'Ananya', 'Ishita', 'Riya', 'Kavya', 'Neha', 'Shreya', 'Pooja', 'Tanvi', 'Zoya',
      'Rehan', 'Farhan', 'Zaid', 'Ayaan', 'Imran', 'Sameer', 'Kunal', 'Gaurav', 'Piyush', 'Mayank',
      'Lakshya', 'Shaurya', 'Dhruv', 'Reyansh', 'Rudra', 'Omkar', 'Pratik', 'Sanket', 'Tejas', 'Chinmay',
    ];
    const lastNames = [
      'Sharma', 'Nair', 'Verma', 'Rao', 'Joshi', 'Patel', 'Mehta', 'Singh', 'Kulkarni', 'Reddy',
      'Gupta', 'Chauhan', 'Yadav', 'Malhotra', 'Kapoor', 'Desai', 'Iyer', 'Bansal', 'Tiwari', 'Mishra',
    ];
    const ignHandles = [
      'SHADOW', 'PHANTOM', 'REAPER', 'BLITZ', 'VENOM', 'TITAN', 'STRIKER', 'APEX', 'GHOST', 'STORM',
      'HAVOC', 'FROST', 'RAZOR', 'APEXX', 'VORTEX', 'SOLAR', 'CHRONO', 'ROGUE', 'FLARE', 'NOVA',
      'KRYPTON', 'CYBER', 'HYDRA', 'FURY', 'INFERNO', 'ECLIPSE', 'DELTA', 'OMEGA', 'SCAR', 'BOLT',
      'SNIPER', 'WRAITH', 'KNIGHT', 'DRIFT', 'COBALT', 'SPECTRE', 'TALON', 'VIPERX', 'ASH', 'PYRO',
      'ZERO', 'RONIN', 'SHOGUN', 'MONARCH', 'VALKYRIE', 'ZENITH', 'ORION', 'LYNX', 'FALCON', 'PANTHER',
    ];
    const clanTags = ['BE', 'IND', 'TSG', 'OG', 'NX', 'RX', 'VTX', 'GOD', 'SLY', 'BR'];
    const squadNames = [
      'Squad Kaze', 'Team Viper', 'Nyx Esports', 'Lone Syndicate', 'Crimson Reign', 'Obsidian Five',
      'Apex Predators', 'Bermuda Kings', 'Kalahari Wolves', 'Shadow Cartel', 'Vortex Gaming',
      'Purgatory Elite', 'Nexterra Crew', 'Zero Tolerance', 'Phantom Unit', 'Inferno Squad',
      'Delta Force GG', 'Omega Cartel', 'Iron Legion', 'Dark Titans',
    ];

    const seedCategoryTo100 = (
      category: 'Weekly' | 'Solo BR' | 'Squad',
      basePoints: number,
      baseBc: number
    ) => {
      const existingRows = db
        .prepare('SELECT ign FROM leaderboard_entries WHERE category = ?')
        .all(category) as { ign: string }[];
      const existingIgns = new Set(existingRows.map((r) => r.ign.toUpperCase()));
      let currentCount = existingRows.length;

      if (currentCount === 0) {
        if (category === 'Weekly') {
          insertLb.run(kazeUid, 'Weekly', 'Kabir Nair', 'BE丨KAZE', 'Squad Kaze', 8, 64, 2480, 3200, nowIso);
          insertLb.run(viperUid, 'Weekly', 'Aarav Sharma', 'BE丨VIPER_99', 'Team Viper', 6, 51, 2290, 2400, nowIso);
          insertLb.run(nyxUid, 'Weekly', 'Meera Joshi', 'BE丨NYX_FF', 'Nyx Esports', 5, 42, 2110, 1750, nowIso);
          insertLb.run(drakeUid, 'Weekly', 'Siddharth Rao', 'BE丨DRAKE', 'Lone Syndicate', 4, 34, 1960, 1200, nowIso);
          currentCount = 4;
          ['BE丨KAZE', 'BE丨VIPER_99', 'BE丨NYX_FF', 'BE丨DRAKE'].forEach((i) => existingIgns.add(i));
        } else if (category === 'Solo BR') {
          insertLb.run(viperUid, 'Solo BR', 'Aarav Sharma', 'BE丨VIPER_99', 'Team Viper', 9, 72, 2640, 2900, nowIso);
          insertLb.run(kazeUid, 'Solo BR', 'Kabir Nair', 'BE丨KAZE', 'Squad Kaze', 7, 59, 2420, 2100, nowIso);
          insertLb.run(drakeUid, 'Solo BR', 'Siddharth Rao', 'BE丨DRAKE', 'Lone Syndicate', 6, 48, 2230, 1500, nowIso);
          insertLb.run(nyxUid, 'Solo BR', 'Meera Joshi', 'BE丨NYX_FF', 'Nyx Esports', 4, 39, 2060, 1100, nowIso);
          currentCount = 4;
          ['BE丨KAZE', 'BE丨VIPER_99', 'BE丨NYX_FF', 'BE丨DRAKE'].forEach((i) => existingIgns.add(i));
        } else {
          insertLb.run(kazeUid, 'Squad', 'Squad Kaze', 'BE丨KAZE', 'Squad Kaze', 11, 96, 3150, 4500, nowIso);
          insertLb.run(viperUid, 'Squad', 'Team Viper', 'BE丨VIPER_99', 'Team Viper', 8, 78, 2890, 3200, nowIso);
          insertLb.run(nyxUid, 'Squad', 'Nyx Esports', 'BE丨NYX_FF', 'Nyx Esports', 6, 61, 2610, 2400, nowIso);
          insertLb.run(drakeUid, 'Squad', 'Lone Syndicate', 'BE丨DRAKE', 'Lone Syndicate', 5, 52, 2380, 1800, nowIso);
          currentCount = 4;
          ['BE丨KAZE', 'BE丨VIPER_99', 'BE丨NYX_FF', 'BE丨DRAKE'].forEach((i) => existingIgns.add(i));
        }
      }

      const catOffset = category === 'Weekly' ? 3 : category === 'Solo BR' ? 11 : 19;
      let idx = 0;
      while (currentCount < 100 && idx < 220) {
        const rankSlot = currentCount + 1;
        const fn = firstNames[(idx + catOffset) % firstNames.length];
        const cleanFn = fn.charAt(0).toUpperCase() + fn.slice(1);
        const ln = lastNames[(idx * 3 + catOffset) % lastNames.length];
        const tag = clanTags[(idx + catOffset) % clanTags.length];
        const handle = ignHandles[(idx * 7 + catOffset) % ignHandles.length];
        const suffix = idx >= ignHandles.length ? `_${(idx % 89) + 10}` : `${((idx + catOffset) % 9) + 1}`;
        const ign = `${tag}丨${handle}${suffix}`;
        idx += 1;
        if (existingIgns.has(ign.toUpperCase())) continue;
        existingIgns.add(ign.toUpperCase());

        const teamName = squadNames[(rankSlot + catOffset) % squadNames.length];
        const points = Math.max(120, basePoints - rankSlot * 16 + ((rankSlot * 7) % 11));
        const kills = Math.max(4, Math.round(points / 42));
        const wins = Math.max(0, Math.round((105 - rankSlot) / 22));
        const bcEarned = rankSlot <= 25 ? Math.max(100, baseBc - rankSlot * 45) : rankSlot <= 60 ? Math.max(50, 420 - rankSlot * 5) : 0;

        insertLb.run(
          null,
          category,
          category === 'Squad' ? teamName : `${cleanFn} ${ln}`,
          ign,
          teamName,
          wins,
          kills,
          points,
          bcEarned,
          nowIso
        );
        currentCount += 1;
      }
    };

    seedCategoryTo100('Weekly', 1940, 1150);
    seedCategoryTo100('Solo BR', 2020, 1100);
    seedCategoryTo100('Squad', 2340, 1750);
  }

  const pointsTableCount = (
    db.prepare('SELECT COUNT(*) as count FROM match_points_table').get() as { count: number }
  ).count;
  if (pointsTableCount === 0) {
    const completedMatch = db
      .prepare("SELECT id FROM tournaments WHERE status = 'Completed' ORDER BY id DESC LIMIT 1")
      .get() as { id: number } | undefined;
    if (completedMatch) {
      const kazeRow = db.prepare("SELECT id, ign, uid FROM users WHERE identifier = 'kaze@brutalera.gg'").get() as
        | { id: number; ign: string; uid: string }
        | undefined;
      const viperRow = db.prepare("SELECT id, ign, uid FROM users WHERE identifier = 'viper@brutalera.gg'").get() as
        | { id: number; ign: string; uid: string }
        | undefined;
      const nyxRow = db.prepare("SELECT id, ign, uid FROM users WHERE identifier = 'nyx@brutalera.gg'").get() as
        | { id: number; ign: string; uid: string }
        | undefined;
      const drakeRow = db.prepare("SELECT id, ign, uid FROM users WHERE identifier = 'drake@brutalera.gg'").get() as
        | { id: number; ign: string; uid: string }
        | undefined;

      const nowIso = new Date().toISOString();
      const insertPt = db.prepare(
        `INSERT INTO match_points_table
          (tournament_id, user_id, team_name, ign, uid, kills, placement_points, total_points, bc_reward, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      );
      insertPt.run(
        completedMatch.id,
        kazeRow?.id ?? null,
        'Squad Kaze',
        kazeRow?.ign ?? 'BE丨KAZE',
        kazeRow?.uid ?? '3194028175',
        16,
        12,
        28,
        3000,
        nowIso
      );
      insertPt.run(
        completedMatch.id,
        viperRow?.id ?? null,
        'Team Viper',
        viperRow?.ign ?? 'BE丨VIPER_99',
        viperRow?.uid ?? '2489104572',
        11,
        9,
        20,
        1800,
        nowIso
      );
      insertPt.run(
        completedMatch.id,
        nyxRow?.id ?? null,
        'Nyx Esports',
        nyxRow?.ign ?? 'BE丨NYX_FF',
        nyxRow?.uid ?? '5082917344',
        9,
        7,
        16,
        1200,
        nowIso
      );
      insertPt.run(
        completedMatch.id,
        drakeRow?.id ?? null,
        'Lone Syndicate',
        drakeRow?.ign ?? 'BE丨DRAKE',
        drakeRow?.uid ?? '6183920451',
        6,
        4,
        10,
        0,
        nowIso
      );
    }
  }

  // Ensure seeded matches have real joined player registrations matching joined_slots (without adding Demo User to open matches they haven't joined)
  const completedMatchForRegs = db
    .prepare("SELECT id FROM tournaments WHERE status = 'Completed' ORDER BY id DESC LIMIT 1")
    .get() as { id: number } | undefined;
  if (completedMatchForRegs) {
    const existingCompletedRegs = (
      db
        .prepare('SELECT COUNT(*) as count FROM registrations WHERE tournament_id = ?')
        .get(completedMatchForRegs.id) as { count: number }
    ).count;
    if (existingCompletedRegs === 0) {
      const demoSeeds = [
        { identifier: 'kaze@brutalera.gg', slot: 1, teamName: 'Squad Kaze' },
        { identifier: 'viper@brutalera.gg', slot: 2, teamName: 'Team Viper' },
        { identifier: 'nyx@brutalera.gg', slot: 3, teamName: 'Nyx Esports' },
        { identifier: 'drake@brutalera.gg', slot: 4, teamName: 'Lone Syndicate' },
      ];
      const findUserStmt = db.prepare('SELECT id, ign, full_name, uid FROM users WHERE identifier = ?');
      const insertCompletedReg = db.prepare(
        `INSERT OR IGNORE INTO registrations
          (tournament_id, user_id, slot_number, team_name, ign, uid, teammates_json, joined_at)
         VALUES (?, ?, ?, ?, ?, ?, '[]', ?)`
      );
      const nowIso = new Date().toISOString();
      for (const item of demoSeeds) {
        const u = findUserStmt.get(item.identifier) as
          | { id: number; ign: string; full_name: string; uid: string }
          | undefined;
        if (u) {
          const safeIgn = String(u.ign || u.full_name || `Player #${item.slot}`).trim();
          insertCompletedReg.run(
            completedMatchForRegs.id,
            u.id,
            item.slot,
            item.teamName,
            safeIgn,
            u.uid,
            nowIso
          );
        }
      }
    }
  }

  // Ensure every tournament with ghost seeded joined_slots has named joined players and accurate slot counts
  const tournamentsToAlign = db
    .prepare('SELECT id, mode, total_slots, joined_slots FROM tournaments')
    .all() as { id: number; mode: string; total_slots: number; joined_slots: number }[];
  const seedRosterCandidates = [
    { identifier: 'kaze@brutalera.gg', teamName: 'Squad Kaze' },
    { identifier: 'nyx@brutalera.gg', teamName: 'Nyx Esports' },
    { identifier: 'drake@brutalera.gg', teamName: 'Lone Syndicate' },
  ];
  const lookupSeedUser = db.prepare('SELECT id, ign, full_name, uid FROM users WHERE identifier = ?');
  const getTournamentRegs = db.prepare(
    'SELECT user_id, slot_number FROM registrations WHERE tournament_id = ? ORDER BY slot_number ASC'
  );
  const insertSeedReg = db.prepare(
    `INSERT OR IGNORE INTO registrations
      (tournament_id, user_id, slot_number, team_name, ign, uid, teammates_json, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, '[]', ?)`
  );
  const updateJoinedSlotsStmt = db.prepare('UPDATE tournaments SET joined_slots = ? WHERE id = ?');

  for (const t of tournamentsToAlign) {
    const existingRegs = getTournamentRegs.all(t.id) as { user_id: number; slot_number: number }[];
    if (existingRegs.length < t.joined_slots) {
      const existingUserIds = new Set(existingRegs.map((r) => Number(r.user_id)));
      const maxToHave =
        t.total_slots <= 2
          ? 1
          : Math.min(3, Math.max(1, t.total_slots - 1));
      let nextSlot =
        existingRegs.reduce((max, r) => Math.max(max, Number(r.slot_number)), 0) + 1;
      const nowIso = new Date().toISOString();

      for (const cand of seedRosterCandidates) {
        if (existingUserIds.size >= maxToHave) break;
        const u = lookupSeedUser.get(cand.identifier) as
          | { id: number; ign: string; full_name: string; uid: string }
          | undefined;
        if (!u || existingUserIds.has(u.id)) continue;
        const safeIgn = String(u.ign || u.full_name || `Player #${nextSlot}`).trim();
        const teamLabel =
          t.mode === 'Squad' || t.mode === 'Duo' ? cand.teamName : '';
        insertSeedReg.run(t.id, u.id, nextSlot, teamLabel, safeIgn, u.uid, nowIso);
        existingUserIds.add(u.id);
        nextSlot += 1;
      }
    }
    const finalCount = (
      db
        .prepare('SELECT COUNT(*) as count FROM registrations WHERE tournament_id = ?')
        .get(t.id) as { count: number }
    ).count;
    if (finalCount !== t.joined_slots) {
      updateJoinedSlotsStmt.run(finalCount, t.id);
    }
  }
  }

  // Ensure (tournament_id, slot_number) uniqueness and create unique index
  const duplicateSlotGroups = db
    .prepare(
      `SELECT tournament_id, slot_number FROM registrations
       GROUP BY tournament_id, slot_number HAVING COUNT(*) > 1`
    )
    .all() as { tournament_id: number; slot_number: number }[];
  for (const grp of duplicateSlotGroups) {
    const dupRegs = db
      .prepare('SELECT id FROM registrations WHERE tournament_id = ? AND slot_number = ? ORDER BY id ASC')
      .all(grp.tournament_id, grp.slot_number) as { id: number }[];
    const usedSlots = new Set(
      (
        db
          .prepare('SELECT slot_number FROM registrations WHERE tournament_id = ?')
          .all(grp.tournament_id) as { slot_number: number }[]
      ).map((r) => Number(r.slot_number))
    );
    let candidate = 1;
    for (let i = 1; i < dupRegs.length; i++) {
      while (usedSlots.has(candidate)) candidate += 1;
      db.prepare('UPDATE registrations SET slot_number = ? WHERE id = ?').run(candidate, dupRegs[i].id);
      usedSlots.add(candidate);
    }
  }
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_tournament_slot ON registrations(tournament_id, slot_number)'
  );
  db.exec(`
    INSERT OR IGNORE INTO registration_slots (registration_id, tournament_id, slot_number)
    SELECT id, tournament_id, slot_number FROM registrations;
    UPDATE registrations
      SET slots_count = MAX(1, (
        SELECT COUNT(*) FROM registration_slots rs WHERE rs.registration_id = registrations.id
      ));
    UPDATE tournaments
      SET joined_slots = (
        SELECT COUNT(*) FROM registration_slots rs WHERE rs.tournament_id = tournaments.id
      );
  `);
}

function restoreSnapshot(snapshot: Record<string, Record<string, unknown>[]>) {
  const restoreTable = (table: string, columns: string[]) => {
    const rows = snapshot[table];
    if (!rows || rows.length === 0) return;
    const placeholders = columns.map(() => '?').join(', ');
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`
    );
    for (const row of rows) {
      stmt.run(
        ...columns.map((col) => {
          const val = row[col];
          if (val === undefined || val === null) {
            if (col === 'screenshot_url' || col === 'prizes_credited_at' || col === 'button_label') return '';
            if (col === 'is_active') return 1;
            if (col === 'has_draft_result' || col === 'prizes_credited' || col === 'rank_order') return 0;
            return null;
          }
          return val as string | number;
        })
      );
    }
  };

  db.exec('BEGIN IMMEDIATE');
  try {
    restoreTable('users', [
      'id',
      'identifier',
      'full_name',
      'ign',
      'uid',
      'password_hash',
      'role',
      'wallet_balance',
      'is_suspended',
      'staff_permissions_json',
      'referral_code',
      'avatar_url',
      'bio',
      'pinned_badges_json',
      'matches_played',
      'wins_count',
      'kills_count',
      'notify_reminders',
      'sound_haptics',
      'card_view',
      'created_at',
    ]);
    restoreTable('sessions', ['token_hash', 'user_id', 'expires_at']);
    restoreTable('tournaments', [
      'id',
      'title',
      'mode',
      'format',
      'map',
      'entry_type',
      'entry_fee',
      'prize_pool',
      'prize_table_json',
      'start_time',
      'total_slots',
      'joined_slots',
      'status',
      'rules',
      'featured',
      'image_url',
      'room_id',
      'room_password',
      'room_locked',
      'winner_summary',
      'pending_winner_summary',
      'has_draft_result',
      'prizes_credited',
      'prizes_credited_at',
      'mvp_user_id',
      'mvp_ign',
      'created_at',
    ]);
    restoreTable('registrations', [
      'id',
      'tournament_id',
      'user_id',
      'slot_number',
      'team_name',
      'ign',
      'uid',
      'teammates_json',
      'joined_at',
    ]);
    restoreTable('registration_slots', [
      'id',
      'registration_id',
      'tournament_id',
      'slot_number',
    ]);
    restoreTable('transactions', [
      'id',
      'user_id',
      'type',
      'amount',
      'description',
      'status',
      'created_at',
    ]);
    restoreTable('wallet_requests', [
      'id',
      'user_id',
      'request_type',
      'amount',
      'method',
      'account_detail',
      'status',
      'admin_note',
      'screenshot_url',
      'transaction_id',
      'created_at',
      'resolved_at',
    ]);
    restoreTable('tickets', [
      'id',
      'user_id',
      'category',
      'match_id',
      'message',
      'admin_reply',
      'status',
      'created_at',
      'updated_at',
    ]);
    restoreTable('faqs', ['id', 'question', 'answer', 'sort_order']);
    restoreTable('notifications', ['id', 'user_id', 'title', 'body', 'is_read', 'created_at']);
    restoreTable('app_settings', ['key', 'value']);
    restoreTable('promo_banners', [
      'id',
      'title',
      'subtitle',
      'tag',
      'target',
      'link_url',
      'button_label',
      'is_active',
      'accent',
      'image_url',
      'sort_order',
      'created_at',
    ]);
    restoreTable('audit_logs', [
      'id',
      'actor_id',
      'actor_name',
      'actor_role',
      'action',
      'details',
      'created_at',
    ]);
    restoreTable('referrals', [
      'id',
      'referrer_id',
      'referred_user_id',
      'referral_code',
      'status',
      'qualifying_rule',
      'reward_amount',
      'referee_bonus_amount',
      'created_at',
      'completed_at',
    ]);
    restoreTable('leaderboard_entries', [
      'id',
      'user_id',
      'category',
      'player_name',
      'ign',
      'team_name',
      'wins',
      'kills',
      'points',
      'bc_earned',
      'updated_at',
    ]);
    restoreTable('user_badges', [
      'id',
      'user_id',
      'badge_key',
      'title',
      'description',
      'tier',
      'granted_by',
      'granted_at',
    ]);
    restoreTable('match_points_table', [
      'id',
      'tournament_id',
      'user_id',
      'rank_order',
      'team_name',
      'ign',
      'uid',
      'kills',
      'placement_points',
      'total_points',
      'bc_reward',
      'updated_by',
      'updated_at',
    ]);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.warn('Snapshot restore skipped due to error:', err);
  }
}

function seedInitialData() {
  const now = new Date();
  const iso = (offsetMinutes: number) =>
    new Date(now.getTime() + offsetMinutes * 60_000).toISOString();

  const insertUser = db.prepare(`
    INSERT INTO users (identifier, full_name, ign, uid, password_hash, role, wallet_balance, notify_reminders, sound_haptics, card_view, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 'detailed', ?)
  `);

  const demoUserRes = insertUser.run(
    'viper@brutalera.gg',
    'Aarav Sharma',
    'BE丨VIPER_99',
    '2489104572',
    hashPassword('BrutalUser#2026'),
    'user',
    1450,
    iso(-4320)
  );
  const demoUserId = Number(demoUserRes.lastInsertRowid);

  const seedOwnerEmail = (process.env.SUPER_ADMIN_EMAIL || 'karan50762@gmail.com')
    .trim()
    .toLowerCase();
  const seedOwnerPass = (process.env.SUPER_ADMIN_PASSWORD || 'Karan9988').trim() || 'Karan9988';

  const demoAdminRes = insertUser.run(
    seedOwnerEmail,
    'Karan',
    'BE丨KARAN',
    '1004829104',
    hashPassword(seedOwnerPass),
    'owner',
    5000,
    iso(-8640)
  );
  const demoAdminId = Number(demoAdminRes.lastInsertRowid);

  const kazeRes = insertUser.run(
    'kaze@brutalera.gg',
    'Kabir Nair',
    'BE丨KAZE',
    '3194028175',
    hashPassword('PlayerSeed#2026'),
    'user',
    3200,
    iso(-2880)
  );
  const kazeId = Number(kazeRes.lastInsertRowid);

  insertUser.run(
    'nyx@brutalera.gg',
    'Meera Joshi',
    'BE丨NYX_FF',
    '4920183746',
    hashPassword('PlayerSeed#2026'),
    'user',
    980,
    iso(-1440)
  );

  insertUser.run(
    'drake@brutalera.gg',
    'Siddharth Rao',
    'BE丨DRAKE',
    '5812093412',
    hashPassword('PlayerSeed#2026'),
    'user',
    640,
    iso(-720)
  );

  const insertTournament = db.prepare(`
    INSERT INTO tournaments (title, mode, format, map, entry_type, entry_fee, prize_pool, start_time, total_slots, joined_slots, status, rules, featured, room_id, room_password, winner_summary, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertTournament.run(
    'Brutal Era Championship — Bermuda Showdown',
    'Squad',
    'Battle Royale',
    'Bermuda',
    'Points',
    100,
    4000,
    iso(120),
    48,
    38,
    'Upcoming',
    'No emulators or third-party panels. Character skills ON, Gun Attributes OFF. Minimum level 40 account required. Screenshot end-of-match scoreboard for dispute verification.',
    1,
    '',
    '',
    '',
    iso(-600)
  );

  const t2Res = insertTournament.run(
    'Midnight Rush — Clash Squad',
    'Squad',
    'Clash Squad',
    'Kalahari',
    'Points',
    50,
    1200,
    iso(18),
    8,
    6,
    'Live',
    'Best of 7 rounds. Unlimited Gloo Walls disabled. No grenade spam in Round 1. Join custom lobby 10 minutes before match lock.',
    1,
    '88429104',
    'BRUTAL4V4',
    '',
    iso(-500)
  );
  const t2Id = Number(t2Res.lastInsertRowid);

  const t3Res = insertTournament.run(
    'Open Scrims — Zero Entry Grind',
    'Solo',
    'Battle Royale',
    'Purgatory',
    'Free',
    0,
    600,
    iso(240),
    48,
    41,
    'Upcoming',
    'Free community qualifier. Top 3 survivors earn Brutal Coins (BC). Teaming in Solo lobby results in permanent ban.',
    0,
    '',
    '',
    '',
    iso(-400)
  );
  const t3Id = Number(t3Res.lastInsertRowid);

  insertTournament.run(
    'Crimson Duo Cup — Alpine Drop',
    'Duo',
    'Battle Royale',
    'Alpine',
    'Points',
    60,
    1800,
    iso(390),
    48,
    19,
    'Upcoming',
    'Duo Classic Battle Royale. Kill bonus: 25 BC per elimination + Booyah bonus 500 BC. Both teammate UIDs must match lobby roster.',
    0,
    '',
    '',
    '',
    iso(-350)
  );

  insertTournament.run(
    'Nexterra Headshot Series',
    'Solo',
    'Clash Squad',
    'Nexterra',
    'Free',
    0,
    450,
    iso(540),
    2,
    1,
    'Upcoming',
    'Solo Clash Squad bracket on Nexterra. Desert Eagle & Woodpecker only. No roof camping.',
    0,
    '',
    '',
    '',
    iso(-300)
  );

  insertTournament.run(
    'Obsidian Finals — Weekly Scrim',
    'Squad',
    'Battle Royale',
    'Bermuda',
    'Points',
    150,
    6000,
    iso(-1440),
    48,
    48,
    'Completed',
    'Weekly flagship Brutal Era circuit. Verified anti-cheat POV recording required for prize payout.',
    0,
    '77319022',
    'OBSIDIAN9',
    '1st: Squad Kaze (+3000 BC) · 2nd: Team Viper (+1800 BC) · 3rd: Nyx Esports (+1200 BC)',
    iso(-2000)
  );

  const insertReg = db.prepare(`
    INSERT INTO registrations (tournament_id, user_id, slot_number, team_name, ign, uid, teammates_json, joined_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertReg.run(
    t2Id,
    demoUserId,
    7,
    'Team Viper',
    'BE丨VIPER_99',
    '2489104572',
    JSON.stringify([
      { ign: 'VIPER丨REX', uid: '2489109921' },
      { ign: 'VIPER丨GHOST', uid: '2489114402' },
      { ign: 'VIPER丨BLADE', uid: '2489128810' },
    ]),
    iso(-180)
  );

  insertReg.run(
    t3Id,
    demoUserId,
    29,
    '',
    'BE丨VIPER_99',
    '2489104572',
    '[]',
    iso(-90)
  );

  insertReg.run(
    t2Id,
    kazeId,
    4,
    'Squad Kaze',
    'BE丨KAZE',
    '3194028175',
    JSON.stringify([
      { ign: 'KAZE丨ZEN', uid: '3194029911' },
      { ign: 'KAZE丨FURY', uid: '3194031122' },
      { ign: 'KAZE丨SOLO', uid: '3194035544' },
    ]),
    iso(-200)
  );

  const insertTx = db.prepare(`
    INSERT INTO transactions (user_id, type, amount, description, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertTx.run(demoUserId, 'Signup Bonus', 500, 'Brutal Era Welcome Roster Bonus', 'Completed', iso(-4320));
  insertTx.run(demoUserId, 'Entry Fee', -200, 'Obsidian Finals — Weekly Scrim Entry', 'Completed', iso(-1600));
  insertTx.run(demoUserId, 'Match Winning', 1200, 'Obsidian Finals 2nd Place Reward', 'Completed', iso(-1300));
  insertTx.run(demoUserId, 'Entry Fee', -50, 'Midnight Rush — Clash Squad 4v4 Entry', 'Completed', iso(-180));
  insertTx.run(demoAdminId, 'Admin Adjustment', 5000, 'Tournament Marshal Reserve Pool', 'Completed', iso(-8640));
  insertTx.run(kazeId, 'Match Winning', 3000, 'Obsidian Finals 1st Place Booyah Prize', 'Completed', iso(-1300));

  const insertTicket = db.prepare(`
    INSERT INTO tickets (user_id, category, match_id, message, admin_reply, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertTicket.run(
    demoUserId,
    'Match Result Dispute',
    'BE-006',
    'Our squad secured 11 eliminations in Obsidian Finals Game 2 but scoreboard showed 9. Attaching match ID for manual kill review.',
    'Marshal team is reviewing the official observer replay log for Game 2. Bonus kill Brutal Coins will be credited if verified within 2 hours.',
    'In Review',
    iso(-420),
    iso(-210)
  );

  insertTicket.run(
    demoUserId,
    'Account/UID Issue',
    '',
    'Updated my secondary Clash Squad device and wanted to confirm my primary Free Fire UID stays locked to BE丨VIPER_99.',
    'Confirmed. Your UID 2489104572 is verified and active across all Brutal Era lobbies.',
    'Resolved',
    iso(-2880),
    iso(-2500)
  );

  insertTicket.run(
    kazeId,
    'Room ID Issue',
    'BE-002',
    'One of our squad substitutes got disconnected while entering the Kalahari Clash Squad lobby. Can slot #4 hold for 3 minutes?',
    '',
    'Open',
    iso(-25),
    iso(-25)
  );

  const insertFaq = db.prepare(`
    INSERT INTO faqs (question, answer, sort_order)
    VALUES (?, ?, ?)
  `);

  insertFaq.run(
    'When is the Room ID and Password shared?',
    'Room ID and Password are published by Brutal Era Marshals 15 minutes before the scheduled match start time. Once published, they appear instantly inside your My Matches Room Credentials box with one-tap copy buttons.',
    1
  );
  insertFaq.run(
    'What happens if I entered the wrong Free Fire UID?',
    'Update your primary UID inside Settings -> Profile & Gaming Info before the tournament locks. If you already registered for a match with a typo, raise an Account/UID Issue ticket with your Match ID at least 20 minutes before start time.',
    2
  );
  insertFaq.run(
    'How are match timings and reschedules handled?',
    'All start times match your local timezone. If server maintenance or lobby issues force a reschedule, an instant alert is pushed to your notification bell and entry Brutal Coins are automatically refunded if a match is cancelled.',
    3
  );
  insertFaq.run(
    'How does result & prize verification work?',
    'Marshals verify kill counts and Booyah placements from the official observer scoreboard. Winners are declared in the Admin ledger and Brutal Coins (BC) are credited directly to your Brutal Era wallet within 30 minutes of match completion.',
    4
  );

  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, title, body, is_read, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  insertNotif.run(
    demoUserId,
    'Room Credentials Live — Midnight Rush',
    'Room ID 88429104 and Password BRUTAL4V4 are now published in My Matches. Join lobby slot #7.',
    0,
    iso(-15)
  );
  insertNotif.run(
    demoUserId,
    'Support Ticket Updated',
    'A Brutal Era Marshal replied to your Match Result Dispute (#BE-006). Status: In Review.',
    0,
    iso(-210)
  );
  insertNotif.run(
    demoUserId,
    'Prize Credited: +1,200 BC',
    'Obsidian Finals 2nd Place reward was credited to your wallet ledger.',
    1,
    iso(-1300)
  );

  const insertSetting = db.prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)`);
  insertSetting.run('telegram_url', 'https://t.me/brutalera_esports');
  insertSetting.run('instagram_url', 'https://instagram.com/brutalera.gg');
  insertSetting.run('whatsapp_url', 'https://wa.me/919999999999');
  insertSetting.run('discord_url', 'https://discord.gg/brutalera');
  insertSetting.run('support_email', 'support@brutalera.gg');
}

initDatabase();

interface StaffPermissions {
  createEditMatch: boolean;
  publishRoom: boolean;
  managePlayers: boolean;
  replyTickets: boolean;
  submitResults: boolean;
}

const OWNER_PERMISSIONS: StaffPermissions = {
  createEditMatch: true,
  publishRoom: true,
  managePlayers: true,
  replyTickets: true,
  submitResults: true,
};

const NONE_PERMISSIONS: StaffPermissions = {
  createEditMatch: false,
  publishRoom: false,
  managePlayers: false,
  replyTickets: false,
  submitResults: false,
};

function parseStaffPermissions(raw: unknown, role: 'user' | 'staff' | 'owner'): StaffPermissions {
  if (role === 'owner') return { ...OWNER_PERMISSIONS };
  if (role !== 'staff') return { ...NONE_PERMISSIONS };
  let parsed: Record<string, unknown> = {};
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') parsed = obj as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  } else if (raw && typeof raw === 'object') {
    parsed = raw as Record<string, unknown>;
  }
  return {
    createEditMatch: false,
    publishRoom: Boolean(parsed.publishRoom),
    managePlayers: Boolean(parsed.managePlayers),
    replyTickets: Boolean(parsed.replyTickets),
    submitResults: Boolean(parsed.submitResults),
  };
}

function sanitizePermissionsInput(input: unknown): StaffPermissions {
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  return {
    createEditMatch: false,
    publishRoom: src.publishRoom !== false,
    managePlayers: src.managePlayers !== false,
    replyTickets: src.replyTickets !== false,
    submitResults: src.submitResults !== false,
  };
}

interface AuthenticatedUser {
  id: number;
  identifier: string;
  fullName: string;
  ign: string;
  uid: string;
  role: 'user' | 'staff' | 'owner';
  walletBalance: number;
  referralCode: string;
  avatarUrl: string;
  bio: string;
  pinnedBadges: string[];
  matchesPlayed: number;
  winsCount: number;
  killsCount: number;
  isSuspended: boolean;
  staffPermissions: StaffPermissions;
  notifyReminders: boolean;
  soundHaptics: boolean;
  cardView: 'detailed' | 'compact';
  createdAt: string;
}

interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  tokenHash?: string;
  suspended?: boolean;
}

function normalizeRole(rawRole: unknown): 'user' | 'staff' | 'owner' {
  if (rawRole === 'owner' || rawRole === 'admin') return 'owner';
  if (rawRole === 'staff') return 'staff';
  return 'user';
}

function parsePinnedBadges(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .slice(0, 3);
  } catch {
    return [];
  }
}

function mapUserRow(row: Record<string, unknown>): AuthenticatedUser {
  const role = normalizeRole(row.role);
  return {
    id: Number(row.id),
    identifier: String(row.identifier),
    fullName: String(row.full_name),
    ign: String(row.ign),
    uid: String(row.uid),
    role,
    walletBalance: Number(row.wallet_balance),
    referralCode: String(row.referral_code ?? ''),
    avatarUrl: String(row.avatar_url ?? ''),
    bio: String(row.bio ?? ''),
    pinnedBadges: parsePinnedBadges(row.pinned_badges_json),
    matchesPlayed: Number(row.matches_played ?? 0),
    winsCount: Number(row.wins_count ?? 0),
    killsCount: Number(row.kills_count ?? 0),
    isSuspended: Boolean(row.is_suspended),
    staffPermissions: parseStaffPermissions(row.staff_permissions_json, role),
    notifyReminders: Boolean(row.notify_reminders),
    soundHaptics: Boolean(row.sound_haptics),
    cardView: (row.card_view === 'compact' ? 'compact' : 'detailed') as 'detailed' | 'compact',
    createdAt: String(row.created_at),
  };
}

function buildPublicPlayerProfile(userId: number) {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;

  const regCount = (
    db.prepare('SELECT COUNT(*) as c FROM registrations WHERE user_id = ?').get(userId) as {
      c: number;
    }
  ).c;
  const completedReferrals = (
    db
      .prepare("SELECT COUNT(*) as c FROM referrals WHERE referrer_id = ? AND status = 'completed'")
      .get(userId) as { c: number }
  ).c;

  const matchesPlayed = Math.max(Number(row.matches_played ?? 0), Number(regCount ?? 0));
  const winsCount = Number(row.wins_count ?? 0);
  const killsCount = Number(row.kills_count ?? 0);
  const walletBalance = Number(row.wallet_balance ?? 0);

  const milestoneBadges = [
    {
      key: 'first_blood',
      title: 'First Blood',
      description: 'Joined your first Brutal Era tournament bracket.',
      category: 'milestone' as const,
      tier: 'silver' as const,
      unlocked: matchesPlayed >= 1,
      progress: `${Math.min(1, matchesPlayed)}/1 Match`,
    },
    {
      key: 'match_veteran',
      title: 'Match Veteran',
      description: 'Competed in 5 or more official Free Fire tournaments.',
      category: 'milestone' as const,
      tier: 'gold' as const,
      unlocked: matchesPlayed >= 5,
      progress: `${Math.min(5, matchesPlayed)}/5 Matches`,
    },
    {
      key: 'booyah_master',
      title: 'Booyah Master',
      description: 'Secured 1+ official tournament Booyah / Victory.',
      category: 'milestone' as const,
      tier: 'gold' as const,
      unlocked: winsCount >= 1,
      progress: `${Math.min(1, winsCount)}/1 Booyah`,
    },
    {
      key: 'fragger',
      title: 'Fragger / Kill Streak',
      description: 'Recorded 25+ confirmed eliminations in Brutal Era lobbies.',
      category: 'milestone' as const,
      tier: 'crimson' as const,
      unlocked: killsCount >= 25,
      progress: `${Math.min(25, killsCount)}/25 Kills`,
    },
    {
      key: 'brutal_collector',
      title: 'Brutal Collector',
      description: 'Built a stash of 1,000+ Brutal Coins (BC).',
      category: 'milestone' as const,
      tier: 'gold' as const,
      unlocked: walletBalance >= 1000,
      progress: `${Math.min(1000, walletBalance)}/1000 BC`,
    },
    {
      key: 'community_inviter',
      title: 'Community Inviter',
      description: 'Invited a squadmate who completed their qualifying match.',
      category: 'milestone' as const,
      tier: 'silver' as const,
      unlocked: completedReferrals >= 1,
      progress: `${Math.min(1, completedReferrals)}/1 Referral`,
    },
  ];

  const customRows = db
    .prepare('SELECT * FROM user_badges WHERE user_id = ? ORDER BY id DESC')
    .all(userId) as Record<string, unknown>[];

  const specialBadges = customRows.map((b) => ({
    id: Number(b.id),
    key: String(b.badge_key),
    title: String(b.title),
    description: String(b.description),
    category: 'special' as const,
    tier: (b.tier === 'silver' || b.tier === 'crimson' ? b.tier : 'gold') as
      | 'gold'
      | 'silver'
      | 'crimson',
    unlocked: true,
    grantedAt: String(b.granted_at),
  }));

  const achievements = [...specialBadges, ...milestoneBadges];
  let pinnedBadges = parsePinnedBadges(row.pinned_badges_json);
  if (pinnedBadges.length === 0) {
    pinnedBadges = achievements
      .filter((a) => a.unlocked)
      .slice(0, 3)
      .map((a) => a.key);
  }

  return {
    id: Number(row.id),
    fullName: String(row.full_name),
    ign: String(row.ign),
    uid: String(row.uid),
    role: normalizeRole(row.role),
    avatarUrl: String(row.avatar_url ?? ''),
    bio: String(row.bio ?? ''),
    walletBalance,
    matchesPlayed,
    winsCount,
    killsCount,
    completedReferrals,
    pinnedBadges,
    achievements,
    createdAt: String(row.created_at),
  };
}

type ReferralQualifyingRule = 'first_match' | 'paid_match' | 'profile_verified';

function generateUniqueReferralCode(ign: string): string {
  const base = ign.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5) || 'BRUTAL';
  const checkStmt = db.prepare('SELECT id FROM users WHERE referral_code = ?');
  for (let i = 0; i < 12; i++) {
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const candidate = `BE${base}${suffix}`;
    if (!checkStmt.get(candidate)) return candidate;
  }
  return `BE${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function getReferralConfig(): {
  enabled: boolean;
  rewardAmount: number;
  refereeBonusAmount: number;
  qualifyingRule: ReferralQualifyingRule;
} {
  const rows = db
    .prepare(
      "SELECT key, value FROM app_settings WHERE key IN ('referral_enabled', 'referral_reward_bc', 'referral_referee_bonus_bc', 'referral_qualifying_rule')"
    )
    .all() as { key: string; value: string }[];
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const rawRule = map.get('referral_qualifying_rule');
  const qualifyingRule: ReferralQualifyingRule =
    rawRule === 'paid_match' || rawRule === 'profile_verified' ? rawRule : 'first_match';
  return {
    enabled: map.get('referral_enabled') !== '0',
    rewardAmount: Math.max(0, Math.round(Number(map.get('referral_reward_bc') ?? 100) || 0)),
    refereeBonusAmount: Math.max(
      0,
      Math.round(Number(map.get('referral_referee_bonus_bc') ?? 50) || 0)
    ),
    qualifyingRule,
  };
}

/**
 * Atomically completes a pending referral if the program is enabled and the trigger matches the Owner's configured qualifying rule.
 * Must be invoked inside an active SQLite transaction (BEGIN IMMEDIATE).
 */
function tryCompleteReferralInTx(
  referredUserId: number,
  trigger: 'first_match' | 'paid_match' | 'profile_verified',
  nowIso: string
) {
  const config = getReferralConfig();
  if (!config.enabled) return;

  const pending = db
    .prepare(
      `SELECT r.id, r.referrer_id, u.ign as friend_ign, ref.ign as referrer_ign, ref.is_suspended as referrer_suspended
       FROM referrals r
       JOIN users u ON u.id = r.referred_user_id
       JOIN users ref ON ref.id = r.referrer_id
       WHERE r.referred_user_id = ? AND r.status = 'pending'`
    )
    .get(referredUserId) as
    | {
        id: number;
        referrer_id: number;
        friend_ign: string;
        referrer_ign: string;
        referrer_suspended: number;
      }
    | undefined;

  if (!pending || pending.referrer_id === referredUserId || Boolean(pending.referrer_suspended)) {
    return;
  }

  const rule = config.qualifyingRule;
  const qualifies =
    (rule === 'first_match' && (trigger === 'first_match' || trigger === 'paid_match')) ||
    (rule === 'paid_match' && trigger === 'paid_match') ||
    (rule === 'profile_verified' && trigger === 'profile_verified');

  if (!qualifies) return;

  const reward = config.rewardAmount;
  const refereeBonus = config.refereeBonusAmount;

  const updateRes = db
    .prepare(
      `UPDATE referrals
       SET status = 'completed', qualifying_rule = ?, reward_amount = ?, referee_bonus_amount = ?, completed_at = ?
       WHERE id = ? AND status = 'pending'`
    )
    .run(rule, reward, refereeBonus, nowIso, pending.id);

  if (Number(updateRes.changes) === 0) return;

  const actionLabel =
    rule === 'paid_match'
      ? 'joined 1st paid match'
      : rule === 'profile_verified'
      ? 'verified profile'
      : 'joined 1st match';

  if (reward > 0) {
    db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(
      reward,
      pending.referrer_id
    );
    db.prepare(
      `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
       VALUES (?, 'Referral Reward', ?, ?, 'Completed', ?)`
    ).run(
      pending.referrer_id,
      reward,
      `Referral bonus — ${pending.friend_ign} ${actionLabel}`,
      nowIso
    );
    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(
      pending.referrer_id,
      `Referral Reward Credited: +${reward} BC`,
      `${pending.friend_ign} ${actionLabel}. ${reward} Brutal Coins were added to your wallet.`,
      nowIso
    );
  } else {
    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(
      pending.referrer_id,
      `Referral Completed`,
      `${pending.friend_ign} ${actionLabel}.`,
      nowIso
    );
  }

  if (refereeBonus > 0) {
    db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(
      refereeBonus,
      referredUserId
    );
    db.prepare(
      `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
       VALUES (?, 'Referral Reward', ?, ?, 'Completed', ?)`
    ).run(
      referredUserId,
      refereeBonus,
      `Invited friend bonus (${pending.referrer_ign}'s code)`,
      nowIso
    );
    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(
      referredUserId,
      `Referral Bonus Unlocked: +${refereeBonus} BC`,
      `You unlocked +${refereeBonus} Brutal Coins for completing your qualifying action.`,
      nowIso
    );
  }
}

function assignMatchMvpInTx(
  tournament: { id: number; title: string; mode: string; map: string; mvp_user_id: number | null },
  targetUser: { id: number; ign: string; pinned_badges_json: string },
  actor: { id: number; fullName: string; role: string },
  cleanNote: string,
  nowIso: string
) {
  const badgeKey = `match_mvp_${tournament.id}`;

  // Clean up any previous Match MVP assignment for this tournament so reassignment stays tidy
  if (tournament.mvp_user_id && tournament.mvp_user_id !== targetUser.id) {
    const prevUserRow = db
      .prepare('SELECT pinned_badges_json FROM users WHERE id = ?')
      .get(tournament.mvp_user_id) as { pinned_badges_json: string } | undefined;
    if (prevUserRow) {
      const prevPins = parsePinnedBadges(prevUserRow.pinned_badges_json).filter(
        (k) => k !== badgeKey
      );
      db.prepare('UPDATE users SET pinned_badges_json = ? WHERE id = ?').run(
        JSON.stringify(prevPins),
        tournament.mvp_user_id
      );
    }
  }
  db.prepare('DELETE FROM user_badges WHERE badge_key = ?').run(badgeKey);

  const description = cleanNote
    ? `Awarded Match MVP in ${tournament.title} (${tournament.mode} · ${tournament.map}) — ${cleanNote}`
    : `Awarded Match MVP in ${tournament.title} (${tournament.mode} · ${tournament.map}).`;

  db.prepare('UPDATE tournaments SET mvp_user_id = ?, mvp_ign = ? WHERE id = ?').run(
    targetUser.id,
    targetUser.ign,
    tournament.id
  );

  db.prepare(
    `INSERT INTO user_badges (user_id, badge_key, title, description, tier, granted_by, granted_at)
     VALUES (?, ?, 'Match MVP', ?, 'gold', ?, ?)`
  ).run(targetUser.id, badgeKey, description, actor.id, nowIso);

  const currentPins = parsePinnedBadges(targetUser.pinned_badges_json);
  if (!currentPins.includes(badgeKey) && currentPins.length < 3) {
    const nextPins = [badgeKey, ...currentPins].slice(0, 3);
    db.prepare('UPDATE users SET pinned_badges_json = ? WHERE id = ?').run(
      JSON.stringify(nextPins),
      targetUser.id
    );
  }

  db.prepare(
    `INSERT INTO notifications (user_id, title, body, is_read, created_at)
     VALUES (?, ?, ?, 0, ?)`
  ).run(
    targetUser.id,
    `Match MVP Awarded — ${tournament.title}`,
    `You were selected as Match MVP for ${tournament.title}! Your gold Match MVP badge is now displayed on your profile & Achievements showcase${cleanNote ? ` (${cleanNote})` : ''}.`,
    nowIso
  );
}

interface PrizeTierItem {
  label: string;
  reward: number;
  note?: string;
}

interface CustomGameModeRecord {
  id: string;
  name: string;
  subtitle: string;
  allowedTypes: ('Solo' | 'Duo' | 'Squad')[];
  scoringStyle: 'win' | 'br';
  defaultSlots: number;
  allowAllMaps: boolean;
  imageUrl: string;
  createdAt: string;
}

const BUILTIN_MODE_NAMES_LOWER = new Set([
  'battle royale',
  'clash squad',
  'lone wolf',
  'free entry',
  'all',
]);

function normalizeCustomModesList(raw: unknown): CustomGameModeRecord[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set<'Solo' | 'Duo' | 'Squad'>(['Solo', 'Duo', 'Squad']);
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const out: CustomGameModeRecord[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 40) : '';
    if (name.length < 2) continue;
    const lowerName = name.toLowerCase();
    if (BUILTIN_MODE_NAMES_LOWER.has(lowerName) || seenNames.has(lowerName)) continue;

    const rawId =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-')
        : lowerName.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const id = rawId || `mode-${out.length + 1}`;
    if (seenIds.has(id)) continue;

    const rawTypes = Array.isArray(obj.allowedTypes)
      ? obj.allowedTypes.filter(
          (t): t is 'Solo' | 'Duo' | 'Squad' => typeof t === 'string' && validTypes.has(t as 'Solo' | 'Duo' | 'Squad')
        )
      : [];
    const allowedTypes: ('Solo' | 'Duo' | 'Squad')[] =
      rawTypes.length > 0 ? Array.from(new Set(rawTypes)) : ['Solo', 'Duo', 'Squad'];

    const scoringStyle: 'win' | 'br' = obj.scoringStyle === 'br' ? 'br' : 'win';
    const defaultSlots = Math.max(
      2,
      Math.min(200, Math.round(Number(obj.defaultSlots) || (scoringStyle === 'br' ? 48 : 8)))
    );
    const subtitle =
      typeof obj.subtitle === 'string' && obj.subtitle.trim()
        ? obj.subtitle.trim().slice(0, 60)
        : allowedTypes.join(' / ');
    const allowAllMaps = Boolean(obj.allowAllMaps);
    const imageUrl = typeof obj.imageUrl === 'string' ? obj.imageUrl.trim() : '';
    const createdAt =
      typeof obj.createdAt === 'string' && obj.createdAt.trim()
        ? obj.createdAt.trim()
        : new Date().toISOString();

    seenIds.add(id);
    seenNames.add(lowerName);
    out.push({
      id,
      name,
      subtitle,
      allowedTypes,
      scoringStyle,
      defaultSlots,
      allowAllMaps,
      imageUrl,
      createdAt,
    });
  }
  return out;
}

function getCustomModes(): CustomGameModeRecord[] {
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = 'custom_modes_json'")
    .get() as { value: string } | undefined;
  if (!row?.value) return [];
  try {
    return normalizeCustomModesList(JSON.parse(row.value));
  } catch {
    return [];
  }
}

function saveCustomModes(modes: CustomGameModeRecord[]): void {
  db.prepare(
    "INSERT INTO app_settings (key, value) VALUES ('custom_modes_json', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(JSON.stringify(modes));
}

function findCustomModeByFormat(format: string): CustomGameModeRecord | undefined {
  const target = format.trim().toLowerCase();
  if (!target) return undefined;
  return getCustomModes().find(
    (m) => m.name.toLowerCase() === target || m.id.toLowerCase() === target
  );
}

function isBrScoringFormat(format: string): boolean {
  if (format === 'Battle Royale') return true;
  if (format === 'Clash Squad' || format === 'Lone Wolf') return false;
  return findCustomModeByFormat(format)?.scoringStyle === 'br';
}

function isPerKillTierLabel(label: string): boolean {
  return (
    /\b(per[\s-]*kill|each[\s-]*kill|\/\s*kill|kill[\s-]*(prize|bonus|reward))\b/i.test(label) ||
    (/kill/i.test(label) && !/\b(most|top)\b/i.test(label))
  );
}

function buildDefaultPrizeTable(format: string, prizePool: number): PrizeTierItem[] {
  const pool = Math.max(0, Math.round(prizePool));
  if (pool <= 0) {
    return [{ label: 'Free Practice Match', reward: 0, note: 'No BC payout — bragging rights & rank practice' }];
  }
  if (isBrScoringFormat(format)) {
    const first = Math.round(pool * 0.5);
    const second = Math.round(pool * 0.25);
    const third = Math.max(0, pool - first - second);
    const perKill = pool >= 400 ? Math.max(10, Math.round(pool / 50)) : 0;
    const rows: PrizeTierItem[] = [
      { label: 'Rank #1 (Booyah Survival)', reward: first },
      { label: 'Rank #2 (Survival)', reward: second },
      { label: 'Rank #3 (Survival)', reward: third },
    ];
    if (perKill > 0) {
      rows.push({ label: 'Per Kill Bonus', reward: perKill, note: 'Paid per confirmed elimination' });
    }
    return rows;
  }
  return [{ label: 'Rank #1 (Winner)', reward: pool, note: 'Match Winner Prize' }];
}

function parsePrizeTable(raw: unknown): PrizeTierItem[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.label === 'string' && item.label.trim().length > 0)
      .slice(0, 20)
      .map((item) => ({
        label: String(item.label).trim().slice(0, 60),
        reward: Math.max(0, Math.min(1_000_000, Math.round(Number(item.reward) || 0))),
        ...(typeof item.note === 'string' && item.note.trim()
          ? { note: item.note.trim().slice(0, 80) }
          : {}),
      }));
  } catch {
    return [];
  }
}

function sanitizePrizeTable(input: unknown, format?: string): PrizeTierItem[] | null {
  if (input === undefined) return null;
  if (!Array.isArray(input)) return [];
  const rows = input
    .filter((item) => item && typeof item === 'object' && typeof (item as Record<string, unknown>).label === 'string')
    .map((item) => {
      const row = item as Record<string, unknown>;
      const label = String(row.label ?? '').trim().slice(0, 60);
      const reward = Math.max(0, Math.min(1_000_000, Math.round(Number(row.reward) || 0)));
      const note = typeof row.note === 'string' ? row.note.trim().slice(0, 80) : '';
      return {
        label,
        reward,
        ...(note ? { note } : {}),
      };
    })
    .filter((r) => r.label.length > 0)
    .slice(0, 20);
  if (format && !isBrScoringFormat(format)) {
    return rows.filter((r) => !isPerKillTierLabel(r.label));
  }
  return rows;
}

function getPerKillPrizeFromTournament(
  prizeTable: PrizeTierItem[],
  format: string,
  prizePool: number
): number {
  if (!isBrScoringFormat(format)) {
    return 0;
  }
  const explicit = prizeTable.find((p) => isPerKillTierLabel(p.label));
  if (explicit) {
    return Math.max(0, Math.round(Number(explicit.reward) || 0));
  }
  if (prizeTable.length === 0 && isBrScoringFormat(format) && prizePool >= 400) {
    return Math.max(10, Math.round(prizePool / 50));
  }
  return 0;
}

function getMatchPointsCountMap(): Map<number, number> {
  const counts = db
    .prepare('SELECT tournament_id, COUNT(*) as c FROM match_points_table GROUP BY tournament_id')
    .all() as { tournament_id: number; c: number }[];
  const map = new Map<number, number>();
  for (const row of counts) {
    map.set(Number(row.tournament_id), Number(row.c));
  }
  return map;
}

function resolvePlayerDisplayName(
  regIgn: unknown,
  userIgn: unknown,
  userFullName: unknown,
  userIdentifier: unknown,
  fallbackNumber: number
): string {
  const candidates = [regIgn, userIgn, userFullName];
  for (const c of candidates) {
    const trimmed = typeof c === 'string' ? c.trim() : '';
    if (trimmed.length > 0) return trimmed;
  }
  const idRaw = typeof userIdentifier === 'string' ? userIdentifier.trim() : '';
  if (idRaw.length > 0) {
    const handle = idRaw.split('@')[0]?.trim();
    if (handle) return handle;
  }
  return `Player #${Math.max(1, fallbackNumber)}`;
}

function getTeamSizeForMode(mode: string): number {
  if (mode === 'Squad') return 4;
  if (mode === 'Duo') return 2;
  return 1;
}

function getTeamAndSlotForMode(
  slotNumber: number,
  mode: string
): { teamNumber: number; teamSlot: number } {
  const safeSlot = Math.max(1, Math.trunc(slotNumber || 1));
  const teamSize = getTeamSizeForMode(mode);
  if (teamSize <= 1) {
    return { teamNumber: 0, teamSlot: safeSlot };
  }
  const teamNumber = Math.floor((safeSlot - 1) / teamSize) + 1;
  const teamSlot = ((safeSlot - 1) % teamSize) + 1;
  return { teamNumber, teamSlot };
}

function getMatchPointsTableRows(tournamentId: number) {
  const tournamentMeta = db
    .prepare('SELECT format, mode, prize_pool, prize_table_json FROM tournaments WHERE id = ?')
    .get(tournamentId) as
    | { format: string; mode: string; prize_pool: number; prize_table_json: string }
    | undefined;

  const formatStr = String(tournamentMeta?.format ?? 'Battle Royale');
  const modeStr = String(tournamentMeta?.mode ?? 'Solo');
  const isBattleRoyale = isBrScoringFormat(formatStr);
  const prizeTable = tournamentMeta ? parsePrizeTable(tournamentMeta.prize_table_json) : [];
  const perKillPrize = tournamentMeta
    ? getPerKillPrizeFromTournament(
        prizeTable,
        formatStr,
        Number(tournamentMeta.prize_pool ?? 0)
      )
    : 0;

  const joinedRegs = db
    .prepare(
      `SELECT r.id as reg_id, r.user_id, r.slot_number, r.team_name, r.ign, r.uid,
              u.ign as user_ign, u.full_name as user_full_name, u.identifier as user_identifier
       FROM registrations r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE r.tournament_id = ?`
    )
    .all(tournamentId) as {
    reg_id: number;
    user_id: number;
    slot_number: number;
    team_name: string;
    ign: string;
    uid: string;
    user_ign: string | null;
    user_full_name: string | null;
    user_identifier: string | null;
  }[];

  const regSlotRows = db
    .prepare(
      'SELECT registration_id, slot_number FROM registration_slots WHERE tournament_id = ? ORDER BY slot_number ASC'
    )
    .all(tournamentId) as { registration_id: number; slot_number: number }[];
  const slotsByRegId = new Map<number, number[]>();
  for (const sr of regSlotRows) {
    const list = slotsByRegId.get(Number(sr.registration_id)) ?? [];
    list.push(Number(sr.slot_number));
    slotsByRegId.set(Number(sr.registration_id), list);
  }

  const byUserId = new Map<number, (typeof joinedRegs)[number]>();
  const byUid = new Map<string, (typeof joinedRegs)[number]>();
  const byIgn = new Map<string, (typeof joinedRegs)[number]>();
  for (const r of joinedRegs) {
    byUserId.set(Number(r.user_id), r);
    if (String(r.uid ?? '').trim()) byUid.set(String(r.uid).trim(), r);
    const resolved = resolvePlayerDisplayName(
      r.ign,
      r.user_ign,
      r.user_full_name,
      r.user_identifier,
      Number(r.slot_number)
    );
    if (String(r.ign ?? '').trim()) byIgn.set(String(r.ign).trim().toLowerCase(), r);
    byIgn.set(resolved.toLowerCase(), r);
  }

  const rows = db
    .prepare(
      `SELECT * FROM match_points_table
       WHERE tournament_id = ?
       ORDER BY id ASC`
    )
    .all(tournamentId) as Record<string, unknown>[];

  const matchedList: {
    row: Record<string, unknown>;
    reg: (typeof joinedRegs)[number];
    rankOrder: number;
    kills: number;
    placementPoints: number;
    totalPoints: number;
    bcReward: number;
    killPrize: number;
    totalPrize: number;
  }[] = [];

  for (const r of rows) {
    const uidNum = r.user_id !== null && r.user_id !== undefined ? Number(r.user_id) : null;
    const uidStr = String(r.uid ?? '').trim();
    const ignStr = String(r.ign ?? '').trim().toLowerCase();
    const reg =
      (uidNum !== null ? byUserId.get(uidNum) : undefined) ??
      (uidStr ? byUid.get(uidStr) : undefined) ??
      (ignStr ? byIgn.get(ignStr) : undefined);
    if (reg) {
      const rankOrder = Math.max(0, Math.trunc(Number(r.rank_order ?? 0)));
      const kills = Math.max(0, Math.trunc(Number(r.kills ?? 0)));
      const placementPoints = Number(r.placement_points ?? 0);
      const bcReward = Number(r.bc_reward ?? 0);
      const killPrize = isBattleRoyale ? kills * perKillPrize : 0;
      const totalPrize = bcReward + killPrize;
      const totalPoints = isBattleRoyale ? kills + placementPoints : placementPoints;
      matchedList.push({
        row: r,
        reg,
        rankOrder,
        kills,
        placementPoints,
        totalPoints,
        bcReward,
        killPrize,
        totalPrize,
      });
    }
  }

  const hasExplicitRanks = matchedList.some((m) => m.rankOrder > 0);
  matchedList.sort((a, b) => {
    if (hasExplicitRanks) {
      const ra = a.rankOrder > 0 ? a.rankOrder : Number.MAX_SAFE_INTEGER;
      const rb = b.rankOrder > 0 ? b.rankOrder : Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
    }
    if (isBattleRoyale) {
      return (
        b.totalPrize - a.totalPrize ||
        b.kills - a.kills ||
        b.totalPoints - a.totalPoints ||
        b.placementPoints - a.placementPoints ||
        Number(a.row.id) - Number(b.row.id)
      );
    }
    return (
      b.bcReward - a.bcReward ||
      b.placementPoints - a.placementPoints ||
      b.kills - a.kills ||
      Number(a.row.id) - Number(b.row.id)
    );
  });

  return {
    perKillPrize,
    rows: matchedList.map((entry, idx) => {
      const { row: r, reg, kills, placementPoints, totalPoints, bcReward, killPrize, totalPrize } = entry;
      const bookedSlots = slotsByRegId.get(Number(reg.reg_id)) ?? [Number(reg.slot_number || idx + 1)];
      const slotNumber = bookedSlots[0] ?? Number(reg.slot_number || idx + 1);
      const teamInfo = getTeamAndSlotForMode(slotNumber, modeStr);
      const teamSlots = bookedSlots.map((s) => getTeamAndSlotForMode(s, modeStr).teamSlot);
      const editedIgn = String(r.ign ?? '').trim();
      const displayName = resolvePlayerDisplayName(
        editedIgn || reg.ign,
        reg.user_ign,
        reg.user_full_name,
        reg.user_identifier,
        slotNumber
      );
      const resolvedTeamName =
        String(r.team_name ?? reg.team_name ?? '').trim() ||
        (teamInfo.teamNumber > 0 ? `Team ${teamInfo.teamNumber}` : '');
      return {
        id: Number(r.id),
        rank: entry.rankOrder > 0 ? entry.rankOrder : idx + 1,
        tournamentId: Number(r.tournament_id),
        userId: Number(reg.user_id),
        slotNumber,
        slotNumbers: bookedSlots,
        teamNumber: teamInfo.teamNumber,
        teamSlot: teamInfo.teamSlot,
        teamSlots,
        teamName: resolvedTeamName,
        ign: displayName,
        uid: String(reg.uid ?? r.uid ?? ''),
        kills,
        placementPoints,
        totalPoints,
        bcReward,
        perKillPrize,
        killPrize,
        totalPrize,
        updatedAt: String(r.updated_at ?? ''),
      };
    }),
  };
}

function logAudit(
  actor: { id: number; fullName: string; role: string } | undefined,
  action: string,
  details: string
) {
  if (!actor) return;
  try {
    db.prepare(
      `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(actor.id, actor.fullName, actor.role, action, details, new Date().toISOString());
  } catch (err) {
    console.warn('Failed to write audit log:', err);
  }
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function createSessionForUser(userId: number): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    userId,
    expiresAt
  );
  return rawToken;
}

function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const token = getBearerToken(req);
  if (!token) return next();
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(tokenHash, new Date().toISOString()) as Record<string, unknown> | undefined;
  if (row) {
    if (Boolean(row.is_suspended)) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      req.suspended = true;
      return next();
    }
    req.user = mapUserRow(row);
    req.tokenHash = tokenHash;
  }
  next();
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  optionalAuth(req, res, () => {
    if (req.suspended) {
      res.status(403).json({ error: 'Account Suspended by Owner', code: 'ACCOUNT_SUSPENDED' });
      return;
    }
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    next();
  });
}

function requireStaffOrOwner(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'owner' && req.user?.role !== 'staff') {
      res.status(403).json({ error: 'Admin or Staff access required.' });
      return;
    }
    next();
  });
}

function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'owner') {
      res.status(403).json({ error: 'Super Admin (Owner) access required.' });
      return;
    }
    next();
  });
}

function requireStaffPermission(permission: keyof StaffPermissions) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    requireStaffOrOwner(req, res, () => {
      if (req.user!.role === 'staff' && !req.user!.staffPermissions[permission]) {
        res.status(403).json({ error: 'This Staff permission is disabled by the Owner.' });
        return;
      }
      next();
    });
  };
}

function sanitizeUrl(value: unknown, allowMailto = false): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (allowMailto && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function normalizePromoExternalUrl(value: unknown, allowBareDomain = true): string | null {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/\s/.test(trimmed)) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    if (!/^https?:/i.test(trimmed)) return null;
    return sanitizeUrl(trimmed);
  }
  if (allowBareDomain && /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)) {
    const normalized = sanitizeUrl(`https://${trimmed}`);
    if (normalized) {
      try {
        const parsed = new URL(normalized);
        return parsed.hostname.includes('.') ? parsed.toString() : null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function sanitizeImageSrc(value: unknown): string | null {
  if (value === undefined) return '';
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 900_000) return null;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if ((trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) && !trimmed.includes('..')) {
    return trimmed;
  }
  return sanitizeUrl(trimmed);
}

function getSignupBonusAmount(): number {
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = 'signup_bonus_bc'")
    .get() as { value: string } | undefined;
  const parsed = Math.trunc(Number(row?.value ?? 0));
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.min(100_000, parsed);
}

function getAppMediaConfig() {
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as {
    key: string;
    value: string;
  }[];
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const customModes = getCustomModes();
  const modeImages: Record<string, string> = {
    'Battle Royale': map.get('mode_image_br') ?? '',
    'Clash Squad': map.get('mode_image_cs') ?? '',
    'Lone Wolf': map.get('mode_image_lw') ?? '',
    'Free Entry': map.get('mode_image_free') ?? '',
    All: map.get('mode_image_all') ?? '',
  };
  for (const cm of customModes) {
    modeImages[cm.name] = map.get(`mode_image_custom_${cm.id}`) ?? cm.imageUrl ?? '';
  }
  const rawAccent = (map.get('brand_accent_color') ?? '#7C3AED').trim();
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(rawAccent) ? rawAccent.toUpperCase() : '#7C3AED';
  return {
    brandEmblemUrl: map.get('brand_emblem_url') ?? '',
    clientBannerUrl: map.get('brand_banner_url') ?? '',
    modeImages,
    customModes,
    signupBonusBc: getSignupBonusAmount(),
    branding: {
      appName: (map.get('brand_app_name') ?? '').trim() || 'ROYAL ESPORTS',
      appShortTag: ((map.get('brand_short_tag') ?? '').trim() || 'RE').toUpperCase().slice(0, 4),
      tagline: (map.get('brand_tagline') ?? '').trim() || 'Dominate the Arena',
      currencyName: (map.get('brand_currency_name') ?? '').trim() || 'Brutal Coins',
      currencySymbol: ((map.get('brand_currency_symbol') ?? '').trim() || 'BC')
        .toUpperCase()
        .slice(0, 6),
      accentColor,
    },
  };
}

const app = express();
app.use(express.json({ limit: '3mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, persistence: 'sqlite' });
});

// --- Auth Routes ---
app.post('/api/auth/signup', (req: Request, res: Response) => {
  const { identifier, password, fullName, ign, uid, referralCode } = req.body ?? {};
  if (
    typeof identifier !== 'string' ||
    typeof password !== 'string' ||
    typeof fullName !== 'string' ||
    typeof ign !== 'string' ||
    typeof uid !== 'string'
  ) {
    res.status(400).json({ error: 'All registration fields are required.' });
    return;
  }

  const cleanId = identifier.trim().toLowerCase();
  const cleanName = fullName.trim();
  const cleanIgn = ign.trim();
  const cleanUid = uid.trim();
  const cleanRefCode = typeof referralCode === 'string' ? referralCode.trim().toUpperCase() : '';

  if (cleanId.length < 3 || cleanId.length > 80) {
    res.status(400).json({ error: 'Enter a valid email, mobile number, or username.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }
  if (cleanName.length < 2 || cleanIgn.length < 2) {
    res.status(400).json({ error: 'Full Name and Free Fire IGN must be at least 2 characters.' });
    return;
  }
  if (!/^\d{6,14}$/.test(cleanUid)) {
    res.status(400).json({ error: 'Free Fire UID must be 6 to 14 digits.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE identifier = ?').get(cleanId);
  if (existing) {
    res.status(409).json({ error: 'An account with this email/mobile/username already exists.' });
    return;
  }

  let referrer: { id: number; uid: string; referral_code: string; is_suspended: number } | undefined;
  if (cleanRefCode.length > 0) {
    referrer = db
      .prepare('SELECT id, uid, referral_code, is_suspended FROM users WHERE UPPER(referral_code) = ?')
      .get(cleanRefCode) as
      | { id: number; uid: string; referral_code: string; is_suspended: number }
      | undefined;
    if (!referrer || Boolean(referrer.is_suspended)) {
      res.status(400).json({ error: 'Referral code not found or inactive.' });
      return;
    }
    if (referrer.uid === cleanUid) {
      res.status(400).json({ error: 'Cannot use your own Free Fire UID for a referral.' });
      return;
    }
  }

  const nowIso = new Date().toISOString();
  const newUserReferralCode = generateUniqueReferralCode(cleanIgn);
  const refConfig = getReferralConfig();
  const signupBonusBc = getSignupBonusAmount();

  try {
    db.exec('BEGIN IMMEDIATE');
    const insert = db
      .prepare(
        `INSERT INTO users (identifier, full_name, ign, uid, password_hash, role, wallet_balance, referral_code, notify_reminders, sound_haptics, card_view, created_at)
         VALUES (?, ?, ?, ?, ?, 'user', ?, ?, 1, 1, 'detailed', ?)`
      )
      .run(
        cleanId,
        cleanName,
        cleanIgn,
        cleanUid,
        hashPassword(password),
        signupBonusBc,
        newUserReferralCode,
        nowIso
      );
    const userId = Number(insert.lastInsertRowid);
    if (signupBonusBc > 0) {
      db.prepare(
        `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
         VALUES (?, 'Signup Bonus', ?, 'ROYAL ESPORTS Welcome Bonus', 'Completed', ?)`
      ).run(userId, signupBonusBc, nowIso);
    }
    const welcomeBody =
      signupBonusBc > 0
        ? `Your account is active with +${signupBonusBc} BC (Brutal Coins) Welcome Bonus. Join an upcoming lobby to compete.`
        : 'Your account is active. Join an upcoming lobby or add BC in your Wallet to compete.';
    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, 'Welcome to ROYAL ESPORTS', ?, 0, ?)`
    ).run(userId, welcomeBody, nowIso);

    if (referrer && refConfig.enabled) {
      // Zero upfront payout risk: referral starts in 'pending' until qualifying action completes
      db.prepare(
        `INSERT INTO referrals (referrer_id, referred_user_id, referral_code, status, qualifying_rule, reward_amount, referee_bonus_amount, created_at, completed_at)
         VALUES (?, ?, ?, 'pending', ?, 0, 0, ?, '')`
      ).run(referrer.id, userId, referrer.referral_code, refConfig.qualifyingRule, nowIso);
    }

    db.exec('COMMIT');

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
    const token = createSessionForUser(userId);
    res.status(201).json({ token, user: mapUserRow(userRow) });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Signup failed.' });
  }
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { identifier, password, expectedRole } = req.body ?? {};
  if (typeof identifier !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Identifier and password are required.' });
    return;
  }

  let normalizedExpectedRole: 'user' | 'staff' | 'owner' = 'user';
  if (typeof expectedRole === 'string' && expectedRole.trim()) {
    const rawExpected = expectedRole.trim().toLowerCase();
    if (rawExpected === 'player' || rawExpected === 'user') {
      normalizedExpectedRole = 'user';
    } else if (rawExpected === 'staff') {
      normalizedExpectedRole = 'staff';
    } else if (rawExpected === 'super_admin' || rawExpected === 'owner' || rawExpected === 'admin') {
      normalizedExpectedRole = 'owner';
    } else {
      res.status(400).json({ error: 'Invalid role selected for sign in.' });
      return;
    }
  }

  const cleanId = identifier.trim().toLowerCase();
  if (cleanId.length < 3) {
    res.status(400).json({ error: 'Enter your registered email, mobile number, or username.' });
    return;
  }
  const row = db.prepare('SELECT * FROM users WHERE identifier = ?').get(cleanId) as
    | Record<string, unknown>
    | undefined;
  if (!row || !verifyPassword(password, String(row.password_hash))) {
    res.status(401).json({ error: 'Invalid email/username or password. Please check your credentials and try again.' });
    return;
  }
  if (Boolean(row.is_suspended)) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(Number(row.id));
    res.status(403).json({ error: 'Account Suspended by Owner', code: 'ACCOUNT_SUSPENDED' });
    return;
  }
  const user = mapUserRow(row);
  if (user.role !== normalizedExpectedRole) {
    const actualLabel =
      user.role === 'owner' ? 'Super Admin' : user.role === 'staff' ? 'Staff' : 'Player';
    res.status(403).json({
      error:
        actualLabel === 'Player'
          ? 'Player accounts cannot sign in to Staff or Super Admin portals.'
          : `This account is a ${actualLabel} account. Use the ${actualLabel} portal to sign in.`,
    });
    return;
  }
  const token = createSessionForUser(user.id);
  res.json({ token, user });
});

const FIREBASE_PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || 'royal-esports-95b3e').trim();
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedFirebaseCerts: Record<string, string> = {};
let firebaseCertsExpiresAt = 0;

function toServerFirebaseEmail(identifier: string): string {
  const trimmed = identifier.trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return trimmed;
  }
  const safeSlug =
    trimmed
      .replace(/[^a-z0-9._+-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '') || 'player';
  return `${safeSlug}@users.royalesports.app`;
}

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && Object.keys(cachedFirebaseCerts).length > 0 && now < firebaseCertsExpiresAt) {
    return cachedFirebaseCerts;
  }
  const resp = await fetch(FIREBASE_CERTS_URL, { method: 'GET' });
  if (!resp.ok) {
    throw new Error(`Unable to load Firebase public certificates (${resp.status}).`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  cachedFirebaseCerts = certs;
  firebaseCertsExpiresAt = now + maxAgeSec * 1000;
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (segment.length % 4)) % 4);
  const jsonText = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(jsonText) as T;
}

async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email: string; name: string }> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    name?: string;
  }>(payloadB64);

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported Firebase token header.');
  }

  let certs = await getFirebasePublicCerts(false);
  let pem = certs[header.kid];
  if (!pem) {
    certs = await getFirebasePublicCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) {
    throw new Error('Unknown Firebase signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const sigBuf = Buffer.from(
    signatureB64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (signatureB64.length % 4)) % 4),
    'base64'
  );
  if (!verifier.verify(pem, sigBuf)) {
    throw new Error('Firebase token signature verification failed.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== expectedIssuer) {
    throw new Error('Firebase token project mismatch.');
  }
  if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) {
    throw new Error('Firebase token subject is invalid.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase session expired. Please sign in again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase token issued-at timestamp is invalid.');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) {
    throw new Error('Firebase auth timestamp is invalid.');
  }

  return {
    uid: payload.sub.trim(),
    email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '',
    name: typeof payload.name === 'string' ? payload.name.trim() : '',
  };
}

app.post('/api/auth/firebase-session', async (req: Request, res: Response) => {
  const { idToken, identifier, fullName, ign, uid, referralCode, expectedRole, mode } =
    req.body ?? {};
  if (typeof idToken !== 'string' || idToken.trim().length < 20) {
    res.status(400).json({ error: 'Valid Firebase ID token is required.' });
    return;
  }

  let normalizedExpectedRole: 'user' | 'staff' | 'owner' | null = null;
  if (typeof expectedRole === 'string' && expectedRole.trim()) {
    const rawExpected = expectedRole.trim().toLowerCase();
    if (rawExpected === 'player' || rawExpected === 'user') {
      normalizedExpectedRole = 'user';
    } else if (rawExpected === 'staff') {
      normalizedExpectedRole = 'staff';
    } else if (rawExpected === 'super_admin' || rawExpected === 'owner' || rawExpected === 'admin') {
      normalizedExpectedRole = 'owner';
    } else {
      res.status(400).json({ error: 'Invalid role selected for sign in.' });
      return;
    }
  }

  let verified: { uid: string; email: string; name: string };
  try {
    verified = await verifyFirebaseIdToken(idToken.trim());
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Firebase session verification failed.',
    });
    return;
  }

  const cleanRequestedId = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
  let row = db
    .prepare('SELECT * FROM users WHERE firebase_uid = ?')
    .get(verified.uid) as Record<string, unknown> | undefined;

  if (!row && verified.email) {
    const emailMatched = db
      .prepare('SELECT * FROM users WHERE identifier = ?')
      .get(verified.email) as Record<string, unknown> | undefined;
    if (emailMatched) {
      row = emailMatched;
    } else if (
      cleanRequestedId &&
      toServerFirebaseEmail(cleanRequestedId) === verified.email
    ) {
      row = db
        .prepare('SELECT * FROM users WHERE identifier = ?')
        .get(cleanRequestedId) as Record<string, unknown> | undefined;
    } else if (verified.email.endsWith('@users.royalesports.app')) {
      const stripped = verified.email.slice(0, -'@users.royalesports.app'.length);
      row = db
        .prepare('SELECT * FROM users WHERE identifier = ?')
        .get(stripped) as Record<string, unknown> | undefined;
    }
  }

  if (row) {
    if (mode === 'signup') {
      res.status(409).json({
        error: 'An account with this email/mobile/username already exists. Try signing in instead.',
      });
      return;
    }
    if (Boolean(row.is_suspended)) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(Number(row.id));
      res.status(403).json({ error: 'Account Suspended by Owner', code: 'ACCOUNT_SUSPENDED' });
      return;
    }
    const existingUser = mapUserRow(row);
    if (normalizedExpectedRole && existingUser.role !== normalizedExpectedRole) {
      const actualLabel =
        existingUser.role === 'owner'
          ? 'Super Admin'
          : existingUser.role === 'staff'
          ? 'Staff'
          : 'Player';
      res.status(403).json({
        error:
          actualLabel === 'Player'
            ? 'Player accounts cannot sign in to Staff or Super Admin portals.'
            : `This account is a ${actualLabel} account. Use the ${actualLabel} portal to sign in.`,
      });
      return;
    }

    if (String(row.firebase_uid ?? '') !== verified.uid) {
      db.prepare('UPDATE users SET firebase_uid = ? WHERE id = ?').run(verified.uid, existingUser.id);
      row = db.prepare('SELECT * FROM users WHERE id = ?').get(existingUser.id) as Record<
        string,
        unknown
      >;
    }

    const token = createSessionForUser(existingUser.id);
    res.json({ token, user: mapUserRow(row) });
    return;
  }

  if (normalizedExpectedRole && normalizedExpectedRole !== 'user') {
    res.status(403).json({
      error: 'No Staff or Super Admin account exists for these credentials.',
    });
    return;
  }

  // New Firebase-authenticated user: strictly provision as 'user' (Player) role only
  const resolvedId =
    cleanRequestedId && toServerFirebaseEmail(cleanRequestedId) === verified.email
      ? cleanRequestedId
      : verified.email.endsWith('@users.royalesports.app')
      ? verified.email.slice(0, -'@users.royalesports.app'.length)
      : verified.email || `fb_${verified.uid.slice(0, 12)}`;

  const cleanName =
    typeof fullName === 'string' && fullName.trim().length >= 2
      ? fullName.trim()
      : verified.name || 'Arena Player';
  const cleanIgn =
    typeof ign === 'string' && ign.trim().length >= 2
      ? ign.trim()
      : verified.name || 'RE丨PLAYER';
  const cleanUid =
    typeof uid === 'string' && /^\d{6,14}$/.test(uid.trim())
      ? uid.trim()
      : String(1000000000 + crypto.randomInt(0, 899999999));

  if (mode === 'signup') {
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Full Name must be at least 2 characters.' });
      return;
    }
    if (typeof ign !== 'string' || ign.trim().length < 2) {
      res.status(400).json({ error: 'Free Fire IGN must be at least 2 characters.' });
      return;
    }
    if (typeof uid !== 'string' || !/^\d{6,14}$/.test(uid.trim())) {
      res.status(400).json({ error: 'Free Fire UID must be 6 to 14 digits.' });
      return;
    }
  }

  const cleanRefCode = typeof referralCode === 'string' ? referralCode.trim().toUpperCase() : '';
  let referrer: { id: number; uid: string; referral_code: string; is_suspended: number } | undefined;
  if (cleanRefCode.length > 0) {
    referrer = db
      .prepare('SELECT id, uid, referral_code, is_suspended FROM users WHERE UPPER(referral_code) = ?')
      .get(cleanRefCode) as
      | { id: number; uid: string; referral_code: string; is_suspended: number }
      | undefined;
    if (!referrer || Boolean(referrer.is_suspended)) {
      res.status(400).json({ error: 'Referral code not found or inactive.' });
      return;
    }
    if (referrer.uid === cleanUid) {
      res.status(400).json({ error: 'Cannot use your own Free Fire UID for a referral.' });
      return;
    }
  }

  const nowIso = new Date().toISOString();
  const newUserReferralCode = generateUniqueReferralCode(cleanIgn);
  const refConfig = getReferralConfig();
  const signupBonusBc = getSignupBonusAmount();

  try {
    db.exec('BEGIN IMMEDIATE');
    const insert = db
      .prepare(
        `INSERT INTO users (identifier, firebase_uid, full_name, ign, uid, password_hash, role, wallet_balance, referral_code, notify_reminders, sound_haptics, card_view, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'user', ?, ?, 1, 1, 'detailed', ?)`
      )
      .run(
        resolvedId,
        verified.uid,
        cleanName,
        cleanIgn,
        cleanUid,
        hashPassword(crypto.randomBytes(24).toString('hex')),
        signupBonusBc,
        newUserReferralCode,
        nowIso
      );
    const userId = Number(insert.lastInsertRowid);
    if (signupBonusBc > 0) {
      db.prepare(
        `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
         VALUES (?, 'Signup Bonus', ?, 'ROYAL ESPORTS Welcome Bonus', 'Completed', ?)`
      ).run(userId, signupBonusBc, nowIso);
    }
    const welcomeBody =
      signupBonusBc > 0
        ? `Your account is active with +${signupBonusBc} BC (Brutal Coins) Welcome Bonus. Join an upcoming lobby to compete.`
        : 'Your account is active. Join an upcoming lobby or add BC in your Wallet to compete.';
    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, 'Welcome to ROYAL ESPORTS', ?, 0, ?)`
    ).run(userId, welcomeBody, nowIso);

    if (referrer && refConfig.enabled) {
      db.prepare(
        `INSERT INTO referrals (referrer_id, referred_user_id, referral_code, status, qualifying_rule, reward_amount, referee_bonus_amount, created_at, completed_at)
         VALUES (?, ?, ?, 'pending', ?, 0, 0, ?, '')`
      ).run(referrer.id, userId, referrer.referral_code, refConfig.qualifyingRule, nowIso);
    }

    db.exec('COMMIT');
    const createdRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<
      string,
      unknown
    >;
    const token = createSessionForUser(userId);
    res.status(201).json({ token, user: mapUserRow(createdRow) });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Firebase session creation failed.' });
  }
});

app.get('/api/auth/super-admin-status', (_req: Request, res: Response) => {
  const row = db
    .prepare("SELECT COUNT(*) as count FROM users WHERE role IN ('owner', 'admin')")
    .get() as { count: number };
  res.json({ hasSuperAdmin: Number(row?.count ?? 0) > 0 });
});

app.post('/api/auth/super-admin-setup', (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRecoveryRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many setup attempts. Please try again later.' });
    return;
  }

  const { fullName, identifier, password, ign, uid } = req.body ?? {};
  if (typeof identifier !== 'string' || typeof password !== 'string' || typeof fullName !== 'string') {
    res.status(400).json({ error: 'Full name, Super Admin identifier, and password are required.' });
    return;
  }

  const cleanId = identifier.trim().toLowerCase();
  const cleanName = fullName.trim();
  const cleanIgn = typeof ign === 'string' && ign.trim().length >= 2 ? ign.trim() : 'BE丨MARSHAL';
  const cleanUid = typeof uid === 'string' && /^\d{6,14}$/.test(uid.trim()) ? uid.trim() : '1000000001';

  if (cleanId.length < 3 || cleanId.length > 80) {
    res.status(400).json({ error: 'Enter a valid Super Admin email or username (3 to 80 characters).' });
    return;
  }
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Organizer full name must be at least 2 characters.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Super Admin password must be 6 to 128 characters.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const referralCode = generateUniqueReferralCode(cleanIgn);

  try {
    db.exec('BEGIN IMMEDIATE');
    const ownerCountRow = db
      .prepare("SELECT COUNT(*) as count FROM users WHERE role IN ('owner', 'admin')")
      .get() as { count: number };
    if (Number(ownerCountRow?.count ?? 0) > 0) {
      db.exec('ROLLBACK');
      res.status(403).json({
        error: 'Initial Super Admin is already configured. Sign in with your Super Admin credentials.',
      });
      return;
    }

    const dupRow = db.prepare('SELECT id FROM users WHERE identifier = ?').get(cleanId);
    if (dupRow) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'An account with this email or username already exists.' });
      return;
    }

    const insert = db
      .prepare(
        `INSERT INTO users (identifier, full_name, ign, uid, password_hash, role, wallet_balance, referral_code, notify_reminders, sound_haptics, card_view, created_at)
         VALUES (?, ?, ?, ?, ?, 'owner', 0, ?, 1, 1, 'detailed', ?)`
      )
      .run(
        cleanId,
        cleanName,
        cleanIgn,
        cleanUid,
        hashPassword(password),
        referralCode,
        nowIso
      );
    const ownerId = Number(insert.lastInsertRowid);

    db.prepare(
      'INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      ownerId,
      cleanName,
      'owner',
      'Initial Super Admin Created',
      `One-time Super Admin setup completed for ${cleanId}`,
      nowIso
    );
    db.exec('COMMIT');

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(ownerId) as Record<string, unknown>;
    const token = createSessionForUser(ownerId);
    res.status(201).json({ token, user: mapUserRow(userRow) });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Initial Super Admin setup failed.' });
  }
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (req.tokenHash) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
  }
  res.json({ ok: true });
});

const RECOVERY_RATE_WINDOW_MS = 15 * 60_000;
const RECOVERY_RATE_MAX = 20;
const recoveryRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRecoveryRateLimit(ip: string): boolean {
  const now = Date.now();
  for (const [key, bucket] of recoveryRateBuckets.entries()) {
    if (bucket.resetAt <= now) {
      recoveryRateBuckets.delete(key);
    }
  }
  const existing = recoveryRateBuckets.get(ip);
  if (!existing || existing.resetAt <= now) {
    recoveryRateBuckets.set(ip, { count: 1, resetAt: now + RECOVERY_RATE_WINDOW_MS });
    return true;
  }
  if (existing.count >= RECOVERY_RATE_MAX) {
    return false;
  }
  existing.count += 1;
  return true;
}

function getPlatformRecoveryStatus(): {
  configured: boolean;
  source: 'env' | 'claimed' | 'none';
  mailConfigured: boolean;
} {
  const envKey = (process.env.PLATFORM_RECOVERY_KEY || '').trim();
  const dbRow = db
    .prepare("SELECT value FROM app_settings WHERE key = 'platform_recovery_key_hash'")
    .get() as { value: string } | undefined;
  const hasEnv = envKey.length > 0;
  const hasClaimed = Boolean(dbRow?.value && dbRow.value.trim().length > 0);
  const mailConfigured = Boolean(
    (process.env.RESEND_API_KEY || '').trim() && (process.env.MAIL_FROM || '').trim()
  );
  return {
    configured: hasEnv || hasClaimed,
    source: hasEnv ? 'env' : hasClaimed ? 'claimed' : 'none',
    mailConfigured,
  };
}

function verifyPlatformRecoveryKey(candidate: string): boolean {
  const clean = candidate.trim();
  if (!clean) return false;
  const envKey = (process.env.PLATFORM_RECOVERY_KEY || '').trim();
  if (envKey.length > 0) {
    const candidateDigest = crypto.createHash('sha256').update(clean).digest();
    const envDigest = crypto.createHash('sha256').update(envKey).digest();
    return crypto.timingSafeEqual(candidateDigest, envDigest);
  }
  const dbRow = db
    .prepare("SELECT value FROM app_settings WHERE key = 'platform_recovery_key_hash'")
    .get() as { value: string } | undefined;
  if (!dbRow?.value || !dbRow.value.trim()) {
    return false;
  }
  return verifyPassword(clean, dbRow.value);
}

async function sendPasswordResetEmail(
  toEmail: string,
  otpCode: string,
  ign: string
): Promise<boolean> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.MAIL_FROM || '').trim();
  if (!apiKey || !fromEmail || !toEmail.includes('@')) {
    return false;
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: 'ROYAL ESPORTS — Password Reset Verification Code',
        text: `Hi ${ign || 'Player'},\n\nYour ROYAL ESPORTS password reset code is: ${otpCode}\nThis code expires in 10 minutes.\n\nIf you did not request a password reset, you can safely ignore this email.`,
      }),
    });
    return response.ok;
  } catch (err) {
    console.warn('Password reset email delivery failed:', err);
    return false;
  }
}

app.get('/api/auth/recovery-status', (_req: Request, res: Response) => {
  res.json(getPlatformRecoveryStatus());
});

app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRecoveryRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many recovery attempts. Please try again in a few minutes.' });
    return;
  }

  const { identifier, roleTab } = req.body ?? {};
  if (typeof identifier !== 'string' || identifier.trim().length < 3) {
    res.status(400).json({ error: 'Enter your registered email, phone number, or username.' });
    return;
  }

  const cleanId = identifier.trim().toLowerCase();
  const row = db
    .prepare('SELECT id, identifier, full_name, ign, role, is_suspended FROM users WHERE identifier = ?')
    .get(cleanId) as
    | {
        id: number;
        identifier: string;
        full_name: string;
        ign: string;
        role: string;
        is_suspended: number;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'No registered account found for that email, phone, or username.' });
    return;
  }

  if (Boolean(row.is_suspended)) {
    res.status(403).json({ error: 'Account is suspended. Contact tournament support.' });
    return;
  }

  const targetRole = normalizeRole(row.role);
  const requestedTab = typeof roleTab === 'string' ? roleTab.trim().toLowerCase() : 'player';

  // Strictly block player recovery flow from ever initiating resets on Staff or Super Admin accounts
  if (requestedTab === 'player' && targetRole !== 'user') {
    res.status(403).json({
      error:
        'Player recovery cannot reset Staff or Super Admin credentials. Select your Staff or Super Admin role tab.',
    });
    return;
  }

  if (targetRole === 'staff') {
    const nowIso = new Date().toISOString();
    const owners = db.prepare("SELECT id FROM users WHERE role IN ('owner', 'admin')").all() as {
      id: number;
    }[];
    const notifyOwner = db.prepare(
      'INSERT INTO notifications (user_id, title, body, is_read, created_at) VALUES (?, ?, ?, 0, ?)'
    );
    for (const owner of owners) {
      notifyOwner.run(
        owner.id,
        'Staff Password Reset Request',
        `Staff member ${row.full_name} (${row.identifier}) requested a password reset. Open Manage Staff to set a new password.`,
        nowIso
      );
    }
    db.prepare(
      'INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      row.id,
      row.full_name,
      'staff',
      'Staff Password Reset Requested',
      `Staff ${row.full_name} (${row.identifier}) submitted a password reset request for Super Admin review`,
      nowIso
    );
    res.json({
      ok: true,
      flow: 'staff_admin_required',
      message:
        'Staff passwords are controlled by Super Admin. A reset alert has been sent to your Super Admin console.',
    });
    return;
  }

  if (targetRole === 'owner') {
    res.json({
      ok: true,
      flow: 'platform_recovery_required',
      ...getPlatformRecoveryStatus(),
      message:
        'Super Admin password reset requires the Platform Recovery Key (or contact platform support).',
    });
    return;
  }

  // Player ('user') OTP recovery flow
  const otpCode = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashToken(otpCode);
  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + 10 * 60_000).toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(row.id);
    db.prepare(
      'INSERT INTO password_resets (user_id, token_hash, attempts, used, expires_at, created_at) VALUES (?, ?, 0, 0, ?, ?)'
    ).run(row.id, otpHash, expiresIso, nowIso);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const sentViaEmail = await sendPasswordResetEmail(row.identifier, otpCode, row.ign);
  if (sentViaEmail) {
    res.json({
      ok: true,
      flow: 'otp',
      deliveryMode: 'email',
      expiresInMinutes: 10,
      message: 'A 6-digit password reset OTP has been sent to your registered email.',
    });
    return;
  }

  if (process.env.NODE_ENV !== 'production') {
    res.json({
      ok: true,
      flow: 'otp',
      deliveryMode: 'local_preview',
      previewOtp: otpCode,
      expiresInMinutes: 10,
      message:
        'Local / Demo recovery mode (no external email server connected). Use the 6-digit verification code below to reset your password.',
    });
    return;
  }

  res.status(503).json({
    error:
      'Email OTP delivery is not configured on this server. Contact support or your organizer to recover your account.',
  });
});

app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRecoveryRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many reset attempts. Please try again later.' });
    return;
  }

  const { identifier, otp, newPassword } = req.body ?? {};
  if (typeof identifier !== 'string' || identifier.trim().length < 3) {
    res.status(400).json({ error: 'Registered account identifier is required.' });
    return;
  }
  if (typeof otp !== 'string' || !/^\d{6}$/.test(otp.trim())) {
    res.status(400).json({ error: 'Enter the 6-digit verification code.' });
    return;
  }
  if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be 6 to 128 characters.' });
    return;
  }

  const cleanId = identifier.trim().toLowerCase();
  const userRow = db
    .prepare('SELECT id, identifier, role, is_suspended FROM users WHERE identifier = ?')
    .get(cleanId) as
    | { id: number; identifier: string; role: string; is_suspended: number }
    | undefined;

  if (!userRow) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  // Never allow OTP flow to reset Staff or Super Admin passwords
  if (normalizeRole(userRow.role) !== 'user') {
    res.status(403).json({
      error: 'Player OTP recovery cannot reset Staff or Super Admin accounts.',
    });
    return;
  }

  if (Boolean(userRow.is_suspended)) {
    res.status(403).json({ error: 'Account is suspended. Contact support.' });
    return;
  }

  const resetRow = db
    .prepare(
      'SELECT id, token_hash, attempts, expires_at FROM password_resets WHERE user_id = ? AND used = 0 ORDER BY id DESC LIMIT 1'
    )
    .get(userRow.id) as
    | { id: number; token_hash: string; attempts: number; expires_at: string }
    | undefined;

  if (!resetRow) {
    res.status(400).json({ error: 'No active reset request found. Request a new code.' });
    return;
  }

  if (new Date(resetRow.expires_at).getTime() <= Date.now()) {
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRow.id);
    res.status(400).json({ error: 'Verification code expired. Please request a new code.' });
    return;
  }

  if (Number(resetRow.attempts) >= 5) {
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRow.id);
    res.status(429).json({ error: 'Too many incorrect codes entered. Request a new recovery code.' });
    return;
  }

  const submittedHashBuf = Buffer.from(hashToken(otp.trim()), 'hex');
  const storedHashBuf = Buffer.from(String(resetRow.token_hash), 'hex');
  const otpValid =
    submittedHashBuf.length === storedHashBuf.length &&
    crypto.timingSafeEqual(submittedHashBuf, storedHashBuf);

  if (!otpValid) {
    db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?').run(resetRow.id);
    res.status(400).json({ error: 'Invalid verification code. Please check and try again.' });
    return;
  }

  const nextHash = hashPassword(newPassword);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(userRow.id);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, userRow.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userRow.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({
    ok: true,
    message: 'Password updated successfully! You can now sign in with your new password.',
  });
});

app.post('/api/auth/platform-recovery-setup', (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRecoveryRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many requests. Please try again later.' });
    return;
  }

  const envKey = (process.env.PLATFORM_RECOVERY_KEY || '').trim();
  if (envKey.length > 0) {
    res.status(403).json({
      error: 'Platform Recovery Key is already configured by environment secrets.',
    });
    return;
  }

  const { recoveryKey } = req.body ?? {};
  if (typeof recoveryKey !== 'string' || recoveryKey.trim().length < 8 || recoveryKey.trim().length > 128) {
    res.status(400).json({ error: 'Platform Recovery Key must be 8 to 128 characters.' });
    return;
  }

  const cleanKey = recoveryKey.trim();
  const hashedKey = hashPassword(cleanKey);

  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare("SELECT value FROM app_settings WHERE key = 'platform_recovery_key_hash'")
      .get() as { value: string } | undefined;
    if (existing?.value && existing.value.trim().length > 0) {
      db.exec('ROLLBACK');
      res.status(403).json({
        error: 'Platform Recovery Key has already been claimed. Enter your existing Platform Recovery Key.',
      });
      return;
    }

    db.prepare(
      "INSERT INTO app_settings (key, value) VALUES ('platform_recovery_key_hash', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).run(hashedKey);

    db.prepare(
      'INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      0,
      'Platform Operator',
      'owner',
      'Configured Platform Recovery Key',
      'Initial Platform Recovery Master Key claimed for Super Admin lockout protection',
      new Date().toISOString()
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({
    ok: true,
    ...getPlatformRecoveryStatus(),
    message: 'Platform Recovery Key saved. You can now use it below to reset your Super Admin password.',
  });
});

app.post('/api/auth/super-admin-recovery/reset', (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRecoveryRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many recovery attempts. Please try again later.' });
    return;
  }

  const status = getPlatformRecoveryStatus();
  if (!status.configured) {
    res.status(400).json({
      error: 'No Platform Recovery Key is configured yet. Set it up first before recovering Super Admin access.',
    });
    return;
  }

  const { identifier, recoveryKey, newPassword } = req.body ?? {};
  if (typeof recoveryKey !== 'string' || !verifyPlatformRecoveryKey(recoveryKey)) {
    res.status(401).json({ error: 'Invalid Platform Recovery Key.' });
    return;
  }
  if (typeof identifier !== 'string' || identifier.trim().length < 3) {
    res.status(400).json({ error: 'Enter the locked Super Admin email or username.' });
    return;
  }
  if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New Super Admin password must be 6 to 128 characters.' });
    return;
  }

  const cleanId = identifier.trim().toLowerCase();
  const targetRow = db
    .prepare('SELECT id, full_name, identifier, role, is_suspended FROM users WHERE identifier = ?')
    .get(cleanId) as
    | { id: number; full_name: string; identifier: string; role: string; is_suspended: number }
    | undefined;

  if (!targetRow || normalizeRole(targetRow.role) !== 'owner') {
    res.status(404).json({ error: 'No Super Admin account matches that email or username.' });
    return;
  }

  if (Boolean(targetRow.is_suspended)) {
    res.status(403).json({ error: 'Target account is suspended.' });
    return;
  }

  const nextHash = hashPassword(newPassword);
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, targetRow.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetRow.id);
    db.prepare(
      'INSERT INTO notifications (user_id, title, body, is_read, created_at) VALUES (?, ?, ?, 0, ?)'
    ).run(
      targetRow.id,
      'Super Admin Password Recovered',
      'Your Super Admin password was reset using the Platform Recovery Master Key and all previous sessions were signed out.',
      nowIso
    );
    db.prepare(
      'INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      targetRow.id,
      'Platform Recovery',
      'owner',
      'Recovered Super Admin Password',
      `Platform Recovery Master Key reset password for Super Admin ${targetRow.identifier}`,
      nowIso
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({
    ok: true,
    message: 'Super Admin password has been reset. Sign in with your new password.',
  });
});

app.get('/api/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.user });
});

app.patch('/api/me/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { fullName, ign, uid, avatarUrl, bio, pinnedBadges, notifyReminders, soundHaptics, cardView } =
    req.body ?? {};

  const nextName = typeof fullName === 'string' ? fullName.trim() : req.user!.fullName;
  const nextIgn = typeof ign === 'string' ? ign.trim() : req.user!.ign;
  const nextUid = typeof uid === 'string' ? uid.trim() : req.user!.uid;
  const nextBio =
    typeof bio === 'string' ? bio.trim().slice(0, 160) : req.user!.bio;
  const nextNotify =
    typeof notifyReminders === 'boolean' ? (notifyReminders ? 1 : 0) : req.user!.notifyReminders ? 1 : 0;
  const nextHaptics =
    typeof soundHaptics === 'boolean' ? (soundHaptics ? 1 : 0) : req.user!.soundHaptics ? 1 : 0;
  const nextCardView = cardView === 'compact' || cardView === 'detailed' ? cardView : req.user!.cardView;

  let nextAvatar = req.user!.avatarUrl;
  if (avatarUrl !== undefined) {
    const cleanAv = sanitizeImageSrc(avatarUrl);
    if (cleanAv === null) {
      res.status(400).json({ error: 'Invalid profile avatar image or URL.' });
      return;
    }
    nextAvatar = cleanAv;
  }

  let nextPinned = req.user!.pinnedBadges;
  if (Array.isArray(pinnedBadges)) {
    nextPinned = pinnedBadges
      .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
      .map((k) => k.trim().slice(0, 48))
      .slice(0, 3);
  }

  if (nextName.length < 2 || nextIgn.length < 2) {
    res.status(400).json({ error: 'Display Name and Free Fire IGN must be at least 2 characters.' });
    return;
  }
  if (!/^\d{6,14}$/.test(nextUid)) {
    res.status(400).json({ error: 'Free Fire UID must be 6 to 14 digits.' });
    return;
  }

  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(
      `UPDATE users
       SET full_name = ?, ign = ?, uid = ?, avatar_url = ?, bio = ?, pinned_badges_json = ?,
           notify_reminders = ?, sound_haptics = ?, card_view = ?
       WHERE id = ?`
    ).run(
      nextName,
      nextIgn,
      nextUid,
      nextAvatar,
      nextBio,
      JSON.stringify(nextPinned),
      nextNotify,
      nextHaptics,
      nextCardView,
      userId
    );

    if (typeof fullName === 'string' && typeof ign === 'string' && typeof uid === 'string') {
      tryCompleteReferralInTx(userId, 'profile_verified', new Date().toISOString());
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not update profile.' });
    return;
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  res.json({ user: mapUserRow(updated) });
});

app.get('/api/me/showcase', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const profile = buildPublicPlayerProfile(req.user!.id);
  if (!profile) {
    res.status(404).json({ error: 'Profile not found.' });
    return;
  }
  res.json({ profile });
});

app.get('/api/players/:id/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'Invalid player ID.' });
    return;
  }
  const profile = buildPublicPlayerProfile(targetId);
  if (!profile) {
    res.status(404).json({ error: 'Player profile not found.' });
    return;
  }
  res.json({ profile });
});

app.get('/api/leaderboard', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  const rawCat = typeof req.query.category === 'string' ? req.query.category : 'Weekly';
  const allowedCats = new Set(['Weekly', 'Solo BR', 'Squad']);
  const category = allowedCats.has(rawCat) ? rawCat : 'Weekly';

  const rows = db
    .prepare(
      `SELECT l.*, u.avatar_url as user_avatar
       FROM leaderboard_entries l
       LEFT JOIN users u ON u.id = l.user_id
       WHERE l.category = ?
       ORDER BY l.points DESC, l.wins DESC, l.kills DESC, l.id ASC`
    )
    .all(category) as Record<string, unknown>[];

  const entries = rows.map((r, idx) => ({
    id: Number(r.id),
    rank: idx + 1,
    userId: r.user_id !== null && r.user_id !== undefined ? Number(r.user_id) : null,
    category: String(r.category),
    playerName: String(r.player_name),
    ign: String(r.ign),
    teamName: String(r.team_name ?? ''),
    avatarUrl: String(r.user_avatar ?? ''),
    wins: Number(r.wins),
    kills: Number(r.kills),
    points: Number(r.points),
    bcEarned: Number(r.bc_earned),
    updatedAt: String(r.updated_at),
  }));

  res.json({ entries });
});

// --- Tournaments & Registrations ---
app.get('/api/tournaments', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM tournaments ORDER BY featured DESC, start_time ASC')
    .all() as Record<string, unknown>[];

  const joinedIds = new Set<number>();
  if (req.user) {
    const regs = db
      .prepare('SELECT tournament_id FROM registrations WHERE user_id = ?')
      .all(req.user.id) as { tournament_id: number }[];
    for (const r of regs) joinedIds.add(Number(r.tournament_id));
  }

  const pointsCountMap = getMatchPointsCountMap();

  const tournaments = rows.map((row) => {
    const id = Number(row.id);
    const isJoined = joinedIds.has(id);
    const rawRoomId = String(row.room_id ?? '').trim();
    const rawRoomPass = String(row.room_password ?? '').trim();
    const roomReleased = Boolean(rawRoomId && rawRoomPass);
    const roomLocked = Boolean(row.room_locked);
    const hasPendingResult = Boolean(
      Number(row.has_draft_result ?? 0) === 1 || String(row.pending_winner_summary ?? '').trim()
    );
    const canViewCredentials = isJoined && roomReleased && !roomLocked;

    return {
      id,
      title: String(row.title),
      mode: String(row.mode),
      format: String(row.format),
      map: String(row.map),
      entryType: String(row.entry_type),
      entryFee: Number(row.entry_fee),
      prizePool: Number(row.prize_pool),
      prizeTable: parsePrizeTable(row.prize_table_json),
      startTime: String(row.start_time),
      totalSlots: Number(row.total_slots),
      joinedSlots: Number(row.joined_slots),
      status: String(row.status),
      rules: String(row.rules),
      featured: Boolean(row.featured),
      imageUrl: String(row.image_url ?? ''),
      winnerSummary: String(row.winner_summary),
      hasPendingResult,
      prizesCredited: Boolean(row.prizes_credited),
      prizesCreditedAt: String(row.prizes_credited_at ?? ''),
      roomReleased,
      roomLocked,
      roomId: canViewCredentials ? rawRoomId : '',
      roomPassword: canViewCredentials ? rawRoomPass : '',
      mvpUserId:
        row.mvp_user_id !== null && row.mvp_user_id !== undefined ? Number(row.mvp_user_id) : null,
      mvpIgn: String(row.mvp_ign ?? ''),
      pointsCount: pointsCountMap.get(id) ?? 0,
      isJoined,
    };
  });

  res.json({ tournaments });
});

app.get('/api/media', (_req: Request, res: Response) => {
  res.json(getAppMediaConfig());
});

app.get('/api/banners', (_req: Request, res: Response) => {
  const rows = db
    .prepare(
      'SELECT * FROM promo_banners WHERE COALESCE(is_active, 1) = 1 ORDER BY sort_order ASC, id ASC'
    )
    .all() as Record<string, unknown>[];

  res.json({
    banners: rows.map((b) => ({
      id: Number(b.id),
      title: String(b.title),
      subtitle: String(b.subtitle),
      tag: String(b.tag),
      target: String(b.target),
      linkUrl: String(b.link_url ?? ''),
      buttonLabel: String(b.button_label ?? ''),
      isActive: Number(b.is_active ?? 1) === 1,
      accent: (b.accent === 'amber' || b.accent === 'slate' ? b.accent : 'crimson') as
        | 'crimson'
        | 'amber'
        | 'slate',
      imageUrl: String(b.image_url ?? ''),
      sortOrder: Number(b.sort_order),
    })),
  });
});

app.post('/api/tournaments/:id/join', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (req.user!.role !== 'user') {
    res.status(403).json({
      error: 'Management accounts (Owner / Staff) are strictly for moderation and cannot join tournaments.',
    });
    return;
  }

  const tournamentId = Number(req.params.id);
  if (!Number.isInteger(tournamentId) || tournamentId <= 0) {
    res.status(400).json({ error: 'Invalid tournament ID.' });
    return;
  }

  const {
    ign,
    uid,
    teamName,
    teammates,
    slotNumber: requestedSlotRaw,
    slotNumbers: requestedSlotsRaw,
    teamNumber: requestedTeamRaw,
    teamSlot: requestedTeamSlotRaw,
  } = req.body ?? {};
  const submittedIgn = typeof ign === 'string' ? ign.trim().slice(0, 60) : '';
  const submittedUid = typeof uid === 'string' ? uid.trim() : '';
  const cleanTeam = typeof teamName === 'string' ? teamName.trim().slice(0, 40) : '';

  const userId = req.user!.id;
  const userProfileRow = db
    .prepare('SELECT wallet_balance, full_name, ign, uid, identifier FROM users WHERE id = ?')
    .get(userId) as
    | {
        wallet_balance: number;
        full_name: string;
        ign: string;
        uid: string;
        identifier: string;
      }
    | undefined;

  if (!userProfileRow) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }

  const cleanUid = /^\d{6,14}$/.test(submittedUid)
    ? submittedUid
    : String(userProfileRow.uid ?? '').trim();

  if (!/^\d{6,14}$/.test(cleanUid)) {
    res.status(400).json({ error: 'Enter a valid 6-14 digit numeric Free Fire UID.' });
    return;
  }

  const cleanTeammates: { ign: string; uid: string }[] = [];
  if (Array.isArray(teammates)) {
    for (const member of teammates.slice(0, 3)) {
      if (member && typeof member.ign === 'string' && typeof member.uid === 'string') {
        const mIgn = member.ign.trim();
        const mUid = member.uid.trim();
        if (mIgn.length >= 2 && /^\d{6,14}$/.test(mUid)) {
          cleanTeammates.push({ ign: mIgn, uid: mUid });
        } else if (mIgn.length > 0 || mUid.length > 0) {
          res.status(400).json({ error: 'All teammate IGNs (min 2 chars) and UIDs (6-14 digits) must be valid.' });
          return;
        }
      }
    }
  }

  const nowIso = new Date().toISOString();

  try {
    db.exec('BEGIN IMMEDIATE');
    const tournament = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(tournamentId) as
      | Record<string, unknown>
      | undefined;

    if (!tournament) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const status = String(tournament.status);
    if (status !== 'Upcoming' && status !== 'Live') {
      db.exec('ROLLBACK');
      res.status(400).json({ error: `Cannot join a ${status.toLowerCase()} tournament.` });
      return;
    }
    if (Boolean(tournament.room_locked)) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'Match has started and room is locked. Registration is closed.' });
      return;
    }

    const existingReg = db
      .prepare('SELECT id FROM registrations WHERE tournament_id = ? AND user_id = ?')
      .get(tournamentId, userId);
    if (existingReg) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'You have already joined this tournament.' });
      return;
    }

    const totalSlots = Number(tournament.total_slots);
    const modeStr = String(tournament.mode ?? 'Solo');
    const teamSize = getTeamSizeForMode(modeStr);

    const occupiedRows = db
      .prepare('SELECT slot_number FROM registration_slots WHERE tournament_id = ?')
      .all(tournamentId) as { slot_number: number }[];
    const occupiedSet = new Set(occupiedRows.map((r) => Number(r.slot_number)));

    if (occupiedSet.size >= totalSlots) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'This tournament lobby is full.' });
      return;
    }

    let targetSlots: number[] = [];
    if (Array.isArray(requestedSlotsRaw) && requestedSlotsRaw.length > 0) {
      const parsedList: number[] = [];
      for (const rawItem of requestedSlotsRaw) {
        const parsed = Number(rawItem);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > totalSlots) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: `Select valid slots between 1 and ${totalSlots}.` });
          return;
        }
        parsedList.push(parsed);
      }
      targetSlots = Array.from(new Set(parsedList)).sort((a, b) => a - b);
    } else if (requestedSlotRaw !== undefined && requestedSlotRaw !== null && requestedSlotRaw !== '') {
      const parsedSlot = Number(requestedSlotRaw);
      if (!Number.isInteger(parsedSlot) || parsedSlot < 1 || parsedSlot > totalSlots) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: `Select a valid slot between 1 and ${totalSlots}.` });
        return;
      }
      targetSlots = [parsedSlot];
    } else if (
      requestedTeamRaw !== undefined &&
      requestedTeamRaw !== null &&
      requestedTeamSlotRaw !== undefined &&
      requestedTeamSlotRaw !== null
    ) {
      const parsedTeam = Number(requestedTeamRaw);
      const parsedTeamSlot = Number(requestedTeamSlotRaw);
      if (
        !Number.isInteger(parsedTeam) ||
        parsedTeam < 1 ||
        !Number.isInteger(parsedTeamSlot) ||
        parsedTeamSlot < 1 ||
        parsedTeamSlot > teamSize
      ) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Select a valid team and slot for this match.' });
        return;
      }
      const computedSlot =
        teamSize <= 1 ? parsedTeamSlot : (parsedTeam - 1) * teamSize + parsedTeamSlot;
      if (computedSlot < 1 || computedSlot > totalSlots) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Selected team slot exceeds lobby capacity.' });
        return;
      }
      targetSlots = [computedSlot];
    } else {
      for (let s = 1; s <= totalSlots; s += 1) {
        if (!occupiedSet.has(s)) {
          targetSlots = [s];
          break;
        }
      }
    }

    if (targetSlots.length === 0) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'Select at least one open slot to join.' });
      return;
    }

    if (teamSize <= 1 && targetSlots.length > 1) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'Solo matches allow only 1 slot per player.' });
      return;
    }

    if (targetSlots.length > teamSize) {
      db.exec('ROLLBACK');
      res.status(400).json({
        error: `You can book at most ${teamSize} slots in a ${modeStr} team.`,
      });
      return;
    }

    if (teamSize > 1 && targetSlots.length > 1) {
      const distinctTeams = new Set(
        targetSlots.map((s) => getTeamAndSlotForMode(s, modeStr).teamNumber)
      );
      if (distinctTeams.size !== 1) {
        db.exec('ROLLBACK');
        res.status(400).json({
          error: 'Multiple selected slots must belong to the same team.',
        });
        return;
      }
    }

    if (targetSlots.some((s) => occupiedSet.has(s))) {
      db.exec('ROLLBACK');
      res.status(409).json({
        error: 'One or more selected slots are already occupied. Please select open slots.',
      });
      return;
    }

    const slotNumber = targetSlots[0];
    const teamInfo = getTeamAndSlotForMode(slotNumber, modeStr);
    const teamSlots = targetSlots.map((s) => getTeamAndSlotForMode(s, modeStr).teamSlot);
    const finalTeamName =
      cleanTeam || (teamInfo.teamNumber > 0 ? `Team ${teamInfo.teamNumber}` : '');
    const slotLabel =
      teamInfo.teamNumber > 0
        ? targetSlots.length > 1
          ? `Team ${teamInfo.teamNumber} · Slots ${teamSlots.join(', ')}`
          : `Team ${teamInfo.teamNumber} · Slot ${teamSlots[0]}`
        : `Slot #${slotNumber}`;

    const entryType = String(tournament.entry_type);
    const entryFee = Number(tournament.entry_fee);
    const totalEntryFee =
      entryType === 'Points' && entryFee > 0 ? entryFee * targetSlots.length : 0;
    const userRow = db
      .prepare('SELECT wallet_balance, full_name, ign, identifier FROM users WHERE id = ?')
      .get(userId) as {
      wallet_balance: number;
      full_name: string;
      ign: string;
      identifier: string;
    };

    if (totalEntryFee > 0) {
      if (userRow.wallet_balance < totalEntryFee) {
        db.exec('ROLLBACK');
        res.status(400).json({
          error: `Insufficient wallet balance (${userRow.wallet_balance} BC). Need ${totalEntryFee} BC for ${targetSlots.length} ${targetSlots.length === 1 ? 'slot' : 'slots'}.`,
        });
        return;
      }
      db.prepare('UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ?').run(
        totalEntryFee,
        userId
      );
      db.prepare(
        `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
         VALUES (?, 'Entry Fee', ?, ?, 'Completed', ?)`
      ).run(
        userId,
        -totalEntryFee,
        `Joined Match #BE-${tournamentId} (${slotLabel}) · ${String(tournament.title)}`,
        nowIso
      );
    }

    const cleanIgn = resolvePlayerDisplayName(
      submittedIgn,
      userRow.ign,
      userRow.full_name,
      userRow.identifier,
      slotNumber
    );

    if (!String(userRow.ign ?? '').trim() && submittedIgn.length >= 2) {
      db.prepare('UPDATE users SET ign = ? WHERE id = ?').run(cleanIgn, userId);
    }

    const insertRegRes = db
      .prepare(
        `INSERT INTO registrations (tournament_id, user_id, slot_number, slots_count, fee_paid, team_name, ign, uid, teammates_json, joined_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        tournamentId,
        userId,
        slotNumber,
        targetSlots.length,
        totalEntryFee,
        finalTeamName,
        cleanIgn,
        cleanUid,
        JSON.stringify(cleanTeammates),
        nowIso
      );
    const registrationId = Number(insertRegRes.lastInsertRowid);
    const insertSlotStmt = db.prepare(
      'INSERT INTO registration_slots (registration_id, tournament_id, slot_number) VALUES (?, ?, ?)'
    );
    for (const s of targetSlots) {
      insertSlotStmt.run(registrationId, tournamentId, s);
    }

    const updatedJoinedCount = (
      db
        .prepare('SELECT COUNT(*) as count FROM registration_slots WHERE tournament_id = ?')
        .get(tournamentId) as { count: number }
    ).count;

    db.prepare('UPDATE tournaments SET joined_slots = ? WHERE id = ?').run(
      updatedJoinedCount,
      tournamentId
    );
    db.prepare('UPDATE users SET matches_played = matches_played + 1 WHERE id = ?').run(userId);

    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(
      userId,
      `${slotLabel} Confirmed`,
      `You are registered for ${String(tournament.title)}. Check My Matches for Room ID & Password updates.`,
      nowIso
    );

    const joinTrigger = totalEntryFee > 0 ? 'paid_match' : 'first_match';
    tryCompleteReferralInTx(userId, joinTrigger, nowIso);

    db.exec('COMMIT');

    const refreshedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
    res.status(201).json({
      ok: true,
      slotNumber,
      slotNumbers: targetSlots,
      teamNumber: teamInfo.teamNumber,
      teamSlot: teamInfo.teamSlot,
      teamSlots,
      totalEntryFee,
      user: mapUserRow(refreshedUser),
    });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to join tournament.' });
  }
});

app.get('/api/my-matches', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT r.id as reg_id, r.slot_number, r.team_name, r.ign, r.uid, r.teammates_json, r.joined_at,
              t.*
       FROM registrations r
       JOIN tournaments t ON t.id = r.tournament_id
       WHERE r.user_id = ?
       ORDER BY t.start_time DESC`
    )
    .all(req.user!.id) as Record<string, unknown>[];

  const mySlotRows = db
    .prepare(
      `SELECT rs.registration_id, rs.slot_number
       FROM registration_slots rs
       JOIN registrations r ON r.id = rs.registration_id
       WHERE r.user_id = ?
       ORDER BY rs.slot_number ASC`
    )
    .all(req.user!.id) as { registration_id: number; slot_number: number }[];
  const slotsByRegId = new Map<number, number[]>();
  for (const sr of mySlotRows) {
    const list = slotsByRegId.get(Number(sr.registration_id)) ?? [];
    list.push(Number(sr.slot_number));
    slotsByRegId.set(Number(sr.registration_id), list);
  }

  const pointsCountMap = getMatchPointsCountMap();

  const matches = rows.map((row) => {
    let teammates: { ign: string; uid: string }[] = [];
    try {
      teammates = JSON.parse(String(row.teammates_json));
    } catch {
      teammates = [];
    }
    const rawRoomId = String(row.room_id ?? '').trim();
    const rawRoomPass = String(row.room_password ?? '').trim();
    const roomReleased = Boolean(rawRoomId && rawRoomPass);
    const roomLocked = Boolean(row.room_locked);
    const hasPendingResult = Boolean(
      Number(row.has_draft_result ?? 0) === 1 || String(row.pending_winner_summary ?? '').trim()
    );
    const canViewCredentials = roomReleased && !roomLocked;
    const modeStr = String(row.mode ?? 'Solo');
    const regId = Number(row.reg_id);
    const bookedSlots = slotsByRegId.get(regId) ?? [Number(row.slot_number)];
    const slotNum = bookedSlots[0] ?? Number(row.slot_number);
    const teamInfo = getTeamAndSlotForMode(slotNum, modeStr);
    const teamSlots = bookedSlots.map((s) => getTeamAndSlotForMode(s, modeStr).teamSlot);

    return {
      registrationId: regId,
      tournamentId: Number(row.id),
      slotNumber: slotNum,
      slotNumbers: bookedSlots,
      teamNumber: teamInfo.teamNumber,
      teamSlot: teamInfo.teamSlot,
      teamSlots,
      teamName: String(row.team_name),
      ign: String(row.ign),
      uid: String(row.uid),
      teammates,
      joinedAt: String(row.joined_at),
      tournament: {
        id: Number(row.id),
        title: String(row.title),
        mode: String(row.mode),
        format: String(row.format),
        map: String(row.map),
        entryType: String(row.entry_type),
        entryFee: Number(row.entry_fee),
        prizePool: Number(row.prize_pool),
        prizeTable: parsePrizeTable(row.prize_table_json),
        startTime: String(row.start_time),
        totalSlots: Number(row.total_slots),
        joinedSlots: Number(row.joined_slots),
        status: String(row.status),
        rules: String(row.rules),
        featured: Boolean(row.featured),
        imageUrl: String(row.image_url ?? ''),
        winnerSummary: String(row.winner_summary),
        hasPendingResult,
        prizesCredited: Boolean(row.prizes_credited),
        prizesCreditedAt: String(row.prizes_credited_at ?? ''),
        mvpUserId:
          row.mvp_user_id !== null && row.mvp_user_id !== undefined
            ? Number(row.mvp_user_id)
            : null,
        mvpIgn: String(row.mvp_ign ?? ''),
        pointsCount: pointsCountMap.get(Number(row.id)) ?? 0,
        roomReleased,
        roomLocked,
        roomId: canViewCredentials ? rawRoomId : '',
        roomPassword: canViewCredentials ? rawRoomPass : '',
        isJoined: true,
      },
    };
  });

  res.json({ matches });
});

// --- Wallet & Notifications ---
app.get('/api/wallet', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user!.id) as Record<string, unknown>[];

  const reqRows = db
    .prepare('SELECT * FROM wallet_requests WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user!.id) as Record<string, unknown>[];

  const transactions = rows.map((r) => ({
    id: Number(r.id),
    userId: Number(r.user_id),
    type: String(r.type),
    amount: Number(r.amount),
    description: String(r.description),
    status: String(r.status),
    createdAt: String(r.created_at),
  }));

  const requests = reqRows.map((r) => ({
    id: Number(r.id),
    userId: Number(r.user_id),
    requestType: (r.request_type === 'withdrawal' ? 'withdrawal' : 'deposit') as
      | 'deposit'
      | 'withdrawal',
    amount: Number(r.amount),
    method: String(r.method),
    accountDetail: String(r.account_detail),
    status: (r.status === 'Approved' || r.status === 'Rejected' ? r.status : 'Pending') as
      | 'Pending'
      | 'Approved'
      | 'Rejected',
    adminNote: String(r.admin_note),
    screenshotUrl: String(r.screenshot_url ?? ''),
    createdAt: String(r.created_at),
    resolvedAt: String(r.resolved_at),
  }));

  let totalWinnings = 0;
  let totalDeposited = 0;
  let totalWithdrawn = 0;
  let pendingDeposits = 0;
  let pendingWithdrawals = 0;

  for (const tx of transactions) {
    if (tx.type === 'Match Winning' && tx.status === 'Completed' && tx.amount > 0) {
      totalWinnings += tx.amount;
    }
  }
  for (const wr of requests) {
    if (wr.requestType === 'deposit') {
      if (wr.status === 'Approved') totalDeposited += wr.amount;
      if (wr.status === 'Pending') pendingDeposits += wr.amount;
    } else {
      if (wr.status === 'Approved') totalWithdrawn += wr.amount;
      if (wr.status === 'Pending') pendingWithdrawals += wr.amount;
    }
  }

  res.json({
    balance: req.user!.walletBalance,
    summary: {
      totalWinnings,
      totalDeposited,
      totalWithdrawn,
      pendingDeposits,
      pendingWithdrawals,
    },
    transactions,
    requests,
  });
});

app.post('/api/wallet/deposit', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { amount, method, reference, screenshotUrl } = req.body ?? {};
  const cleanAmount = Math.round(Number(amount));
  const allowedMethods = new Set(['UPI', 'GPay', 'PhonePe', 'Paytm']);
  const cleanRef = typeof reference === 'string' ? reference.trim().slice(0, 60) : '';
  const cleanScreenshot = sanitizeImageSrc(screenshotUrl);

  if (!Number.isFinite(cleanAmount) || cleanAmount < 10 || cleanAmount > 50000) {
    res.status(400).json({ error: 'Deposit amount must be between 10 and 50,000 BC.' });
    return;
  }
  if (typeof method !== 'string' || !allowedMethods.has(method)) {
    res.status(400).json({ error: 'Select a valid payment method (UPI, GPay, PhonePe, Paytm).' });
    return;
  }
  if (cleanRef.length < 4) {
    res.status(400).json({ error: 'Enter a valid UTR / Transaction Reference ID (min 4 characters).' });
    return;
  }
  if (cleanScreenshot === null) {
    res.status(400).json({
      error: 'Transaction screenshot must be a valid JPG, PNG, or WebP image (under 900KB).',
    });
    return;
  }

  const userId = req.user!.id;
  const nowIso = new Date().toISOString();

  try {
    db.exec('BEGIN IMMEDIATE');
    const txInsert = db
      .prepare(
        `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
         VALUES (?, 'Deposit Request', ?, ?, 'Pending', ?)`
      )
      .run(userId, cleanAmount, `Add Brutal Coins via ${method} (Ref: ${cleanRef})`, nowIso);
    const txId = Number(txInsert.lastInsertRowid);

    const reqInsert = db
      .prepare(
        `INSERT INTO wallet_requests (user_id, request_type, amount, method, account_detail, status, admin_note, screenshot_url, transaction_id, created_at, resolved_at)
         VALUES (?, 'deposit', ?, ?, ?, 'Pending', '', ?, ?, ?, '')`
      )
      .run(userId, cleanAmount, method, cleanRef, cleanScreenshot, txId, nowIso);

    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(
      userId,
      `Deposit Request Submitted (+${cleanAmount} BC)`,
      `Your ${method} deposit (Ref: ${cleanRef}) is pending Marshal verification.`,
      nowIso
    );

    db.exec('COMMIT');
    res.status(201).json({ ok: true, requestId: Number(reqInsert.lastInsertRowid) });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Deposit request failed.' });
  }
});

app.post('/api/wallet/withdraw', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { amount, method, destination } = req.body ?? {};
  const cleanAmount = Math.round(Number(amount));
  const allowedMethods = new Set(['UPI', 'Paytm', 'Free Fire Redeem Code']);
  const cleanDest = typeof destination === 'string' ? destination.trim().slice(0, 80) : '';

  if (!Number.isFinite(cleanAmount) || cleanAmount < 100 || cleanAmount > 50000) {
    res.status(400).json({ error: 'Minimum withdrawal is 100 BC (max 50,000 BC).' });
    return;
  }
  if (typeof method !== 'string' || !allowedMethods.has(method)) {
    res.status(400).json({ error: 'Select a valid payout method.' });
    return;
  }
  if (cleanDest.length < 4) {
    res.status(400).json({ error: 'Enter a valid UPI ID, Paytm number, or email for payout.' });
    return;
  }

  const userId = req.user!.id;
  const nowIso = new Date().toISOString();

  try {
    db.exec('BEGIN IMMEDIATE');
    const userRow = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(userId) as
      | { wallet_balance: number }
      | undefined;
    if (!userRow || userRow.wallet_balance < cleanAmount) {
      db.exec('ROLLBACK');
      res.status(400).json({
        error: `Insufficient balance (${userRow?.wallet_balance ?? 0} BC) for ${cleanAmount} BC withdrawal.`,
      });
      return;
    }

    const nextBalance = userRow.wallet_balance - cleanAmount;
    db.prepare('UPDATE users SET wallet_balance = ? WHERE id = ?').run(nextBalance, userId);

    const txInsert = db
      .prepare(
        `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
         VALUES (?, 'Withdrawal', ?, ?, 'Pending', ?)`
      )
      .run(userId, -cleanAmount, `Withdraw via ${method} (${cleanDest})`, nowIso);
    const txId = Number(txInsert.lastInsertRowid);

    const reqInsert = db
      .prepare(
        `INSERT INTO wallet_requests (user_id, request_type, amount, method, account_detail, status, admin_note, transaction_id, created_at, resolved_at)
         VALUES (?, 'withdrawal', ?, ?, ?, 'Pending', '', ?, ?, '')`
      )
      .run(userId, cleanAmount, method, cleanDest, txId, nowIso);

    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(
      userId,
      `Withdrawal Requested (-${cleanAmount} BC)`,
      `${cleanAmount} BC held for ${method} payout to ${cleanDest}. Marshals review within 2 hours.`,
      nowIso
    );

    db.exec('COMMIT');
    const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<
      string,
      unknown
    >;
    res.status(201).json({
      ok: true,
      requestId: Number(reqInsert.lastInsertRowid),
      user: mapUserRow(updatedUser),
    });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Withdrawal request failed.' });
  }
});

// --- User Referral Hub ---
app.get('/api/referrals', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const config = getReferralConfig();

  const rows = db
    .prepare(
      `SELECT r.id, r.status, r.qualifying_rule, r.reward_amount, r.created_at, r.completed_at,
              u.ign, u.uid
       FROM referrals r
       JOIN users u ON u.id = r.referred_user_id
       WHERE r.referrer_id = ?
       ORDER BY r.id DESC`
    )
    .all(userId) as Record<string, unknown>[];

  const invites = rows.map((r) => {
    const rawUid = String(r.uid ?? '');
    const maskedUid = rawUid.length > 4 ? `${rawUid.slice(0, 2)}••••${rawUid.slice(-2)}` : '••••';
    const rawStatus = String(r.status);
    const normStatus: 'pending' | 'completed' | 'rejected' =
      rawStatus === 'completed' ? 'completed' : rawStatus === 'rejected' ? 'rejected' : 'pending';
    return {
      id: Number(r.id),
      ign: String(r.ign),
      maskedUid,
      status: normStatus,
      qualifyingRule: (
        r.qualifying_rule === 'paid_match' || r.qualifying_rule === 'profile_verified'
          ? r.qualifying_rule
          : 'first_match'
      ) as ReferralQualifyingRule,
      rewardAmount: Number(r.reward_amount ?? 0),
      createdAt: String(r.created_at),
      completedAt: String(r.completed_at ?? ''),
    };
  });

  const completedCount = invites.filter((i) => i.status === 'completed').length;
  const pendingCount = invites.filter((i) => i.status === 'pending').length;
  const totalEarnedBc = invites.reduce(
    (sum, i) => (i.status === 'completed' ? sum + i.rewardAmount : sum),
    0
  );

  const myRefRow = db
    .prepare(
      `SELECT r.status, r.qualifying_rule, r.referee_bonus_amount, ref.ign as referrer_ign
       FROM referrals r
       JOIN users ref ON ref.id = r.referrer_id
       WHERE r.referred_user_id = ?`
    )
    .get(userId) as
    | {
        status: string;
        qualifying_rule: string;
        referee_bonus_amount: number;
        referrer_ign: string;
      }
    | undefined;

  const myRefStatus: 'pending' | 'completed' | 'rejected' =
    myRefRow?.status === 'completed'
      ? 'completed'
      : myRefRow?.status === 'rejected'
      ? 'rejected'
      : 'pending';

  res.json({
    referralCode: req.user!.referralCode,
    config,
    stats: {
      totalInvited: invites.length,
      completedCount,
      pendingCount,
      totalEarnedBc,
    },
    invites,
    referredBy: myRefRow
      ? {
          referrerIgn: myRefRow.referrer_ign,
          status: myRefStatus,
          qualifyingRule: config.qualifyingRule,
          refereeBonusAmount:
            myRefRow.status === 'completed'
              ? myRefRow.referee_bonus_amount
              : config.refereeBonusAmount,
        }
      : null,
  });
});

app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.user!.id) as Record<string, unknown>[];

  res.json({
    notifications: rows.map((r) => ({
      id: Number(r.id),
      title: String(r.title),
      body: String(r.body),
      isRead: Boolean(r.is_read),
      createdAt: String(r.created_at),
    })),
  });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

// --- Support, FAQs & Community Links ---
app.get('/api/support/meta', (_req: Request, res: Response) => {
  const faqs = db
    .prepare('SELECT id, question, answer FROM faqs ORDER BY sort_order ASC, id ASC')
    .all() as { id: number; question: string; answer: string }[];

  const settingsRows = db.prepare('SELECT key, value FROM app_settings').all() as {
    key: string;
    value: string;
  }[];
  const map = new Map(settingsRows.map((s) => [s.key, s.value]));

  res.json({
    faqs,
    links: {
      telegramUrl: map.get('telegram_url') ?? 'https://t.me/brutalera_esports',
      instagramUrl: map.get('instagram_url') ?? 'https://instagram.com/brutalera.gg',
      whatsappUrl: map.get('whatsapp_url') ?? 'https://wa.me/919999999999',
      discordUrl: map.get('discord_url') ?? 'https://discord.gg/brutalera',
      supportEmail: map.get('support_email') ?? 'support@brutalera.gg',
    },
  });
});

app.get('/api/tickets', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM tickets WHERE user_id = ? ORDER BY updated_at DESC')
    .all(req.user!.id) as Record<string, unknown>[];

  res.json({
    tickets: rows.map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      category: String(r.category),
      matchId: String(r.match_id),
      message: String(r.message),
      adminReply: String(r.admin_reply),
      status: String(r.status),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    })),
  });
});

app.post('/api/tickets', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { category, matchId, message } = req.body ?? {};
  const allowedCategories = new Set([
    'Room ID Issue',
    'Match Result Dispute',
    'Account/UID Issue',
    'General Help',
  ]);
  if (typeof category !== 'string' || !allowedCategories.has(category)) {
    res.status(400).json({ error: 'Select a valid issue category.' });
    return;
  }
  if (typeof message !== 'string' || message.trim().length < 8) {
    res.status(400).json({ error: 'Describe your issue with at least 8 characters.' });
    return;
  }
  const cleanMatchId = typeof matchId === 'string' ? matchId.trim().slice(0, 24) : '';
  const nowIso = new Date().toISOString();

  const insert = db
    .prepare(
      `INSERT INTO tickets (user_id, category, match_id, message, admin_reply, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, '', 'Open', ?, ?)`
    )
    .run(req.user!.id, category, cleanMatchId, message.trim().slice(0, 1200), nowIso, nowIso);

  const row = db.prepare('SELECT * FROM tickets WHERE id = ?').get(Number(insert.lastInsertRowid)) as Record<
    string,
    unknown
  >;

  res.status(201).json({
    ticket: {
      id: Number(row.id),
      userId: Number(row.user_id),
      category: String(row.category),
      matchId: String(row.match_id),
      message: String(row.message),
      adminReply: String(row.admin_reply),
      status: String(row.status),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    },
  });
});

// --- Admin & Staff Routes (Role-Protected) ---
app.get('/api/admin/overview', requireStaffOrOwner, (req: AuthenticatedRequest, res: Response) => {
  const isOwner = req.user!.role === 'owner';
  const perms = req.user!.staffPermissions;

  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const activeTournaments = (
    db.prepare("SELECT COUNT(*) as c FROM tournaments WHERE status IN ('Upcoming', 'Live')").get() as {
      c: number;
    }
  ).c;
  const totalRegistrations = (
    db.prepare('SELECT COALESCE(SUM(joined_slots), 0) as c FROM tournaments').get() as { c: number }
  ).c;
  const openTickets = (
    db.prepare("SELECT COUNT(*) as c FROM tickets WHERE status != 'Resolved'").get() as { c: number }
  ).c;

  const pointsCountMap = getMatchPointsCountMap();

  const tournaments = (
    db.prepare('SELECT * FROM tournaments ORDER BY created_at DESC').all() as Record<string, unknown>[]
  ).map((row) => {
    const rawRoomId = String(row.room_id ?? '').trim();
    const rawRoomPass = String(row.room_password ?? '').trim();
    const canSeeRoomCreds = isOwner || perms.publishRoom;
    return {
      id: Number(row.id),
      title: String(row.title),
      mode: String(row.mode),
      format: String(row.format),
      map: String(row.map),
      entryType: String(row.entry_type),
      entryFee: Number(row.entry_fee),
      prizePool: Number(row.prize_pool),
      prizeTable: parsePrizeTable(row.prize_table_json),
      startTime: String(row.start_time),
      totalSlots: Number(row.total_slots),
      joinedSlots: Number(row.joined_slots),
      status: String(row.status),
      rules: String(row.rules),
      featured: Boolean(row.featured),
      imageUrl: String(row.image_url ?? ''),
      roomId: canSeeRoomCreds ? rawRoomId : '',
      roomPassword: canSeeRoomCreds ? rawRoomPass : '',
      roomReleased: Boolean(rawRoomId && rawRoomPass),
      roomLocked: Boolean(row.room_locked),
      hasPendingResult: Boolean(
        Number(row.has_draft_result ?? 0) === 1 || String(row.pending_winner_summary ?? '').trim()
      ),
      prizesCredited: Boolean(row.prizes_credited),
      prizesCreditedAt: String(row.prizes_credited_at ?? ''),
      winnerSummary: String(row.winner_summary),
      pendingWinnerSummary: String(row.pending_winner_summary ?? ''),
      mvpUserId:
        row.mvp_user_id !== null && row.mvp_user_id !== undefined ? Number(row.mvp_user_id) : null,
      mvpIgn: String(row.mvp_ign ?? ''),
      pointsCount: pointsCountMap.get(Number(row.id)) ?? 0,
    };
  });

  const users = isOwner
    ? (
        db
          .prepare(
            "SELECT id, identifier, full_name, ign, uid, role, wallet_balance, referral_code, avatar_url, bio, matches_played, wins_count, kills_count, is_suspended, staff_permissions_json, created_at FROM users WHERE role = 'user' ORDER BY id ASC"
          )
          .all() as Record<string, unknown>[]
      ).map((u) => {
        const uRole = normalizeRole(u.role);
        return {
          id: Number(u.id),
          identifier: String(u.identifier),
          fullName: String(u.full_name),
          ign: String(u.ign),
          uid: String(u.uid),
          role: uRole,
          walletBalance: Number(u.wallet_balance),
          referralCode: String(u.referral_code ?? ''),
          avatarUrl: String(u.avatar_url ?? ''),
          bio: String(u.bio ?? ''),
          matchesPlayed: Number(u.matches_played ?? 0),
          winsCount: Number(u.wins_count ?? 0),
          killsCount: Number(u.kills_count ?? 0),
          isSuspended: Boolean(u.is_suspended),
          staffPermissions: parseStaffPermissions(u.staff_permissions_json, uRole),
          createdAt: String(u.created_at),
        };
      })
    : [];

  const tickets =
    isOwner || perms.replyTickets
      ? (
          db
            .prepare(
              `SELECT t.*, u.ign as user_ign, u.uid as user_uid
               FROM tickets t
               JOIN users u ON u.id = t.user_id
               ORDER BY CASE t.status WHEN 'Open' THEN 0 WHEN 'In Review' THEN 1 ELSE 2 END, t.updated_at DESC`
            )
            .all() as Record<string, unknown>[]
        ).map((r) => ({
          id: Number(r.id),
          userId: Number(r.user_id),
          userIgn: String(r.user_ign),
          userUid: String(r.user_uid),
          category: String(r.category),
          matchId: String(r.match_id),
          message: String(r.message),
          adminReply: String(r.admin_reply),
          status: String(r.status),
          createdAt: String(r.created_at),
          updatedAt: String(r.updated_at),
        }))
      : [];

  const banners = isOwner
    ? (
        db.prepare('SELECT * FROM promo_banners ORDER BY sort_order ASC, id ASC').all() as Record<
          string,
          unknown
        >[]
      ).map((b) => ({
        id: Number(b.id),
        title: String(b.title),
        subtitle: String(b.subtitle),
        tag: String(b.tag),
        target: String(b.target),
        linkUrl: String(b.link_url ?? ''),
        buttonLabel: String(b.button_label ?? ''),
        isActive: Number(b.is_active ?? 1) === 1,
        accent: (b.accent === 'amber' || b.accent === 'slate' ? b.accent : 'crimson') as
          | 'crimson'
          | 'amber'
          | 'slate',
        imageUrl: String(b.image_url ?? ''),
        sortOrder: Number(b.sort_order),
      }))
    : [];

  const walletRequests = isOwner
    ? (
        db
          .prepare(
            `SELECT wr.*, u.ign as user_ign, u.uid as user_uid
             FROM wallet_requests wr
             JOIN users u ON u.id = wr.user_id
             ORDER BY CASE wr.status WHEN 'Pending' THEN 0 ELSE 1 END, wr.created_at DESC`
          )
          .all() as Record<string, unknown>[]
      ).map((r) => ({
        id: Number(r.id),
        userId: Number(r.user_id),
        userIgn: String(r.user_ign),
        userUid: String(r.user_uid),
        requestType: (r.request_type === 'withdrawal' ? 'withdrawal' : 'deposit') as
          | 'deposit'
          | 'withdrawal',
        amount: Number(r.amount),
        method: String(r.method),
        accountDetail: String(r.account_detail),
        status: (r.status === 'Approved' || r.status === 'Rejected' ? r.status : 'Pending') as
          | 'Pending'
          | 'Approved'
          | 'Rejected',
        adminNote: String(r.admin_note),
        screenshotUrl: String(r.screenshot_url ?? ''),
        createdAt: String(r.created_at),
        resolvedAt: String(r.resolved_at),
      }))
    : [];

  const staffMembers = isOwner
    ? (
        db
          .prepare(
            "SELECT id, identifier, full_name, ign, uid, is_suspended, staff_permissions_json, created_at FROM users WHERE role = 'staff' ORDER BY id DESC"
          )
          .all() as Record<string, unknown>[]
      ).map((s) => ({
        id: Number(s.id),
        identifier: String(s.identifier),
        fullName: String(s.full_name),
        ign: String(s.ign),
        uid: String(s.uid),
        isSuspended: Boolean(s.is_suspended),
        staffPermissions: parseStaffPermissions(s.staff_permissions_json, 'staff'),
        createdAt: String(s.created_at),
      }))
    : [];

  const auditLogs = isOwner
    ? (
        db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all() as Record<
          string,
          unknown
        >[]
      ).map((a) => ({
        id: Number(a.id),
        actorId: Number(a.actor_id),
        actorName: String(a.actor_name),
        actorRole: String(a.actor_role),
        action: String(a.action),
        details: String(a.details),
        createdAt: String(a.created_at),
      }))
    : [];

  const referralAgg = isOwner
    ? (db
        .prepare(
          `SELECT COUNT(*) as total,
                  SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
                  SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
                  SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) as rejected,
                  COALESCE(SUM(CASE WHEN status = 'completed' THEN reward_amount + referee_bonus_amount ELSE 0 END), 0) as distributed
           FROM referrals`
        )
        .get() as {
        total: number;
        completed: number | null;
        pending: number | null;
        rejected: number | null;
        distributed: number | null;
      })
    : null;

  const adminReferrals = isOwner
    ? (
        db
          .prepare(
            `SELECT r.*, ref.ign as referrer_ign, ref.uid as referrer_uid, u.ign as referred_ign, u.uid as referred_uid
             FROM referrals r
             JOIN users ref ON ref.id = r.referrer_id
             JOIN users u ON u.id = r.referred_user_id
             ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, r.id DESC`
          )
          .all() as Record<string, unknown>[]
      ).map((r) => ({
        id: Number(r.id),
        referrerId: Number(r.referrer_id),
        referrerIgn: String(r.referrer_ign),
        referrerUid: String(r.referrer_uid),
        referredUserId: Number(r.referred_user_id),
        referredIgn: String(r.referred_ign),
        referredUid: String(r.referred_uid),
        referralCode: String(r.referral_code),
        status: (r.status === 'completed'
          ? 'completed'
          : r.status === 'rejected'
          ? 'rejected'
          : 'pending') as 'pending' | 'completed' | 'rejected',
        qualifyingRule: (
          r.qualifying_rule === 'paid_match' || r.qualifying_rule === 'profile_verified'
            ? r.qualifying_rule
            : 'first_match'
        ) as ReferralQualifyingRule,
        rewardAmount: Number(r.reward_amount ?? 0),
        refereeBonusAmount: Number(r.referee_bonus_amount ?? 0),
        createdAt: String(r.created_at),
        completedAt: String(r.completed_at ?? ''),
      }))
    : undefined;

  const leaderboardEntries =
    isOwner || perms.submitResults
      ? (
          db
            .prepare(
              `SELECT l.*, u.avatar_url as user_avatar
               FROM leaderboard_entries l
               LEFT JOIN users u ON u.id = l.user_id
               WHERE l.category IN ('Weekly', 'Solo BR', 'Squad')
               ORDER BY l.category ASC, l.points DESC, l.wins DESC, l.kills DESC, l.id ASC`
            )
            .all() as Record<string, unknown>[]
        ).map((r, idx) => ({
          id: Number(r.id),
          rank: idx + 1,
          userId: r.user_id !== null && r.user_id !== undefined ? Number(r.user_id) : null,
          category: String(r.category),
          playerName: String(r.player_name),
          ign: String(r.ign),
          teamName: String(r.team_name ?? ''),
          avatarUrl: String(r.user_avatar ?? ''),
          wins: Number(r.wins),
          kills: Number(r.kills),
          points: Number(r.points),
          bcEarned: Number(r.bc_earned),
          updatedAt: String(r.updated_at),
        }))
      : undefined;

  const customBadges = isOwner
    ? (
        db
          .prepare(
            `SELECT b.*, u.ign as user_ign, u.uid as user_uid
             FROM user_badges b
             JOIN users u ON u.id = b.user_id
             ORDER BY b.id DESC`
          )
          .all() as Record<string, unknown>[]
      ).map((b) => ({
        id: Number(b.id),
        userId: Number(b.user_id),
        userIgn: String(b.user_ign),
        userUid: String(b.user_uid),
        badgeKey: String(b.badge_key),
        title: String(b.title),
        description: String(b.description),
        tier: (b.tier === 'silver' || b.tier === 'crimson' ? b.tier : 'gold') as
          | 'gold'
          | 'silver'
          | 'crimson',
        grantedAt: String(b.granted_at),
      }))
    : undefined;

  const playersLookup =
    isOwner || perms.submitResults
      ? (
          db
            .prepare(
              "SELECT id, full_name, ign, uid FROM users WHERE is_suspended = 0 AND role = 'user' ORDER BY ign ASC"
            )
            .all() as Record<string, unknown>[]
        ).map((u) => ({
          id: Number(u.id),
          fullName: String(u.full_name),
          ign: String(u.ign),
          uid: String(u.uid),
        }))
      : undefined;

  res.json({
    stats: { totalUsers, activeTournaments, totalRegistrations, openTickets },
    tournaments,
    users,
    tickets,
    banners,
    walletRequests,
    media: getAppMediaConfig(),
    staffMembers,
    auditLogs,
    ...(playersLookup ? { playersLookup } : {}),
    ...(leaderboardEntries ? { leaderboardEntries } : {}),
    ...(isOwner
      ? {
          referralConfig: getReferralConfig(),
          referralStats: {
            totalReferrals: Number(referralAgg?.total ?? 0),
            completedReferrals: Number(referralAgg?.completed ?? 0),
            pendingReferrals: Number(referralAgg?.pending ?? 0),
            rejectedReferrals: Number(referralAgg?.rejected ?? 0),
            totalDistributedBc: Number(referralAgg?.distributed ?? 0),
          },
          adminReferrals,
          customBadges,
        }
      : {}),
  });
});

app.put('/api/admin/referrals', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const { enabled, rewardAmount, refereeBonusAmount, qualifyingRule } = req.body ?? {};
  const nextEnabled = Boolean(enabled);
  const nextReward = Math.round(Number(rewardAmount));
  const nextRefereeBonus = Math.round(Number(refereeBonusAmount ?? 0));
  const allowedRules = new Set(['first_match', 'paid_match', 'profile_verified']);

  if (!Number.isFinite(nextReward) || nextReward < 0 || nextReward > 10000) {
    res.status(400).json({ error: 'Referrer reward must be between 0 and 10,000 BC.' });
    return;
  }
  if (!Number.isFinite(nextRefereeBonus) || nextRefereeBonus < 0 || nextRefereeBonus > 10000) {
    res.status(400).json({ error: 'Invited friend bonus must be between 0 and 10,000 BC.' });
    return;
  }
  if (typeof qualifyingRule !== 'string' || !allowedRules.has(qualifyingRule)) {
    res.status(400).json({ error: 'Invalid qualifying referral rule.' });
    return;
  }

  const upsert = db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  upsert.run('referral_enabled', nextEnabled ? '1' : '0');
  upsert.run('referral_reward_bc', String(nextReward));
  upsert.run('referral_referee_bonus_bc', String(nextRefereeBonus));
  upsert.run('referral_qualifying_rule', qualifyingRule);

  logAudit(
    req.user,
    'Updated Refer & Earn',
    `Owner set Refer & Earn ${nextEnabled ? 'ON' : 'OFF'} · Referrer ${nextReward} BC / Friend ${nextRefereeBonus} BC · Rule: ${qualifyingRule}`
  );

  res.json({ config: getReferralConfig() });
});

app.post(
  '/api/admin/referrals/:id/resolve',
  requireOwner,
  (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const { action, rewardAmount, refereeBonusAmount, note } = req.body ?? {};
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid referral ID.' });
      return;
    }
    if (action !== 'approve' && action !== 'reject') {
      res.status(400).json({ error: 'Action must be approve or reject.' });
      return;
    }

    const config = getReferralConfig();
    const cleanReward =
      rewardAmount !== undefined
        ? Math.max(0, Math.min(50000, Math.round(Number(rewardAmount) || 0)))
        : config.rewardAmount;
    const cleanFriendBonus =
      refereeBonusAmount !== undefined
        ? Math.max(0, Math.min(50000, Math.round(Number(refereeBonusAmount) || 0)))
        : config.refereeBonusAmount;
    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 160) : '';
    const nowIso = new Date().toISOString();

    try {
      db.exec('BEGIN IMMEDIATE');
      const refRow = db
        .prepare(
          `SELECT r.*, ref.ign as referrer_ign, u.ign as friend_ign
           FROM referrals r
           JOIN users ref ON ref.id = r.referrer_id
           JOIN users u ON u.id = r.referred_user_id
           WHERE r.id = ?`
        )
        .get(id) as
        | {
            id: number;
            referrer_id: number;
            referred_user_id: number;
            status: string;
            referrer_ign: string;
            friend_ign: string;
          }
        | undefined;

      if (!refRow) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Referral record not found.' });
        return;
      }
      if (refRow.status !== 'pending') {
        db.exec('ROLLBACK');
        res.status(400).json({ error: `Referral is already ${refRow.status}.` });
        return;
      }

      if (action === 'approve') {
        const upd = db
          .prepare(
            `UPDATE referrals
             SET status = 'completed', reward_amount = ?, referee_bonus_amount = ?, completed_at = ?
             WHERE id = ? AND status = 'pending'`
          )
          .run(cleanReward, cleanFriendBonus, nowIso, id);

        if (Number(upd.changes) === 0) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Referral was already processed.' });
          return;
        }

        if (cleanReward > 0) {
          db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(
            cleanReward,
            refRow.referrer_id
          );
          db.prepare(
            `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
             VALUES (?, 'Referral Reward', ?, ?, 'Completed', ?)`
          ).run(
            refRow.referrer_id,
            cleanReward,
            cleanNote || `Owner approved referral reward — ${refRow.friend_ign}`,
            nowIso
          );
          db.prepare(
            `INSERT INTO notifications (user_id, title, body, is_read, created_at)
             VALUES (?, ?, ?, 0, ?)`
          ).run(
            refRow.referrer_id,
            `Referral Approved: +${cleanReward} BC`,
            cleanNote ||
              `Owner approved your referral for ${refRow.friend_ign}. +${cleanReward} BC credited.`,
            nowIso
          );
        }

        if (cleanFriendBonus > 0) {
          db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(
            cleanFriendBonus,
            refRow.referred_user_id
          );
          db.prepare(
            `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
             VALUES (?, 'Referral Reward', ?, ?, 'Completed', ?)`
          ).run(
            refRow.referred_user_id,
            cleanFriendBonus,
            `Invited friend bonus (${refRow.referrer_ign})`,
            nowIso
          );
          db.prepare(
            `INSERT INTO notifications (user_id, title, body, is_read, created_at)
             VALUES (?, ?, ?, 0, ?)`
          ).run(
            refRow.referred_user_id,
            `Referral Bonus Credited: +${cleanFriendBonus} BC`,
            `Owner approved your referral welcome bonus of +${cleanFriendBonus} BC.`,
            nowIso
          );
        }
      } else {
        db.prepare(
          `UPDATE referrals
           SET status = 'rejected', reward_amount = 0, referee_bonus_amount = 0, completed_at = ?
           WHERE id = ? AND status = 'pending'`
        ).run(nowIso, id);

        db.prepare(
          `INSERT INTO notifications (user_id, title, body, is_read, created_at)
           VALUES (?, ?, ?, 0, ?)`
        ).run(
          refRow.referrer_id,
          `Referral Not Eligible`,
          cleanNote || `Referral for ${refRow.friend_ign} was declined by Owner.`,
          nowIso
        );
      }

      db.exec('COMMIT');

      logAudit(
        req.user,
        action === 'approve' ? 'Approved Referral' : 'Rejected Referral',
        action === 'approve'
          ? `Owner approved referral #${id} (${refRow.referrer_ign} -> ${refRow.friend_ign}): +${cleanReward} BC / +${cleanFriendBonus} BC`
          : `Owner rejected referral #${id} (${refRow.referrer_ign} -> ${refRow.friend_ign})`
      );

      res.json({ ok: true });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to resolve referral.' });
    }
  }
);

app.post('/api/admin/referrals/grant', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const { userId, amount, reason } = req.body ?? {};
  const targetId = Number(userId);
  const cleanAmount = Math.round(Number(amount));
  const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 180) : '';

  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'Select a valid player account.' });
    return;
  }
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1 || cleanAmount > 50000) {
    res.status(400).json({ error: 'Grant amount must be between 1 and 50,000 BC.' });
    return;
  }
  if (cleanReason.length < 3) {
    res.status(400).json({ error: 'Enter a clear reason note (e.g. Special Referral Bonus).' });
    return;
  }

  const nowIso = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE');
    const targetUser = db
      .prepare('SELECT id, ign, uid, wallet_balance FROM users WHERE id = ?')
      .get(targetId) as { id: number; ign: string; uid: string; wallet_balance: number } | undefined;

    if (!targetUser) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Player account not found.' });
      return;
    }

    const nextBalance = targetUser.wallet_balance + cleanAmount;
    db.prepare('UPDATE users SET wallet_balance = ? WHERE id = ?').run(nextBalance, targetId);
    db.prepare(
      `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
       VALUES (?, 'Special Bonus', ?, ?, 'Completed', ?)`
    ).run(targetId, cleanAmount, cleanReason, nowIso);
    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(
      targetId,
      `Brutal Coins Granted: +${cleanAmount} BC`,
      `${cleanReason} — Sent directly by Owner.`,
      nowIso
    );
    db.exec('COMMIT');

    logAudit(
      req.user,
      'Manual Referral/Bonus Grant',
      `Owner sent +${cleanAmount} BC to ${targetUser.ign} (UID ${targetUser.uid}): ${cleanReason}`
    );

    res.json({ ok: true, newBalance: nextBalance });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to grant Brutal Coins.' });
  }
});

app.post(
  '/api/admin/leaderboard',
  requireStaffPermission('submitResults'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id, userId, category, playerName, ign, teamName, wins, kills, points, bcEarned } =
      req.body ?? {};
    const allowedCats = new Set(['Weekly', 'Solo BR', 'Squad']);
    if (typeof category !== 'string' || !allowedCats.has(category)) {
      res.status(400).json({ error: 'Select a valid leaderboard category.' });
      return;
    }
    if (typeof ign !== 'string' || ign.trim().length < 2) {
      res.status(400).json({ error: 'Free Fire IGN is required (min 2 characters).' });
      return;
    }
    const cleanPlayer =
      typeof playerName === 'string' && playerName.trim().length >= 2
        ? playerName.trim().slice(0, 60)
        : ign.trim();
    const cleanIgn = ign.trim().slice(0, 40);
    const cleanTeam = typeof teamName === 'string' ? teamName.trim().slice(0, 50) : '';
    const cleanWins = Math.max(0, Math.round(Number(wins) || 0));
    const cleanKills = Math.max(0, Math.round(Number(kills) || 0));
    const cleanPoints = Math.max(0, Math.round(Number(points) || 0));
    const cleanBc = Math.max(0, Math.round(Number(bcEarned) || 0));
    const linkedUserId = userId ? Number(userId) : null;
    const nowIso = new Date().toISOString();

    let entryId: number;
    if (id && Number.isInteger(Number(id))) {
      entryId = Number(id);
      const upd = db
        .prepare(
          `UPDATE leaderboard_entries
           SET user_id = ?, category = ?, player_name = ?, ign = ?, team_name = ?, wins = ?, kills = ?, points = ?, bc_earned = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          linkedUserId,
          category,
          cleanPlayer,
          cleanIgn,
          cleanTeam,
          cleanWins,
          cleanKills,
          cleanPoints,
          cleanBc,
          nowIso,
          entryId
        );
      if (Number(upd.changes) === 0) {
        res.status(404).json({ error: 'Leaderboard entry not found.' });
        return;
      }
    } else {
      const ins = db
        .prepare(
          `INSERT INTO leaderboard_entries (user_id, category, player_name, ign, team_name, wins, kills, points, bc_earned, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          linkedUserId,
          category,
          cleanPlayer,
          cleanIgn,
          cleanTeam,
          cleanWins,
          cleanKills,
          cleanPoints,
          cleanBc,
          nowIso
        );
      entryId = Number(ins.lastInsertRowid);
    }

    logAudit(
      req.user,
      'Updated Leaderboard',
      `${req.user!.role === 'staff' ? 'Staff' : 'Owner'} ${req.user!.fullName} published ${cleanIgn} (${category}: ${cleanPoints} pts, ${cleanWins} wins, ${cleanKills} kills)`
    );

    const row = db
      .prepare(
        `SELECT l.*, u.avatar_url as user_avatar
         FROM leaderboard_entries l
         LEFT JOIN users u ON u.id = l.user_id
         WHERE l.id = ?`
      )
      .get(entryId) as Record<string, unknown>;

    res.json({
      entry: {
        id: Number(row.id),
        rank: 1,
        userId: row.user_id !== null && row.user_id !== undefined ? Number(row.user_id) : null,
        category: String(row.category),
        playerName: String(row.player_name),
        ign: String(row.ign),
        teamName: String(row.team_name ?? ''),
        avatarUrl: String(row.user_avatar ?? ''),
        wins: Number(row.wins),
        kills: Number(row.kills),
        points: Number(row.points),
        bcEarned: Number(row.bc_earned),
        updatedAt: String(row.updated_at),
      },
    });
  }
);

app.delete(
  '/api/admin/leaderboard/:id',
  requireStaffPermission('submitResults'),
  (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const del = db.prepare('DELETE FROM leaderboard_entries WHERE id = ?').run(id);
    if (del.changes === 0) {
      res.status(404).json({ error: 'Leaderboard entry not found.' });
      return;
    }
    logAudit(req.user, 'Removed Leaderboard Entry', `Removed ranking entry #${id}`);
    res.json({ ok: true });
  }
);

app.post(
  '/api/admin/leaderboard/reset',
  requireOwner,
  (req: AuthenticatedRequest, res: Response) => {
    const { category } = req.body ?? {};
    if (category === 'All') {
      db.prepare('DELETE FROM leaderboard_entries').run();
      logAudit(req.user, 'Reset Leaderboard', 'Owner cleared all leaderboard categories for new season');
      res.json({ ok: true });
      return;
    }
    const allowedCats = new Set(['Weekly', 'Solo BR', 'Squad']);
    if (typeof category !== 'string' || !allowedCats.has(category)) {
      res.status(400).json({ error: 'Invalid category to reset.' });
      return;
    }
    db.prepare('DELETE FROM leaderboard_entries WHERE category = ?').run(category);
    logAudit(req.user, 'Reset Leaderboard', `Owner reset ${category} leaderboard rankings`);
    res.json({ ok: true });
  }
);

app.patch(
  '/api/admin/players/:id/stats',
  requireOwner,
  (req: AuthenticatedRequest, res: Response) => {
    const userId = Number(req.params.id);
    const { matchesPlayed, winsCount, killsCount } = req.body ?? {};
    const m = Math.max(0, Math.round(Number(matchesPlayed) || 0));
    const w = Math.max(0, Math.round(Number(winsCount) || 0));
    const k = Math.max(0, Math.round(Number(killsCount) || 0));

    const existing = db.prepare('SELECT id, ign FROM users WHERE id = ?').get(userId) as
      | { id: number; ign: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Player not found.' });
      return;
    }

    db.prepare(
      'UPDATE users SET matches_played = ?, wins_count = ?, kills_count = ? WHERE id = ?'
    ).run(m, w, k, userId);

    logAudit(
      req.user,
      'Updated Player Stats',
      `Owner updated ${existing.ign}: ${m} matches, ${w} wins, ${k} kills`
    );
    res.json({ ok: true });
  }
);

app.post('/api/admin/badges/grant', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const { userId, badgeKey, title, description, tier } = req.body ?? {};
  const targetId = Number(userId);
  const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 48) : '';
  const cleanDesc =
    typeof description === 'string' && description.trim().length >= 3
      ? description.trim().slice(0, 160)
      : 'Special achievement awarded by Brutal Era Owner.';
  const cleanKey =
    typeof badgeKey === 'string' && badgeKey.trim().length > 0
      ? badgeKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40)
      : cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40) || 'special_honor';
  const cleanTier = tier === 'silver' || tier === 'crimson' ? tier : 'gold';

  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'Select a valid player.' });
    return;
  }
  if (cleanTitle.length < 2) {
    res.status(400).json({ error: 'Badge title must be at least 2 characters.' });
    return;
  }

  const targetUser = db.prepare('SELECT id, ign FROM users WHERE id = ?').get(targetId) as
    | { id: number; ign: string }
    | undefined;
  if (!targetUser) {
    res.status(404).json({ error: 'Player not found.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const ins = db
    .prepare(
      `INSERT INTO user_badges (user_id, badge_key, title, description, tier, granted_by, granted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(targetId, cleanKey, cleanTitle, cleanDesc, cleanTier, req.user!.id, nowIso);

  db.prepare(
    `INSERT INTO notifications (user_id, title, body, is_read, created_at)
     VALUES (?, ?, ?, 0, ?)`
  ).run(
    targetId,
    `New Badge Awarded: ${cleanTitle}`,
    `Owner granted you the "${cleanTitle}" achievement badge. Flex it on your Player Profile!`,
    nowIso
  );

  logAudit(
    req.user,
    'Awarded Achievement Badge',
    `Owner awarded "${cleanTitle}" (${cleanTier}) to ${targetUser.ign}`
  );

  res.status(201).json({ ok: true, id: Number(ins.lastInsertRowid) });
});

app.delete(
  '/api/admin/badges/:id',
  requireOwner,
  (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const del = db.prepare('DELETE FROM user_badges WHERE id = ?').run(id);
    if (del.changes === 0) {
      res.status(404).json({ error: 'Badge not found.' });
      return;
    }
    logAudit(req.user, 'Revoked Badge', `Owner revoked custom badge #${id}`);
    res.json({ ok: true });
  }
);

app.put('/api/admin/media', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const { brandEmblemUrl, clientBannerUrl, modeImages, branding } = req.body ?? {};
  const upsert = db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );

  if (brandEmblemUrl !== undefined) {
    const cleanEmblem = sanitizeImageSrc(brandEmblemUrl);
    if (cleanEmblem === null) {
      res.status(400).json({ error: 'Invalid brand emblem image.' });
      return;
    }
    upsert.run('brand_emblem_url', cleanEmblem);
  }

  if (clientBannerUrl !== undefined) {
    const cleanBanner = sanitizeImageSrc(clientBannerUrl);
    if (cleanBanner === null) {
      res.status(400).json({ error: 'Invalid client header banner image.' });
      return;
    }
    upsert.run('brand_banner_url', cleanBanner);
  }

  if (modeImages && typeof modeImages === 'object') {
    const keyMap: Record<string, string> = {
      'Battle Royale': 'mode_image_br',
      'Clash Squad': 'mode_image_cs',
      'Lone Wolf': 'mode_image_lw',
      'Free Entry': 'mode_image_free',
      All: 'mode_image_all',
    };
    const customModes = getCustomModes();
    for (const cm of customModes) {
      keyMap[cm.name] = `mode_image_custom_${cm.id}`;
    }

    let customModesChanged = false;
    for (const [modeName, dbKey] of Object.entries(keyMap)) {
      const val = (modeImages as Record<string, unknown>)[modeName];
      if (val !== undefined) {
        const cleanImg = sanitizeImageSrc(val);
        if (cleanImg === null) {
          res.status(400).json({ error: `Invalid image for mode: ${modeName}.` });
          return;
        }
        upsert.run(dbKey, cleanImg);
        const matchingCustom = customModes.find((cm) => cm.name === modeName);
        if (matchingCustom) {
          matchingCustom.imageUrl = cleanImg;
          customModesChanged = true;
        }
      }
    }
    if (customModesChanged) {
      saveCustomModes(customModes);
    }
  }

  if (branding && typeof branding === 'object') {
    const raw = branding as Record<string, unknown>;
    if (raw.appName !== undefined) {
      const appName = typeof raw.appName === 'string' ? raw.appName.trim().slice(0, 40) : '';
      if (appName.length < 2) {
        res.status(400).json({ error: 'App Name must be 2 to 40 characters.' });
        return;
      }
      upsert.run('brand_app_name', appName);
    }
    if (raw.appShortTag !== undefined) {
      const shortTag =
        typeof raw.appShortTag === 'string'
          ? raw.appShortTag.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)
          : '';
      if (shortTag.length < 1) {
        res.status(400).json({ error: 'Short Tag must be 1 to 4 letters/digits.' });
        return;
      }
      upsert.run('brand_short_tag', shortTag);
    }
    if (raw.tagline !== undefined) {
      const tagline = typeof raw.tagline === 'string' ? raw.tagline.trim().slice(0, 80) : '';
      upsert.run('brand_tagline', tagline || 'Dominate the Arena');
    }
    if (raw.currencyName !== undefined) {
      const currencyName =
        typeof raw.currencyName === 'string' ? raw.currencyName.trim().slice(0, 40) : '';
      if (currencyName.length < 2) {
        res.status(400).json({ error: 'Currency Name must be 2 to 40 characters.' });
        return;
      }
      upsert.run('brand_currency_name', currencyName);
    }
    if (raw.currencySymbol !== undefined) {
      const currencySymbol =
        typeof raw.currencySymbol === 'string'
          ? raw.currencySymbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
          : '';
      if (currencySymbol.length < 1) {
        res.status(400).json({ error: 'Currency Symbol must be 1 to 6 letters/digits.' });
        return;
      }
      upsert.run('brand_currency_symbol', currencySymbol);
    }
    if (raw.accentColor !== undefined) {
      const accent = typeof raw.accentColor === 'string' ? raw.accentColor.trim() : '';
      if (!/^#[0-9a-fA-F]{6}$/.test(accent)) {
        res.status(400).json({ error: 'Accent color must be a valid 6-digit hex color (e.g. #7C3AED).' });
        return;
      }
      upsert.run('brand_accent_color', accent.toUpperCase());
    }
  }

  if (req.body && req.body.signupBonusBc !== undefined) {
    const nextSignupBonus = Math.round(Number(req.body.signupBonusBc));
    if (!Number.isFinite(nextSignupBonus) || nextSignupBonus < 0 || nextSignupBonus > 100_000) {
      res.status(400).json({ error: 'Sign-up bonus must be between 0 and 100,000 BC.' });
      return;
    }
    upsert.run('signup_bonus_bc', String(nextSignupBonus));
  }

  logAudit(
    req.user,
    'Updated White-Label Branding & Media',
    `${req.user!.fullName} updated branding, logo, or mode images`
  );
  res.json(getAppMediaConfig());
});

app.put('/api/owner/signup-bonus', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const { signupBonusBc } = req.body ?? {};
  const parsed = Number(signupBonusBc);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100_000) {
    res.status(400).json({ error: 'Sign-up bonus must be between 0 and 100,000 BC.' });
    return;
  }
  const cleanAmount = Math.trunc(parsed);
  db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run('signup_bonus_bc', String(cleanAmount));

  logAudit(
    req.user,
    'Updated Sign-up Bonus',
    `Super Admin set new player Sign-up Bonus to ${cleanAmount} BC`
  );
  res.json({ signupBonusBc: cleanAmount, media: getAppMediaConfig() });
});

app.post(
  '/api/admin/client-reset',
  requireOwner,
  (req: AuthenticatedRequest, res: Response) => {
    const {
      clearMatchesAndResults = true,
      clearSampleWalletsAndTransactions = true,
      clearLeaderboard = true,
      removeDemoPlayers = true,
      confirm,
    } = req.body ?? {};

    if (typeof confirm !== 'string' || confirm.trim().toUpperCase() !== 'RESET') {
      res.status(400).json({ error: 'Type RESET to confirm client clean reset.' });
      return;
    }

    const doMatches = Boolean(clearMatchesAndResults);
    const doWallets = Boolean(clearSampleWalletsAndTransactions);
    const doLeaderboard = Boolean(clearLeaderboard);
    const doDemoPlayers = Boolean(removeDemoPlayers);

    if (!doMatches && !doWallets && !doLeaderboard && !doDemoPlayers) {
      res.status(400).json({ error: 'Select at least one clean reset option.' });
      return;
    }

    let summary = {
      ok: true,
      deletedTournaments: 0,
      deletedRegistrations: 0,
      deletedPointsRows: 0,
      deletedTransactions: 0,
      deletedWalletRequests: 0,
      deletedLeaderboardEntries: 0,
      deletedDemoPlayers: 0,
      resetWalletsCount: 0,
      clientCleanMode: true,
    };

    db.exec('BEGIN IMMEDIATE');
    try {
      let deletedTournaments = 0;
      let deletedRegistrations = 0;
      let deletedPointsRows = 0;
      let deletedTransactions = 0;
      let deletedWalletRequests = 0;
      let deletedLeaderboardEntries = 0;
      let deletedDemoPlayers = 0;
      let resetWalletsCount = 0;

      if (doMatches) {
        deletedPointsRows = (
          db.prepare('SELECT COUNT(*) as c FROM match_points_table').get() as { c: number }
        ).c;
        deletedRegistrations = (
          db.prepare('SELECT COUNT(*) as c FROM registrations').get() as { c: number }
        ).c;
        deletedTournaments = (
          db.prepare('SELECT COUNT(*) as c FROM tournaments').get() as { c: number }
        ).c;

        db.prepare('DELETE FROM match_points_table').run();
        db.prepare('DELETE FROM registration_slots').run();
        db.prepare('DELETE FROM registrations').run();
        db.prepare('DELETE FROM tournaments').run();
        db.prepare('DELETE FROM tickets').run();
        db.prepare(
          "DELETE FROM sqlite_sequence WHERE name IN ('tournaments', 'registrations', 'registration_slots', 'match_points_table', 'tickets')"
        ).run();
      }

      if (doWallets) {
        deletedTransactions = (
          db.prepare('SELECT COUNT(*) as c FROM transactions').get() as { c: number }
        ).c;
        deletedWalletRequests = (
          db.prepare('SELECT COUNT(*) as c FROM wallet_requests').get() as { c: number }
        ).c;

        db.prepare('DELETE FROM transactions').run();
        db.prepare('DELETE FROM wallet_requests').run();
        db.prepare('DELETE FROM notifications').run();
        db.prepare('DELETE FROM referrals').run();
        resetWalletsCount = Number(
          db
            .prepare(
              'UPDATE users SET wallet_balance = 0, matches_played = 0, wins_count = 0, kills_count = 0'
            )
            .run().changes
        );
      }

      if (doLeaderboard) {
        deletedLeaderboardEntries = (
          db.prepare('SELECT COUNT(*) as c FROM leaderboard_entries').get() as { c: number }
        ).c;
        db.prepare('DELETE FROM leaderboard_entries').run();
      }

      if (doDemoPlayers) {
        const demoIdentifiers = [
          'viper@brutalera.gg',
          'kaze@brutalera.gg',
          'nyx@brutalera.gg',
          'drake@brutalera.gg',
        ];
        const placeholders = demoIdentifiers.map(() => '?').join(', ');
        const demoRows = db
          .prepare(
            `SELECT id FROM users WHERE role = 'user' AND id != ? AND identifier IN (${placeholders})`
          )
          .all(req.user!.id, ...demoIdentifiers) as { id: number }[];
        const demoIds = demoRows.map((r) => r.id);

        if (demoIds.length > 0) {
          const idPlaceholders = demoIds.map(() => '?').join(', ');
          db.prepare(`DELETE FROM sessions WHERE user_id IN (${idPlaceholders})`).run(...demoIds);
          db.prepare(`DELETE FROM user_badges WHERE user_id IN (${idPlaceholders})`).run(...demoIds);
          db.prepare(
            `UPDATE leaderboard_entries SET user_id = NULL WHERE user_id IN (${idPlaceholders})`
          ).run(...demoIds);
          db.prepare(
            `UPDATE match_points_table SET user_id = NULL WHERE user_id IN (${idPlaceholders})`
          ).run(...demoIds);
          deletedDemoPlayers = Number(
            db
              .prepare(`DELETE FROM users WHERE id IN (${idPlaceholders})`)
              .run(...demoIds).changes
          );
        }
      }

      db.prepare(
        "INSERT INTO app_settings (key, value) VALUES ('client_clean_mode', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"
      ).run();

      db.exec('COMMIT');

      summary = {
        ok: true,
        deletedTournaments,
        deletedRegistrations,
        deletedPointsRows,
        deletedTransactions,
        deletedWalletRequests,
        deletedLeaderboardEntries,
        deletedDemoPlayers,
        resetWalletsCount,
        clientCleanMode: true,
      };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    logAudit(
      req.user,
      'Client Copy Clean Reset',
      `Owner prepared clean client copy (matches cleared: ${summary.deletedTournaments}, results cleared: ${summary.deletedPointsRows}, transactions cleared: ${summary.deletedTransactions}, leaderboard cleared: ${summary.deletedLeaderboardEntries}, demo players removed: ${summary.deletedDemoPlayers})`
    );

    res.json(summary);
  }
);

app.post('/api/owner/modes', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const { name, subtitle, allowedTypes, scoringStyle, defaultSlots, allowAllMaps, imageUrl } =
    req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 40) : '';
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Mode name must be at least 2 characters.' });
    return;
  }
  const lowerName = cleanName.toLowerCase();
  if (BUILTIN_MODE_NAMES_LOWER.has(lowerName)) {
    res.status(400).json({ error: `"${cleanName}" is a built-in mode name. Choose a different name.` });
    return;
  }

  const existing = getCustomModes();
  if (existing.some((m) => m.name.toLowerCase() === lowerName)) {
    res.status(400).json({ error: `Mode "${cleanName}" already exists in Select Mode.` });
    return;
  }

  const cleanImage = sanitizeImageSrc(imageUrl);
  if (cleanImage === null) {
    res.status(400).json({ error: 'Invalid mode photo URL or file format.' });
    return;
  }

  const validTypes = new Set<'Solo' | 'Duo' | 'Squad'>(['Solo', 'Duo', 'Squad']);
  const parsedTypes = Array.isArray(allowedTypes)
    ? Array.from(
        new Set(
          allowedTypes.filter(
            (t): t is 'Solo' | 'Duo' | 'Squad' =>
              typeof t === 'string' && validTypes.has(t as 'Solo' | 'Duo' | 'Squad')
          )
        )
      )
    : [];
  const finalTypes: ('Solo' | 'Duo' | 'Squad')[] =
    parsedTypes.length > 0 ? parsedTypes : ['Solo', 'Duo', 'Squad'];

  const cleanScoring: 'win' | 'br' = scoringStyle === 'br' ? 'br' : 'win';
  const cleanSlots = Math.max(
    2,
    Math.min(200, Math.round(Number(defaultSlots) || (cleanScoring === 'br' ? 48 : 8)))
  );
  const cleanSubtitle =
    typeof subtitle === 'string' && subtitle.trim()
      ? subtitle.trim().slice(0, 60)
      : finalTypes.join(' / ');

  const baseSlug =
    lowerName.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'custom-mode';
  let id = baseSlug;
  let suffix = 2;
  while (existing.some((m) => m.id === id)) {
    id = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  const created: CustomGameModeRecord = {
    id,
    name: cleanName,
    subtitle: cleanSubtitle,
    allowedTypes: finalTypes,
    scoringStyle: cleanScoring,
    defaultSlots: cleanSlots,
    allowAllMaps: Boolean(allowAllMaps),
    imageUrl: cleanImage,
    createdAt: new Date().toISOString(),
  };

  const nextList = [...existing, created];
  saveCustomModes(nextList);
  if (cleanImage) {
    db.prepare(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).run(`mode_image_custom_${created.id}`, cleanImage);
  }

  logAudit(req.user, 'Added Custom Mode', `Owner added Select Mode card "${cleanName}"`);
  res.status(201).json({ mode: created, media: getAppMediaConfig() });
});

app.patch('/api/owner/modes/:id', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id ?? '').trim();
  const existing = getCustomModes();
  const idx = existing.findIndex((m) => m.id === targetId);
  if (idx === -1) {
    res.status(404).json({ error: 'Custom mode not found.' });
    return;
  }

  const current = existing[idx];
  const { name, subtitle, allowedTypes, scoringStyle, defaultSlots, allowAllMaps, imageUrl } =
    req.body ?? {};

  const nextName =
    typeof name === 'string' ? name.trim().slice(0, 40) : current.name;
  if (nextName.length < 2) {
    res.status(400).json({ error: 'Mode name must be at least 2 characters.' });
    return;
  }
  const lowerNext = nextName.toLowerCase();
  if (BUILTIN_MODE_NAMES_LOWER.has(lowerNext)) {
    res.status(400).json({ error: `"${nextName}" is a built-in mode name.` });
    return;
  }
  if (existing.some((m) => m.id !== current.id && m.name.toLowerCase() === lowerNext)) {
    res.status(400).json({ error: `Another mode named "${nextName}" already exists.` });
    return;
  }

  let nextImage = current.imageUrl;
  if (imageUrl !== undefined) {
    const cleanImage = sanitizeImageSrc(imageUrl);
    if (cleanImage === null) {
      res.status(400).json({ error: 'Invalid mode photo URL or file format.' });
      return;
    }
    nextImage = cleanImage;
  }

  const validTypes = new Set<'Solo' | 'Duo' | 'Squad'>(['Solo', 'Duo', 'Squad']);
  let nextTypes = current.allowedTypes;
  if (Array.isArray(allowedTypes)) {
    const parsedTypes = Array.from(
      new Set(
        allowedTypes.filter(
          (t): t is 'Solo' | 'Duo' | 'Squad' =>
            typeof t === 'string' && validTypes.has(t as 'Solo' | 'Duo' | 'Squad')
        )
      )
    );
    if (parsedTypes.length > 0) nextTypes = parsedTypes;
  }

  const nextScoring: 'win' | 'br' =
    scoringStyle === 'br' || scoringStyle === 'win' ? scoringStyle : current.scoringStyle;
  const nextSlots =
    defaultSlots !== undefined
      ? Math.max(2, Math.min(200, Math.round(Number(defaultSlots) || current.defaultSlots)))
      : current.defaultSlots;
  const nextSubtitle =
    typeof subtitle === 'string'
      ? subtitle.trim().slice(0, 60) || nextTypes.join(' / ')
      : current.subtitle;
  const nextAllowAllMaps =
    typeof allowAllMaps === 'boolean' ? allowAllMaps : current.allowAllMaps;

  const updated: CustomGameModeRecord = {
    ...current,
    name: nextName,
    subtitle: nextSubtitle,
    allowedTypes: nextTypes,
    scoringStyle: nextScoring,
    defaultSlots: nextSlots,
    allowAllMaps: nextAllowAllMaps,
    imageUrl: nextImage,
  };

  const nextList = existing.map((m, i) => (i === idx ? updated : m));
  saveCustomModes(nextList);

  if (imageUrl !== undefined) {
    db.prepare(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).run(`mode_image_custom_${updated.id}`, nextImage);
  }

  if (nextName !== current.name) {
    db.prepare('UPDATE tournaments SET format = ? WHERE format = ?').run(nextName, current.name);
    db.prepare('UPDATE promo_banners SET target = ? WHERE target = ?').run(nextName, current.name);
  }

  logAudit(req.user, 'Updated Custom Mode', `Owner updated Select Mode "${updated.name}"`);
  res.json({ mode: updated, media: getAppMediaConfig() });
});

app.delete('/api/owner/modes/:id', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const targetId = String(req.params.id ?? '').trim();
  const existing = getCustomModes();
  const target = existing.find((m) => m.id === targetId);
  if (!target) {
    res.status(404).json({ error: 'Custom mode not found.' });
    return;
  }

  const nextList = existing.filter((m) => m.id !== targetId);
  saveCustomModes(nextList);
  db.prepare('DELETE FROM app_settings WHERE key = ?').run(`mode_image_custom_${target.id}`);

  logAudit(req.user, 'Deleted Custom Mode', `Owner deleted Select Mode "${target.name}"`);
  res.json({ ok: true, media: getAppMediaConfig() });
});

app.post('/api/admin/banners', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const {
    title,
    subtitle,
    tag,
    target,
    linkUrl,
    buttonLabel,
    isActive,
    accent,
    sortOrder,
    imageUrl,
  } = req.body ?? {};
  if (typeof title !== 'string' || title.trim().length < 2) {
    res.status(400).json({ error: 'Banner title must be at least 2 characters.' });
    return;
  }
  if (typeof subtitle !== 'string' || subtitle.trim().length < 2) {
    res.status(400).json({ error: 'Banner subtitle must be at least 2 characters.' });
    return;
  }
  const cleanTag = typeof tag === 'string' && tag.trim() ? tag.trim().slice(0, 40) : 'Featured Promo';
  let cleanTarget = typeof target === 'string' && target.trim() ? target.trim() : 'All';
  if (/^https?:/i.test(cleanTarget) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleanTarget) || /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(cleanTarget)) {
    const normalizedTarget = normalizePromoExternalUrl(cleanTarget, true);
    if (!normalizedTarget) {
      res.status(400).json({ error: 'Invalid target URL. Please enter a valid http/https website link.' });
      return;
    }
    cleanTarget = normalizedTarget;
  }
  const cleanLinkUrl = normalizePromoExternalUrl(linkUrl, true);
  if (cleanLinkUrl === null) {
    res.status(400).json({ error: 'Invalid banner link URL. Please enter a valid http/https website link.' });
    return;
  }
  const cleanButtonLabel =
    typeof buttonLabel === 'string' ? buttonLabel.trim().slice(0, 32) : '';
  const cleanIsActive = isActive === false ? 0 : 1;
  const cleanImage = sanitizeImageSrc(imageUrl);
  if (cleanImage === null) {
    res.status(400).json({ error: 'Invalid banner image URL or file format.' });
    return;
  }
  const cleanAccent = accent === 'amber' || accent === 'slate' ? accent : 'crimson';
  const maxOrderRow = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) as maxOrder FROM promo_banners')
    .get() as { maxOrder: number };
  const cleanOrder =
    sortOrder !== undefined && Number.isFinite(Number(sortOrder))
      ? Math.max(0, Math.round(Number(sortOrder)))
      : Math.max(1, Number(maxOrderRow?.maxOrder ?? 0) + 1);

  const insert = db
    .prepare(
      `INSERT INTO promo_banners (title, subtitle, tag, target, link_url, button_label, is_active, accent, image_url, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      title.trim(),
      subtitle.trim(),
      cleanTag,
      cleanTarget,
      cleanLinkUrl,
      cleanButtonLabel,
      cleanIsActive,
      cleanAccent,
      cleanImage,
      cleanOrder,
      new Date().toISOString()
    );

  const row = db
    .prepare('SELECT * FROM promo_banners WHERE id = ?')
    .get(Number(insert.lastInsertRowid)) as Record<string, unknown>;

  logAudit(req.user, 'Created Promo Banner', `Added banner "${title.trim()}"`);

  res.status(201).json({
    banner: {
      id: Number(row.id),
      title: String(row.title),
      subtitle: String(row.subtitle),
      tag: String(row.tag),
      target: String(row.target),
      linkUrl: String(row.link_url ?? ''),
      buttonLabel: String(row.button_label ?? ''),
      isActive: Number(row.is_active ?? 1) === 1,
      accent: String(row.accent) as 'crimson' | 'amber' | 'slate',
      imageUrl: String(row.image_url ?? ''),
      sortOrder: Number(row.sort_order),
    },
  });
});

app.post('/api/admin/banners/reorder', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const orderedIdsRaw = req.body?.orderedIds;
  if (!Array.isArray(orderedIdsRaw) || orderedIdsRaw.length === 0) {
    res.status(400).json({ error: 'Provide orderedIds array to reorder banners.' });
    return;
  }
  const orderedIds = orderedIdsRaw
    .map((n) => Math.trunc(Number(n)))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (orderedIds.length === 0) {
    res.status(400).json({ error: 'No valid banner IDs provided.' });
    return;
  }

  const updateOrderStmt = db.prepare('UPDATE promo_banners SET sort_order = ? WHERE id = ?');
  db.exec('BEGIN IMMEDIATE');
  try {
    orderedIds.forEach((id, idx) => {
      updateOrderStmt.run(idx + 1, id);
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logAudit(req.user, 'Reordered Promo Banners', `Updated display order for ${orderedIds.length} banners`);

  const rows = db
    .prepare('SELECT * FROM promo_banners ORDER BY sort_order ASC, id ASC')
    .all() as Record<string, unknown>[];

  res.json({
    banners: rows.map((b) => ({
      id: Number(b.id),
      title: String(b.title),
      subtitle: String(b.subtitle),
      tag: String(b.tag),
      target: String(b.target),
      linkUrl: String(b.link_url ?? ''),
      buttonLabel: String(b.button_label ?? ''),
      isActive: Number(b.is_active ?? 1) === 1,
      accent: (b.accent === 'amber' || b.accent === 'slate' ? b.accent : 'crimson') as
        | 'crimson'
        | 'amber'
        | 'slate',
      imageUrl: String(b.image_url ?? ''),
      sortOrder: Number(b.sort_order),
    })),
  });
});

app.patch('/api/admin/banners/:id', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM promo_banners WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Banner not found.' });
    return;
  }

  const {
    title,
    subtitle,
    tag,
    target,
    linkUrl,
    buttonLabel,
    isActive,
    accent,
    sortOrder,
    imageUrl,
  } = req.body ?? {};
  const nextTitle = typeof title === 'string' && title.trim() ? title.trim() : String(existing.title);
  const nextSubtitle =
    typeof subtitle === 'string' && subtitle.trim() ? subtitle.trim() : String(existing.subtitle);
  const nextTag = typeof tag === 'string' && tag.trim() ? tag.trim().slice(0, 40) : String(existing.tag);
  let nextTarget =
    typeof target === 'string' && target.trim() ? target.trim() : String(existing.target);
  if (/^https?:/i.test(nextTarget) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(nextTarget) || /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(nextTarget)) {
    const normalizedTarget = normalizePromoExternalUrl(nextTarget, true);
    if (!normalizedTarget) {
      res.status(400).json({ error: 'Invalid target URL. Please enter a valid http/https website link.' });
      return;
    }
    nextTarget = normalizedTarget;
  }
  let nextLinkUrl = String(existing.link_url ?? '');
  if (linkUrl !== undefined) {
    const normalizedLink = normalizePromoExternalUrl(linkUrl, true);
    if (normalizedLink === null) {
      res.status(400).json({ error: 'Invalid banner link URL. Please enter a valid http/https website link.' });
      return;
    }
    nextLinkUrl = normalizedLink;
  }
  const nextButtonLabel =
    buttonLabel !== undefined
      ? typeof buttonLabel === 'string'
        ? buttonLabel.trim().slice(0, 32)
        : ''
      : String(existing.button_label ?? '');
  const nextIsActive =
    typeof isActive === 'boolean'
      ? isActive
        ? 1
        : 0
      : Number(existing.is_active ?? 1);
  let nextImage = String(existing.image_url ?? '');
  if (imageUrl !== undefined) {
    const cleanImg = sanitizeImageSrc(imageUrl);
    if (cleanImg === null) {
      res.status(400).json({ error: 'Invalid banner image URL or file format.' });
      return;
    }
    nextImage = cleanImg;
  }
  const nextAccent =
    accent === 'amber' || accent === 'slate' || accent === 'crimson'
      ? accent
      : String(existing.accent);
  const nextOrder =
    sortOrder !== undefined ? Math.max(0, Math.round(Number(sortOrder) || 0)) : Number(existing.sort_order);

  db.prepare(
    `UPDATE promo_banners
     SET title = ?, subtitle = ?, tag = ?, target = ?, link_url = ?, button_label = ?, is_active = ?, accent = ?, image_url = ?, sort_order = ?
     WHERE id = ?`
  ).run(
    nextTitle,
    nextSubtitle,
    nextTag,
    nextTarget,
    nextLinkUrl,
    nextButtonLabel,
    nextIsActive,
    nextAccent,
    nextImage,
    nextOrder,
    id
  );

  logAudit(req.user, 'Updated Promo Banner', `Edited banner #${id} "${nextTitle}"`);

  const row = db.prepare('SELECT * FROM promo_banners WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({
    banner: {
      id: Number(row.id),
      title: String(row.title),
      subtitle: String(row.subtitle),
      tag: String(row.tag),
      target: String(row.target),
      linkUrl: String(row.link_url ?? ''),
      buttonLabel: String(row.button_label ?? ''),
      isActive: Number(row.is_active ?? 1) === 1,
      accent: String(row.accent) as 'crimson' | 'amber' | 'slate',
      imageUrl: String(row.image_url ?? ''),
      sortOrder: Number(row.sort_order),
    },
  });
});

app.delete('/api/admin/banners/:id', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const del = db.prepare('DELETE FROM promo_banners WHERE id = ?').run(id);
  if (del.changes === 0) {
    res.status(404).json({ error: 'Banner not found.' });
    return;
  }
  logAudit(req.user, 'Removed Promo Banner', `Deleted banner #${id}`);
  res.json({ ok: true });
});

const BR_MODES_SET = new Set(['Solo', 'Duo', 'Squad']);
const CS_MODES_SET = new Set(['Solo', 'Duo', 'Squad']);
const LW_MODES_SET = new Set(['Solo', 'Duo']);
const STANDARD_MAPS_SET = new Set(['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'Nexterra']);
const LONE_WOLF_MAPS_SET = new Set([
  'Iron Cage',
  'Bermuda',
  'Purgatory',
  'Kalahari',
  'Alpine',
  'Nexterra',
]);

function parseMatchStartTimeIso(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(trimmed)
      ? `${trimmed}+05:30`
      : trimmed;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}
const NON_BR_SLOT_COUNTS: Record<string, number> = {
  Solo: 2,
  Duo: 4,
  Squad: 8,
};

app.post(
  '/api/admin/tournaments',
  requireOwner,
  (req: AuthenticatedRequest, res: Response) => {
    const {
      title,
      mode,
      format,
      map,
      entryType,
      entryFee,
      prizePool,
      prizeTable,
      startTime,
      totalSlots,
      rules,
      featured,
      imageUrl,
      roomId,
      roomPassword,
      roomLocked,
    } = req.body ?? {};

    if (typeof title !== 'string' || title.trim().length < 3) {
      res.status(400).json({ error: 'Tournament title must be at least 3 characters.' });
      return;
    }
    const builtinFormats = new Set(['Battle Royale', 'Clash Squad', 'Lone Wolf']);
    const customMode = typeof format === 'string' ? findCustomModeByFormat(format) : undefined;
    const resolvedFormat = customMode ? customMode.name : String(format ?? '');
    const entryTypes = new Set(['Free', 'Points']);

    if ((!builtinFormats.has(resolvedFormat) && !customMode) || !entryTypes.has(entryType)) {
      res.status(400).json({ error: 'Invalid match format or entry type.' });
      return;
    }

    if (resolvedFormat === 'Lone Wolf') {
      if (!LW_MODES_SET.has(mode)) {
        res.status(400).json({ error: 'Lone Wolf matches only support Solo or Duo.' });
        return;
      }
      if (!LONE_WOLF_MAPS_SET.has(map)) {
        res.status(400).json({ error: 'Invalid map selected for Lone Wolf match.' });
        return;
      }
    } else if (resolvedFormat === 'Clash Squad') {
      if (!CS_MODES_SET.has(mode)) {
        res.status(400).json({
          error: 'Clash Squad matches only support Solo, Duo, or Squad.',
        });
        return;
      }
      if (!STANDARD_MAPS_SET.has(map)) {
        res.status(400).json({ error: 'Iron Cage map is reserved for Lone Wolf matches.' });
        return;
      }
    } else if (resolvedFormat === 'Battle Royale') {
      if (!BR_MODES_SET.has(mode)) {
        res.status(400).json({ error: 'Battle Royale matches support Solo, Duo, or Squad.' });
        return;
      }
      if (!STANDARD_MAPS_SET.has(map)) {
        res.status(400).json({ error: 'Iron Cage map is reserved for Lone Wolf matches.' });
        return;
      }
    } else if (customMode) {
      if (!customMode.allowedTypes.includes(mode)) {
        res.status(400).json({
          error: `${customMode.name} matches only support: ${customMode.allowedTypes.join(', ')}.`,
        });
        return;
      }
      const allowedMaps = customMode.allowAllMaps ? LONE_WOLF_MAPS_SET : STANDARD_MAPS_SET;
      if (!allowedMaps.has(map)) {
        res.status(400).json({
          error: customMode.allowAllMaps
            ? `Invalid map selected for ${customMode.name} match.`
            : `Iron Cage map is not enabled for ${customMode.name}.`,
        });
        return;
      }
    }

    const cleanRoomId = typeof roomId === 'string' ? roomId.trim() : '';
    const cleanRoomPassword = typeof roomPassword === 'string' ? roomPassword.trim() : '';
    const cleanRoomLocked = roomLocked === true ? 1 : 0;

    if (
      req.user!.role === 'staff' &&
      !req.user!.staffPermissions.publishRoom &&
      (cleanRoomId.length > 0 || cleanRoomPassword.length > 0 || cleanRoomLocked === 1)
    ) {
      res.status(403).json({
        error: 'Permission denied: Room ID/Password & lock controls are disabled for your Staff account.',
      });
      return;
    }

    const cleanImage = sanitizeImageSrc(imageUrl);
    if (cleanImage === null) {
      res.status(400).json({ error: 'Invalid match photo URL or file format.' });
      return;
    }

    const fee = entryType === 'Free' ? 0 : Math.max(0, Math.round(Number(entryFee) || 0));
    const prize = Math.max(0, Math.round(Number(prizePool) || 0));
    const parsedPrizeTable = sanitizePrizeTable(prizeTable, resolvedFormat);
    const finalPrizeTable =
      parsedPrizeTable !== null && parsedPrizeTable.length > 0
        ? parsedPrizeTable
        : buildDefaultPrizeTable(resolvedFormat, prize);
    const slots =
      resolvedFormat === 'Battle Royale'
        ? Math.min(200, Math.max(2, Math.round(Number(totalSlots) || 48)))
        : customMode
        ? Math.min(200, Math.max(2, Math.round(Number(totalSlots) || customMode.defaultSlots)))
        : NON_BR_SLOT_COUNTS[mode];
    let cleanTime: string;
    if (startTime !== undefined && startTime !== null && String(startTime).trim() !== '') {
      const parsedTime = parseMatchStartTimeIso(startTime);
      if (!parsedTime) {
        res.status(400).json({ error: 'Invalid match start date & time.' });
        return;
      }
      cleanTime = parsedTime;
    } else {
      cleanTime = new Date(Date.now() + 3600_000).toISOString();
    }
    const cleanRules =
      typeof rules === 'string' && rules.trim().length > 0
        ? rules.trim()
        : 'Standard Brutal Era competitive rules apply. No third-party panels or emulators.';

    const insert = db
      .prepare(
        `INSERT INTO tournaments (title, mode, format, map, entry_type, entry_fee, prize_pool, prize_table_json, start_time, total_slots, joined_slots, status, rules, featured, image_url, room_id, room_password, room_locked, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'Upcoming', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        title.trim(),
        mode,
        resolvedFormat,
        map,
        entryType,
        fee,
        prize,
        JSON.stringify(finalPrizeTable),
        cleanTime,
        slots,
        cleanRules,
        featured ? 1 : 0,
        cleanImage,
        cleanRoomId,
        cleanRoomPassword,
        cleanRoomLocked,
        new Date().toISOString()
      );

    logAudit(
      req.user,
      'Created Match',
      `${req.user!.role === 'staff' ? 'Staff' : 'Owner'} ${req.user!.fullName} created match "${title.trim()}" (${resolvedFormat} · ${mode} · ${map})`
    );

    res.status(201).json({ id: Number(insert.lastInsertRowid) });
  }
);

app.patch('/api/admin/tournaments/:id', requireStaffOrOwner, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Tournament not found.' });
    return;
  }

  const {
    title,
    mode,
    format,
    map,
    entryType,
    entryFee,
    prizePool,
    prizeTable,
    startTime,
    totalSlots,
    status,
    rules,
    featured,
    imageUrl,
    roomId,
    roomPassword,
    roomLocked,
    winnerSummary,
  } = req.body ?? {};

  const statuses = new Set(['Upcoming', 'Live', 'Completed', 'Cancelled']);
  const nextStatus = typeof status === 'string' && statuses.has(status) ? status : String(existing.status);
  const nextRoomId = typeof roomId === 'string' ? roomId.trim() : String(existing.room_id);
  const nextRoomPass = typeof roomPassword === 'string' ? roomPassword.trim() : String(existing.room_password);
  const nextRoomLocked =
    typeof roomLocked === 'boolean' ? (roomLocked ? 1 : 0) : Number(existing.room_locked ?? 0);
  const nextEntryType = entryType === 'Free' || entryType === 'Points' ? entryType : String(existing.entry_type);
  const nextEntryFee = nextEntryType === 'Free' ? 0 : Math.max(0, Math.round(Number(entryFee ?? existing.entry_fee)));
  const nextPrize = Math.max(0, Math.round(Number(prizePool ?? existing.prize_pool)));
  const nextTitle = typeof title === 'string' && title.trim() ? title.trim() : String(existing.title);
  const rawNextFormat = typeof format === 'string' ? format : String(existing.format);
  const nextCustomMode = findCustomModeByFormat(rawNextFormat);
  const nextFormat = nextCustomMode ? nextCustomMode.name : rawNextFormat;
  const nextMode = typeof mode === 'string' ? mode : String(existing.mode);
  const nextMap = typeof map === 'string' ? map : String(existing.map);
  const sanitizedPrizeTable = sanitizePrizeTable(prizeTable, nextFormat);
  const nextPrizeTableJson =
    sanitizedPrizeTable !== null
      ? JSON.stringify(sanitizedPrizeTable)
      : !isBrScoringFormat(nextFormat)
      ? JSON.stringify(parsePrizeTable(existing.prize_table_json).filter((p) => !isPerKillTierLabel(p.label)))
      : String(existing.prize_table_json ?? '[]');
  const joinedSlotsNow = Number(existing.joined_slots);

  if (nextFormat === 'Lone Wolf' && !LONE_WOLF_MAPS_SET.has(nextMap)) {
    res.status(400).json({ error: 'Invalid map for Lone Wolf match.' });
    return;
  }
  if (nextFormat !== 'Lone Wolf' && !nextCustomMode?.allowAllMaps && nextMap === 'Iron Cage') {
    res.status(400).json({ error: 'Iron Cage map is only available for Lone Wolf or enabled custom modes.' });
    return;
  }
  if (nextCustomMode) {
    const allowedMaps = nextCustomMode.allowAllMaps ? LONE_WOLF_MAPS_SET : STANDARD_MAPS_SET;
    if (!allowedMaps.has(nextMap)) {
      res.status(400).json({ error: `Invalid map selected for ${nextCustomMode.name}.` });
      return;
    }
  }
  if (format !== undefined || mode !== undefined) {
    if (nextFormat === 'Lone Wolf' && !LW_MODES_SET.has(nextMode)) {
      res.status(400).json({ error: 'Lone Wolf matches only support Solo or Duo.' });
      return;
    }
    if (nextFormat === 'Clash Squad' && !CS_MODES_SET.has(nextMode)) {
      res.status(400).json({
        error: 'Clash Squad matches only support Solo, Duo, or Squad.',
      });
      return;
    }
    if (nextFormat === 'Battle Royale' && !BR_MODES_SET.has(nextMode)) {
      res.status(400).json({ error: 'Battle Royale matches support Solo, Duo, or Squad.' });
      return;
    }
    if (nextCustomMode && !nextCustomMode.allowedTypes.includes(nextMode as 'Solo' | 'Duo' | 'Squad')) {
      res.status(400).json({
        error: `${nextCustomMode.name} matches only support: ${nextCustomMode.allowedTypes.join(', ')}.`,
      });
      return;
    }
  }

  let nextSlots: number;
  if (
    nextFormat === 'Battle Royale' ||
    Boolean(nextCustomMode) ||
    (nextFormat !== 'Clash Squad' && nextFormat !== 'Lone Wolf')
  ) {
    nextSlots = Math.min(
      200,
      Math.max(Math.max(2, joinedSlotsNow), Math.round(Number(totalSlots ?? existing.total_slots)))
    );
  } else if (nextMode in NON_BR_SLOT_COUNTS) {
    const lockedCount = NON_BR_SLOT_COUNTS[nextMode];
    const isModeOrFormatChange =
      nextFormat !== String(existing.format) || nextMode !== String(existing.mode);
    if (isModeOrFormatChange && joinedSlotsNow > lockedCount) {
      res.status(400).json({
        error: `Cannot switch to ${nextMode} (${lockedCount} slots) because ${joinedSlotsNow} players have already joined.`,
      });
      return;
    }
    nextSlots = joinedSlotsNow <= lockedCount ? lockedCount : Number(existing.total_slots);
  } else {
    nextSlots = Number(existing.total_slots);
  }
  let nextStartTime = String(existing.start_time);
  if (startTime !== undefined && startTime !== null && String(startTime).trim() !== '') {
    const parsedTime = parseMatchStartTimeIso(startTime);
    if (!parsedTime) {
      res.status(400).json({ error: 'Invalid match start date & time.' });
      return;
    }
    nextStartTime = parsedTime;
  }
  const nextRules = typeof rules === 'string' ? rules.trim() : String(existing.rules);
  const nextFeatured = typeof featured === 'boolean' ? (featured ? 1 : 0) : Number(existing.featured);
  const nextWinnerSummary =
    typeof winnerSummary === 'string' ? winnerSummary.trim() : String(existing.winner_summary);

  const isRoomUpdate =
    nextRoomId !== String(existing.room_id) || nextRoomPass !== String(existing.room_password);
  const isRoomLockChange = nextRoomLocked !== Number(existing.room_locked ?? 0);
  const isBasicDetailChange =
    nextTitle !== String(existing.title) ||
    nextMode !== String(existing.mode) ||
    nextFormat !== String(existing.format) ||
    nextMap !== String(existing.map) ||
    nextEntryType !== String(existing.entry_type) ||
    nextEntryFee !== Number(existing.entry_fee) ||
    nextPrize !== Number(existing.prize_pool) ||
    nextFeatured !== Number(existing.featured) ||
    nextStartTime !== String(existing.start_time) ||
    nextSlots !== Number(existing.total_slots) ||
    nextRules !== String(existing.rules) ||
    nextPrizeTableJson !== String(existing.prize_table_json ?? '[]') ||
    imageUrl !== undefined;
  const isWinnerSummaryChange = nextWinnerSummary !== String(existing.winner_summary);
  const isStatusChange = nextStatus !== String(existing.status);

  if (req.user!.role === 'staff') {
    const perms = req.user!.staffPermissions;
    if ((isRoomUpdate || isRoomLockChange) && !perms.publishRoom) {
      res.status(403).json({ error: 'Permission denied: Room ID/Password & lock controls are disabled.' });
      return;
    }
    if (isBasicDetailChange) {
      res.status(403).json({ error: 'Super Admin access required to edit match details or prize structure.' });
      return;
    }
    if (isWinnerSummaryChange) {
      res.status(403).json({ error: 'Super Admin access required to publish final winner summaries.' });
      return;
    }
    if (isStatusChange) {
      const staffOperationalStatuses = new Set(['Upcoming', 'Live']);
      const allowedStatusByPerm =
        staffOperationalStatuses.has(nextStatus) &&
        (perms.publishRoom || perms.submitResults);
      if (!allowedStatusByPerm) {
        res.status(403).json({ error: 'Only Super Admin can mark a match Completed or Cancelled.' });
        return;
      }
    }
  }

  let nextImage = String(existing.image_url ?? '');
  if (imageUrl !== undefined) {
    const cleanImg = sanitizeImageSrc(imageUrl);
    if (cleanImg === null) {
      res.status(400).json({ error: 'Invalid match photo URL or file format.' });
      return;
    }
    nextImage = cleanImg;
  }

  const roomNewlyPublished =
    nextRoomId.length > 0 &&
    nextRoomPass.length > 0 &&
    nextRoomLocked === 0 &&
    (isRoomUpdate || (isRoomLockChange && Number(existing.room_locked ?? 0) === 1));

  const previousStatus = String(existing.status);
  const alreadyCredited = Number(existing.prizes_credited ?? 0) === 1;
  const isCancellingMatch = nextStatus === 'Cancelled' && previousStatus !== 'Cancelled';

  if (isCancellingMatch && (previousStatus === 'Completed' || alreadyCredited)) {
    res.status(400).json({
      error: 'Cannot cancel a match whose results and prize pool are already completed.',
    });
    return;
  }

  const nowIso = new Date().toISOString();
  let totalRefundedBc = 0;
  let refundedPlayersCount = 0;

  try {
    db.exec('BEGIN IMMEDIATE');

    const latestMatch = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!latestMatch) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const latestStatus = String(latestMatch.status);
    const latestCredited = Number(latestMatch.prizes_credited ?? 0) === 1;
    const shouldAutoRefund =
      nextStatus === 'Cancelled' &&
      latestStatus !== 'Cancelled' &&
      latestStatus !== 'Completed' &&
      !latestCredited;

    if (nextStatus === 'Cancelled' && (latestStatus === 'Completed' || latestCredited)) {
      db.exec('ROLLBACK');
      res.status(400).json({
        error: 'Cannot cancel a match whose results and prize pool are already completed.',
      });
      return;
    }

    db.prepare(
      `UPDATE tournaments
       SET title = ?, mode = ?, format = ?, map = ?, entry_type = ?, entry_fee = ?, prize_pool = ?, prize_table_json = ?,
           start_time = ?, total_slots = ?, status = ?, rules = ?, featured = ?, image_url = ?, room_id = ?, room_password = ?, room_locked = ?, winner_summary = ?,
           has_draft_result = CASE WHEN ? = 'Cancelled' THEN 0 ELSE has_draft_result END,
           pending_winner_summary = CASE WHEN ? = 'Cancelled' THEN '' ELSE pending_winner_summary END
       WHERE id = ?`
    ).run(
      nextTitle,
      nextMode,
      nextFormat,
      nextMap,
      nextEntryType,
      nextEntryFee,
      nextPrize,
      nextPrizeTableJson,
      nextStartTime,
      nextSlots,
      nextStatus,
      nextRules,
      nextFeatured,
      nextImage,
      nextRoomId,
      nextRoomPass,
      nextRoomLocked,
      nextWinnerSummary,
      nextStatus,
      nextStatus,
      id
    );

    if (shouldAutoRefund) {
      const joinedRegs = db
        .prepare('SELECT id, user_id, slots_count, fee_paid FROM registrations WHERE tournament_id = ?')
        .all(id) as { id: number; user_id: number; slots_count: number; fee_paid: number }[];
      const slotCountStmt = db.prepare(
        'SELECT COUNT(*) as count FROM registration_slots WHERE registration_id = ?'
      );
      const existingRefundCheckStmt = db.prepare(
        `SELECT id FROM transactions WHERE user_id = ? AND type = 'Match Refund' AND description LIKE ? LIMIT 1`
      );
      const creditWalletStmt = db.prepare(
        'UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?'
      );
      const insertTxStmt = db.prepare(
        `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
         VALUES (?, 'Match Refund', ?, ?, 'Completed', ?)`
      );
      const insertNotifStmt = db.prepare(
        `INSERT INTO notifications (user_id, title, body, is_read, created_at)
         VALUES (?, ?, ?, 0, ?)`
      );

      const fallbackEntryFee =
        String(latestMatch.entry_type) === 'Points' ? Math.max(0, Number(latestMatch.entry_fee ?? 0)) : 0;

      for (const reg of joinedRegs) {
        const regSlotCountRow = slotCountStmt.get(reg.id) as { count: number } | undefined;
        const bookedCount = Math.max(1, Number(regSlotCountRow?.count || reg.slots_count || 1));
        const paid = Number(reg.fee_paid ?? 0);
        const refundAmount = paid > 0 ? paid : fallbackEntryFee * bookedCount;
        const targetUserId = Number(reg.user_id);
        const alreadyRefunded = existingRefundCheckStmt.get(targetUserId, `%#BE-${id}%`);

        if (refundAmount > 0 && !alreadyRefunded) {
          creditWalletStmt.run(refundAmount, targetUserId);
          insertTxStmt.run(
            targetUserId,
            refundAmount,
            `Match Refund — Match #BE-${id} Cancelled (${nextTitle})`,
            nowIso
          );
          totalRefundedBc += refundAmount;
          refundedPlayersCount += 1;
        }

        insertNotifStmt.run(
          targetUserId,
          `Match Cancelled — ${nextTitle}`,
          refundAmount > 0 && !alreadyRefunded
            ? `Match #BE-${id} was cancelled. +${refundAmount} BC has been refunded to your Brutal Coins wallet.`
            : `Match #BE-${id} was cancelled by the arena administration.`,
          nowIso
        );
      }
    } else if (roomNewlyPublished) {
      const players = db
        .prepare('SELECT user_id FROM registrations WHERE tournament_id = ?')
        .all(id) as { user_id: number }[];
      const notifStmt = db.prepare(
        `INSERT INTO notifications (user_id, title, body, is_read, created_at)
         VALUES (?, ?, ?, 0, ?)`
      );
      for (const p of players) {
        notifStmt.run(
          p.user_id,
          `Room Live — ${nextTitle}`,
          `Room ID & Password are now unlocked inside My Matches for joined players.`,
          nowIso
        );
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to update tournament.',
    });
    return;
  }

  const actorTag = `${req.user!.role === 'staff' ? 'Staff' : 'Owner'} ${req.user!.fullName}`;
  if (isCancellingMatch) {
    logAudit(
      req.user,
      'Match Cancelled & Refunded',
      `${actorTag} cancelled Match #BE-${id} (${nextTitle}) and refunded ${totalRefundedBc} BC across ${refundedPlayersCount} player(s)`
    );
  } else if (isRoomLockChange && !isRoomUpdate) {
    logAudit(
      req.user,
      nextRoomLocked ? 'Room Locked' : 'Room Unlocked',
      `${actorTag} ${nextRoomLocked ? 'locked & hid' : 'unlocked'} Room Vault for ${nextTitle}`
    );
  } else if (isRoomUpdate) {
    logAudit(req.user, 'Room Published', `${actorTag} updated Room ID/Pass for ${nextTitle}`);
  } else if (isStatusChange && !isBasicDetailChange) {
    logAudit(req.user, 'Match Status Updated', `${actorTag} set ${nextTitle} status to ${nextStatus}`);
  } else {
    logAudit(req.user, 'Updated Match', `${actorTag} edited details for ${nextTitle}`);
  }

  res.json({ ok: true, refundedBc: totalRefundedBc, refundedPlayers: refundedPlayersCount });
});

app.delete(
  '/api/admin/tournaments/:id',
  requireOwner,
  (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid tournament ID.' });
      return;
    }

    const nowIso = new Date().toISOString();
    let existingTitle = '';
    let totalRefundedBc = 0;
    let refundedPlayersCount = 0;

    try {
      db.exec('BEGIN IMMEDIATE');
      const existing = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }

      existingTitle = String(existing.title ?? '');
      const existingStatus = String(existing.status ?? '');
      const alreadyCredited = Number(existing.prizes_credited ?? 0) === 1;

      if (existingStatus !== 'Completed' && existingStatus !== 'Cancelled' && !alreadyCredited) {
        const joinedRegs = db
          .prepare('SELECT id, user_id, slots_count, fee_paid FROM registrations WHERE tournament_id = ?')
          .all(id) as { id: number; user_id: number; slots_count: number; fee_paid: number }[];
        const slotCountStmt = db.prepare(
          'SELECT COUNT(*) as count FROM registration_slots WHERE registration_id = ?'
        );
        const existingRefundCheckStmt = db.prepare(
          `SELECT id FROM transactions WHERE user_id = ? AND type = 'Match Refund' AND description LIKE ? LIMIT 1`
        );
        const creditWalletStmt = db.prepare(
          'UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?'
        );
        const insertTxStmt = db.prepare(
          `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
           VALUES (?, 'Match Refund', ?, ?, 'Completed', ?)`
        );
        const insertNotifStmt = db.prepare(
          `INSERT INTO notifications (user_id, title, body, is_read, created_at)
           VALUES (?, ?, ?, 0, ?)`
        );

        const fallbackEntryFee =
          String(existing.entry_type) === 'Points' ? Math.max(0, Number(existing.entry_fee ?? 0)) : 0;

        for (const reg of joinedRegs) {
          const regSlotCountRow = slotCountStmt.get(reg.id) as { count: number } | undefined;
          const bookedCount = Math.max(1, Number(regSlotCountRow?.count || reg.slots_count || 1));
          const paid = Number(reg.fee_paid ?? 0);
          const refundAmount = paid > 0 ? paid : fallbackEntryFee * bookedCount;
          const targetUserId = Number(reg.user_id);
          const alreadyRefunded = existingRefundCheckStmt.get(targetUserId, `%#BE-${id}%`);

          if (refundAmount > 0 && !alreadyRefunded) {
            creditWalletStmt.run(refundAmount, targetUserId);
            insertTxStmt.run(
              targetUserId,
              refundAmount,
              `Match Refund — Match #BE-${id} Cancelled (${existingTitle})`,
              nowIso
            );
            totalRefundedBc += refundAmount;
            refundedPlayersCount += 1;
          }

          insertNotifStmt.run(
            targetUserId,
            `Match Cancelled — ${existingTitle}`,
            refundAmount > 0 && !alreadyRefunded
              ? `Match #BE-${id} was removed by the arena administration. +${refundAmount} BC has been refunded to your Brutal Coins wallet.`
              : `Match #BE-${id} was removed by the arena administration.`,
            nowIso
          );
        }
      }

      db.prepare('DELETE FROM tournaments WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete tournament.',
      });
      return;
    }

    logAudit(
      req.user,
      'Deleted Match',
      `${req.user!.role === 'staff' ? 'Staff' : 'Owner'} ${req.user!.fullName} deleted Match #BE-${id} (${existingTitle})${
        totalRefundedBc > 0
          ? ` with ${totalRefundedBc} BC auto-refunded to ${refundedPlayersCount} player(s)`
          : ''
      }`
    );
    res.json({ ok: true, refundedBc: totalRefundedBc, refundedPlayers: refundedPlayersCount });
  }
);

app.get(
  '/api/admin/tournaments/:id/players',
  requireStaffOrOwner,
  (req: AuthenticatedRequest, res: Response) => {
    if (
      req.user!.role === 'staff' &&
      !req.user!.staffPermissions.managePlayers &&
      !req.user!.staffPermissions.submitResults &&
      !req.user!.staffPermissions.createEditMatch
    ) {
      res.status(403).json({ error: 'This Staff permission is disabled by the Owner.' });
      return;
    }
    const tournamentId = Number(req.params.id);
    if (!Number.isInteger(tournamentId) || tournamentId <= 0) {
      res.status(400).json({ error: 'Invalid tournament ID.' });
      return;
    }
    const tMeta = db
      .prepare('SELECT mode FROM tournaments WHERE id = ?')
      .get(tournamentId) as { mode: string } | undefined;
    const modeStr = String(tMeta?.mode ?? 'Solo');

    const rows = db
      .prepare(
        `SELECT r.id, r.user_id, r.slot_number, r.team_name, r.ign, r.uid, r.teammates_json, r.joined_at,
                u.ign as user_ign, u.full_name as user_full_name, u.identifier as user_identifier
         FROM registrations r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.tournament_id = ?
         ORDER BY r.slot_number ASC`
      )
      .all(tournamentId) as Record<string, unknown>[];

    const regSlotRows = db
      .prepare(
        'SELECT registration_id, slot_number FROM registration_slots WHERE tournament_id = ? ORDER BY slot_number ASC'
      )
      .all(tournamentId) as { registration_id: number; slot_number: number }[];
    const slotsByRegId = new Map<number, number[]>();
    for (const sr of regSlotRows) {
      const list = slotsByRegId.get(Number(sr.registration_id)) ?? [];
      list.push(Number(sr.slot_number));
      slotsByRegId.set(Number(sr.registration_id), list);
    }

    const players = rows.map((r) => {
      let teammates: { ign: string; uid: string }[] = [];
      try {
        teammates = JSON.parse(String(r.teammates_json ?? '[]'));
      } catch {
        teammates = [];
      }
      const regId = Number(r.id);
      const bookedSlots = slotsByRegId.get(regId) ?? [Number(r.slot_number)];
      const slotNum = bookedSlots[0] ?? Number(r.slot_number);
      const teamInfo = getTeamAndSlotForMode(slotNum, modeStr);
      const teamSlots = bookedSlots.map((s) => getTeamAndSlotForMode(s, modeStr).teamSlot);
      return {
        registrationId: regId,
        userId: Number(r.user_id),
        slotNumber: slotNum,
        slotNumbers: bookedSlots,
        teamNumber: teamInfo.teamNumber,
        teamSlot: teamInfo.teamSlot,
        teamSlots,
        teamName: String(r.team_name ?? ''),
        ign: resolvePlayerDisplayName(
          r.ign,
          r.user_ign,
          r.user_full_name,
          r.user_identifier,
          slotNum
        ),
        uid: String(r.uid),
        teammates,
        joinedAt: String(r.joined_at),
      };
    });

    res.json({ players });
  }
);

app.delete(
  '/api/admin/tournaments/:id/players/:regId',
  requireStaffPermission('managePlayers'),
  (req: AuthenticatedRequest, res: Response) => {
    const tournamentId = Number(req.params.id);
    const regId = Number(req.params.regId);
    const reasonRaw = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';
    const reason = reasonRaw || 'Removed by Arena Marshal for lobby rule violation.';

    if (!Number.isInteger(tournamentId) || !Number.isInteger(regId)) {
      res.status(400).json({ error: 'Invalid tournament or registration ID.' });
      return;
    }

    const nowIso = new Date().toISOString();
    try {
      db.exec('BEGIN IMMEDIATE');
      const tournament = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(tournamentId) as
        | Record<string, unknown>
        | undefined;
      const reg = db
        .prepare('SELECT * FROM registrations WHERE id = ? AND tournament_id = ?')
        .get(regId, tournamentId) as Record<string, unknown> | undefined;

      if (!tournament || !reg) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Registration not found for this match.' });
        return;
      }

      const bookedSlotRows = db
        .prepare('SELECT slot_number FROM registration_slots WHERE registration_id = ? ORDER BY slot_number ASC')
        .all(regId) as { slot_number: number }[];
      const bookedSlotsCount = Math.max(
        1,
        bookedSlotRows.length || Number(reg.slots_count || 1)
      );

      db.prepare('DELETE FROM registrations WHERE id = ?').run(regId);
      const remainingJoined = (
        db
          .prepare('SELECT COUNT(*) as count FROM registration_slots WHERE tournament_id = ?')
          .get(tournamentId) as { count: number }
      ).count;
      db.prepare('UPDATE tournaments SET joined_slots = ? WHERE id = ?').run(
        remainingJoined,
        tournamentId
      );

      const entryFee = Number(tournament.entry_fee);
      const entryType = String(tournament.entry_type);
      const targetUserId = Number(reg.user_id);
      const recordedFeePaid = Number(reg.fee_paid ?? 0);
      const refundAmount =
        recordedFeePaid > 0
          ? recordedFeePaid
          : entryType === 'Points' && entryFee > 0
          ? entryFee * bookedSlotsCount
          : 0;

      if (refundAmount > 0) {
        db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(
          refundAmount,
          targetUserId
        );
        db.prepare(
          `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
           VALUES (?, 'Match Refund', ?, ?, 'Completed', ?)`
        ).run(
          targetUserId,
          refundAmount,
          `Entry refunded — removed from ${String(tournament.title)}`,
          nowIso
        );
      }

      db.prepare(
        `INSERT INTO notifications (user_id, title, body, is_read, created_at)
         VALUES (?, ?, ?, 0, ?)`
      ).run(
        targetUserId,
        `Removed from ${String(tournament.title)}`,
        `${reason}${refundAmount > 0 ? ` (+${refundAmount} BC refunded)` : ''}`,
        nowIso
      );

      db.exec('COMMIT');

      const slotsSummary =
        bookedSlotRows.length > 0
          ? bookedSlotRows.map((s) => `#${s.slot_number}`).join(', ')
          : `#${Number(reg.slot_number)}`;

      logAudit(
        req.user,
        'Player Removed',
        `${req.user!.role === 'staff' ? 'Staff' : 'Owner'} ${req.user!.fullName} kicked ${String(reg.ign)} (Slot ${slotsSummary}) from ${String(tournament.title)}`
      );

      res.json({ ok: true });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to kick player.' });
    }
  }
);

app.post(
  '/api/admin/tournaments/:id/assign-mvp',
  requireStaffPermission('submitResults'),
  (req: AuthenticatedRequest, res: Response) => {
    const tournamentId = Number(req.params.id);
    const { userId, note } = req.body ?? {};
    const targetUserId = Number(userId);
    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 100) : '';

    if (!Number.isInteger(tournamentId) || tournamentId <= 0) {
      res.status(400).json({ error: 'Invalid tournament ID.' });
      return;
    }
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: 'Select a valid player to award Match MVP.' });
      return;
    }

    const tournament = db
      .prepare('SELECT id, title, mode, map, mvp_user_id FROM tournaments WHERE id = ?')
      .get(tournamentId) as
      | { id: number; title: string; mode: string; map: string; mvp_user_id: number | null }
      | undefined;
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const targetUser = db
      .prepare('SELECT id, ign, is_suspended, pinned_badges_json FROM users WHERE id = ?')
      .get(targetUserId) as
      | { id: number; ign: string; is_suspended: number; pinned_badges_json: string }
      | undefined;
    if (!targetUser || Boolean(targetUser.is_suspended)) {
      res.status(404).json({ error: 'Active player not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    try {
      db.exec('BEGIN IMMEDIATE');
      assignMatchMvpInTx(tournament, targetUser, req.user!, cleanNote, nowIso);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to assign Match MVP.' });
      return;
    }

    logAudit(
      req.user,
      'Assigned Match MVP',
      `${req.user!.role === 'staff' ? 'Staff' : 'Owner'} ${req.user!.fullName} assigned Match MVP to ${targetUser.ign} for ${tournament.title}${cleanNote ? ` (${cleanNote})` : ''}`
    );

    res.json({ ok: true, mvpUserId: targetUser.id, mvpIgn: targetUser.ign });
  }
);

app.post(
  '/api/admin/tournaments/:id/submit-results',
  requireStaffPermission('submitResults'),
  (req: AuthenticatedRequest, res: Response) => {
    const tournamentId = Number(req.params.id);
    const { summary, markCompleted, mvpUserId, mvpNote } = req.body ?? {};
    const cleanSummary = typeof summary === 'string' ? summary.trim().slice(0, 300) : '';
    const parsedMvpId = mvpUserId ? Number(mvpUserId) : null;
    const cleanMvpNote = typeof mvpNote === 'string' ? mvpNote.trim().slice(0, 100) : '';

    if (cleanSummary.length < 5) {
      res.status(400).json({ error: 'Provide winner placement/kill summary (min 5 characters).' });
      return;
    }

    const existing = db
      .prepare('SELECT id, title, mode, map, status, mvp_user_id FROM tournaments WHERE id = ?')
      .get(tournamentId) as
      | { id: number; title: string; mode: string; map: string; status: string; mvp_user_id: number | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    let mvpTarget:
      | { id: number; ign: string; is_suspended: number; pinned_badges_json: string }
      | undefined;
    if (parsedMvpId !== null) {
      if (!Number.isInteger(parsedMvpId) || parsedMvpId <= 0) {
        res.status(400).json({ error: 'Invalid Match MVP player selection.' });
        return;
      }
      mvpTarget = db
        .prepare('SELECT id, ign, is_suspended, pinned_badges_json FROM users WHERE id = ?')
        .get(parsedMvpId) as
        | { id: number; ign: string; is_suspended: number; pinned_badges_json: string }
        | undefined;
      if (!mvpTarget || Boolean(mvpTarget.is_suspended)) {
        res.status(404).json({ error: 'Selected Match MVP player not found.' });
        return;
      }
    }

    const allowComplete = req.user!.role === 'owner' && Boolean(markCompleted);
    const nextStatus = allowComplete ? 'Completed' : existing.status;
    const nowIso = new Date().toISOString();

    try {
      db.exec('BEGIN IMMEDIATE');
      db.prepare(
        `UPDATE tournaments
         SET pending_winner_summary = ?,
             winner_summary = CASE WHEN ? = 1 THEN ? ELSE winner_summary END,
             status = ?
         WHERE id = ?`
      ).run(
        req.user!.role === 'owner' ? '' : cleanSummary,
        req.user!.role === 'owner' || allowComplete ? 1 : 0,
        cleanSummary,
        nextStatus,
        tournamentId
      );

      if (mvpTarget) {
        assignMatchMvpInTx(existing, mvpTarget, req.user!, cleanMvpNote, nowIso);
      }

      const owners = db.prepare("SELECT id FROM users WHERE role = 'owner'").all() as { id: number }[];
      const notifStmt = db.prepare(
        `INSERT INTO notifications (user_id, title, body, is_read, created_at)
         VALUES (?, ?, ?, 0, ?)`
      );
      for (const o of owners) {
        notifStmt.run(
          o.id,
          `Results Submitted — ${existing.title}`,
          `${req.user!.fullName} submitted match results for Owner payout approval: ${cleanSummary}${mvpTarget ? ` · Match MVP: ${mvpTarget.ign}` : ''}`,
          nowIso
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to submit results.' });
      return;
    }

    logAudit(
      req.user,
      'Submitted Match Results',
      `${req.user!.role === 'staff' ? 'Staff' : 'Owner'} ${req.user!.fullName} submitted results for ${existing.title}: ${cleanSummary}${mvpTarget ? ` (Match MVP: ${mvpTarget.ign})` : ''}`
    );

    res.json({ ok: true });
  }
);

app.get('/api/tournaments/:id/players', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  const tournamentId = Number(req.params.id);
  if (!Number.isInteger(tournamentId) || tournamentId <= 0) {
    res.status(400).json({ error: 'Invalid tournament ID.' });
    return;
  }

  const tournament = db
    .prepare('SELECT id, mode, total_slots, joined_slots FROM tournaments WHERE id = ?')
    .get(tournamentId) as
    | { id: number; mode: string; total_slots: number; joined_slots: number }
    | undefined;
  if (!tournament) {
    res.status(404).json({ error: 'Tournament not found.' });
    return;
  }

  const modeStr = String(tournament.mode ?? 'Solo');
  const rows = db
    .prepare(
      `SELECT rs.slot_number, r.team_name, r.ign, r.teammates_json,
              u.ign as user_ign, u.full_name as user_full_name, u.identifier as user_identifier
       FROM registration_slots rs
       JOIN registrations r ON r.id = rs.registration_id
       LEFT JOIN users u ON u.id = r.user_id
       WHERE rs.tournament_id = ?
       ORDER BY rs.slot_number ASC`
    )
    .all(tournamentId) as Record<string, unknown>[];

  const players = rows.map((r) => {
    let teammates: string[] = [];
    try {
      const parsed = JSON.parse(String(r.teammates_json ?? '[]'));
      if (Array.isArray(parsed)) {
        teammates = parsed
          .map((tm) => (tm && typeof tm.ign === 'string' ? tm.ign.trim() : ''))
          .filter(Boolean);
      }
    } catch {
      teammates = [];
    }
    const slotNum = Number(r.slot_number);
    const teamInfo = getTeamAndSlotForMode(slotNum, modeStr);
    return {
      slotNumber: slotNum,
      teamNumber: teamInfo.teamNumber,
      teamSlot: teamInfo.teamSlot,
      teamName: String(r.team_name ?? ''),
      ign: resolvePlayerDisplayName(
        r.ign,
        r.user_ign,
        r.user_full_name,
        r.user_identifier,
        slotNum
      ),
      teammates,
    };
  });

  res.json({
    tournamentId,
    mode: modeStr,
    totalSlots: Number(tournament.total_slots),
    joinedSlots: players.length,
    players,
  });
});

app.get('/api/tournaments/:id/points-table', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  const tournamentId = Number(req.params.id);
  if (!Number.isInteger(tournamentId) || tournamentId <= 0) {
    res.status(400).json({ error: 'Invalid tournament ID.' });
    return;
  }

  const tournament = db
    .prepare(
      'SELECT id, status, format, prize_pool, prize_table_json, has_draft_result, prizes_credited, prizes_credited_at FROM tournaments WHERE id = ?'
    )
    .get(tournamentId) as
    | {
        id: number;
        status: string;
        format: string;
        prize_pool: number;
        prize_table_json: string;
        has_draft_result: number;
        prizes_credited: number;
        prizes_credited_at: string;
      }
    | undefined;
  if (!tournament) {
    res.status(404).json({ error: 'Tournament not found.' });
    return;
  }

  const isStaffScorer = Boolean(
    req.user &&
      (req.user.role === 'owner' ||
        (req.user.role === 'staff' && req.user.staffPermissions?.submitResults))
  );
  const result = getMatchPointsTableRows(tournamentId);
  const isCompleted = String(tournament.status) === 'Completed';
  const hideUnpublishedDraft = !isCompleted && !isStaffScorer;

  res.json({
    tournamentId,
    status: String(tournament.status),
    prizesCredited: Boolean(tournament.prizes_credited),
    prizesCreditedAt: String(tournament.prizes_credited_at ?? ''),
    isDraft: !isCompleted && Boolean(tournament.has_draft_result),
    perKillPrize: result.perKillPrize,
    rows: hideUnpublishedDraft ? [] : result.rows,
  });
});

app.put(
  '/api/admin/tournaments/:id/points-table',
  requireStaffPermission('submitResults'),
  (req: AuthenticatedRequest, res: Response) => {
    const tournamentId = Number(req.params.id);
    if (!Number.isInteger(tournamentId) || tournamentId <= 0) {
      res.status(400).json({ error: 'Invalid tournament ID.' });
      return;
    }

    const existingTournament = db
      .prepare(
        'SELECT id, title, status, format, mode, prize_pool, prize_table_json, prizes_credited, prizes_credited_at FROM tournaments WHERE id = ?'
      )
      .get(tournamentId) as
      | {
          id: number;
          title: string;
          status: string;
          format: string;
          mode: string;
          prize_pool: number;
          prize_table_json: string;
          prizes_credited: number;
          prizes_credited_at: string;
        }
      | undefined;
    if (!existingTournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const modeStr = String(existingTournament.mode ?? 'Solo');
    const isBattleRoyale = isBrScoringFormat(String(existingTournament.format ?? ''));
    const perKill = getPerKillPrizeFromTournament(
      parsePrizeTable(existingTournament.prize_table_json),
      String(existingTournament.format ?? ''),
      Number(existingTournament.prize_pool ?? 0)
    );

    const { rows, action, syncWinnerSummary, markCompleted } = req.body ?? {};
    const requestedAction: 'draft' | 'publish' | 'legacy' =
      action === 'draft'
        ? 'draft'
        : action === 'publish' || markCompleted === true
        ? 'publish'
        : 'legacy';

    if (req.user!.role === 'staff') {
      if (requestedAction === 'publish' || requestedAction === 'legacy') {
        res.status(403).json({
          error: 'Only Super Admin can publish final results and credit Brutal Coins prizes.',
        });
        return;
      }
      if (String(existingTournament.status) === 'Completed' || Number(existingTournament.prizes_credited ?? 0) === 1) {
        res.status(403).json({
          error: 'This match is already finalized. Only Super Admin can edit completed match results.',
        });
        return;
      }
    }

    if (!Array.isArray(rows)) {
      res.status(400).json({ error: 'Points table rows must be an array.' });
      return;
    }
    if (rows.length > 64) {
      res.status(400).json({ error: 'Maximum 64 rows allowed per match points table.' });
      return;
    }

    const joinedRegs = db
      .prepare(
        `SELECT r.id, r.user_id, r.slot_number, r.team_name, r.ign, r.uid,
                u.ign as user_ign, u.full_name as user_full_name, u.identifier as user_identifier
         FROM registrations r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.tournament_id = ?`
      )
      .all(tournamentId) as {
      id: number;
      user_id: number;
      slot_number: number;
      team_name: string;
      ign: string;
      uid: string;
      user_ign: string | null;
      user_full_name: string | null;
      user_identifier: string | null;
    }[];

    if (rows.length > 0 && joinedRegs.length === 0) {
      res.status(400).json({
        error: 'No players have joined this match yet. Only joined players can be added to the Points & Prize Table.',
      });
      return;
    }

    const byUserId = new Map<number, (typeof joinedRegs)[number]>();
    const byUid = new Map<string, (typeof joinedRegs)[number]>();
    const byIgn = new Map<string, (typeof joinedRegs)[number]>();
    for (const reg of joinedRegs) {
      byUserId.set(Number(reg.user_id), reg);
      if (reg.uid?.trim()) byUid.set(reg.uid.trim(), reg);
      const resolved = resolvePlayerDisplayName(
        reg.ign,
        reg.user_ign,
        reg.user_full_name,
        reg.user_identifier,
        Number(reg.slot_number)
      );
      if (reg.ign?.trim()) byIgn.set(reg.ign.trim().toLowerCase(), reg);
      byIgn.set(resolved.toLowerCase(), reg);
    }

    const cleanRows: {
      userId: number;
      rankOrder: number;
      teamName: string;
      ign: string;
      uid: string;
      kills: number;
      placementPoints: number;
      totalPoints: number;
      bcReward: number;
    }[] = [];
    const seenRegIds = new Set<number>();

    for (const raw of rows) {
      if (!raw || typeof raw !== 'object') continue;
      const teamName = typeof raw.teamName === 'string' ? raw.teamName.trim().slice(0, 60) : '';
      const ignRaw = typeof raw.ign === 'string' ? raw.ign.trim().slice(0, 60) : '';
      const uid = typeof raw.uid === 'string' ? raw.uid.trim().slice(0, 24) : '';
      const parsedUid =
        raw.userId !== null && raw.userId !== undefined && raw.userId !== ''
          ? Number(raw.userId)
          : NaN;

      const matchedReg =
        (Number.isInteger(parsedUid) && parsedUid > 0 ? byUserId.get(parsedUid) : undefined) ??
        (uid ? byUid.get(uid) : undefined) ??
        (ignRaw ? byIgn.get(ignRaw.toLowerCase()) : undefined);

      if (!matchedReg) {
        res.status(400).json({
          error: `Only joined players of this match can be included in the Points & Prize Table (not joined: ${ignRaw || teamName || uid || 'Unknown'}).`,
        });
        return;
      }

      if (seenRegIds.has(matchedReg.id)) {
        continue;
      }
      seenRegIds.add(matchedReg.id);

      const kills = Math.max(0, Math.min(999, Math.trunc(Number(raw.kills) || 0)));
      const placementPoints = Math.max(
        0,
        Math.min(9999, Math.trunc(Number(raw.placementPoints) || 0))
      );
      const totalPoints = isBattleRoyale ? kills + placementPoints : placementPoints;
      const bcReward = Math.max(0, Math.min(100000, Math.trunc(Number(raw.bcReward) || 0)));
      const rankOrder = Math.max(0, Math.min(999, Math.trunc(Number(raw.rankOrder) || 0)));

      const resolvedIgn = resolvePlayerDisplayName(
        matchedReg.ign,
        matchedReg.user_ign,
        matchedReg.user_full_name,
        matchedReg.user_identifier,
        Number(matchedReg.slot_number)
      );
      const teamInfo = getTeamAndSlotForMode(Number(matchedReg.slot_number), modeStr);

      cleanRows.push({
        userId: Number(matchedReg.user_id),
        rankOrder,
        teamName:
          teamName ||
          String(matchedReg.team_name ?? '').trim() ||
          (teamInfo.teamNumber > 0 ? `Team ${teamInfo.teamNumber}` : ''),
        ign: ignRaw || resolvedIgn,
        uid: String(matchedReg.uid),
        kills,
        placementPoints,
        totalPoints,
        bcReward,
      });
    }

    const buildWinnerSummary = (list: typeof cleanRows) => {
      if (list.length === 0) return '';
      const hasExplicitRanks = list.some((r) => r.rankOrder > 0);
      const sorted = [...list].sort((a, b) => {
        if (hasExplicitRanks) {
          const ra = a.rankOrder > 0 ? a.rankOrder : Number.MAX_SAFE_INTEGER;
          const rb = b.rankOrder > 0 ? b.rankOrder : Number.MAX_SAFE_INTEGER;
          if (ra !== rb) return ra - rb;
        }
        if (isBattleRoyale) {
          const prizeA = a.bcReward + a.kills * perKill;
          const prizeB = b.bcReward + b.kills * perKill;
          return (
            prizeB - prizeA ||
            b.kills - a.kills ||
            b.totalPoints - a.totalPoints ||
            b.placementPoints - a.placementPoints
          );
        }
        return b.bcReward - a.bcReward || b.placementPoints - a.placementPoints || b.kills - a.kills;
      });
      if (isBattleRoyale) {
        const medals = ['1st', '2nd', '3rd'];
        return sorted
          .slice(0, 3)
          .map((item, idx) => {
            const label = item.ign || item.teamName;
            const killPrize = item.kills * perKill;
            const totalPrize = item.bcReward + killPrize;
            const bcTag = totalPrize > 0 ? `, +${totalPrize} BC` : '';
            return `${medals[idx]}: ${label} (${item.kills} kills${bcTag})`;
          })
          .join(' · ')
          .slice(0, 300);
      }
      const winners = sorted.filter((r) => r.bcReward > 0 || r.placementPoints > 0);
      const chosen = winners.length > 0 ? winners : sorted.slice(0, 1);
      return chosen
        .slice(0, 3)
        .map((item) => {
          const label = item.ign || item.teamName;
          const parts: string[] = [];
          if (item.kills > 0) parts.push(`${item.kills} kills`);
          if (item.bcReward > 0) parts.push(`+${item.bcReward} BC Win Prize`);
          return parts.length > 0 ? `Winner: ${label} (${parts.join(', ')})` : `Winner: ${label}`;
        })
        .join(' · ')
        .slice(0, 300);
    };

    const nowIso = new Date().toISOString();
    let alreadyCredited = Boolean(existingTournament.prizes_credited);
    let creditedTotalBc = 0;
    let creditedUsersCount = 0;

    try {
      db.exec('BEGIN IMMEDIATE');
      const latestT = db
        .prepare('SELECT id, title, status, prizes_credited, prizes_credited_at FROM tournaments WHERE id = ?')
        .get(tournamentId) as
        | {
            id: number;
            title: string;
            status: string;
            prizes_credited: number;
            prizes_credited_at: string;
          }
        | undefined;
      if (!latestT) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }

      alreadyCredited = Number(latestT.prizes_credited ?? 0) === 1;

      db.prepare('DELETE FROM match_points_table WHERE tournament_id = ?').run(tournamentId);
      const insertStmt = db.prepare(
        `INSERT INTO match_points_table
          (tournament_id, user_id, rank_order, team_name, ign, uid, kills, placement_points, total_points, bc_reward, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const r of cleanRows) {
        insertStmt.run(
          tournamentId,
          r.userId,
          r.rankOrder,
          r.teamName,
          r.ign,
          r.uid,
          r.kills,
          r.placementPoints,
          r.totalPoints,
          r.bcReward,
          req.user!.id,
          nowIso
        );
      }

      if (requestedAction === 'draft') {
        if (String(latestT.status) !== 'Completed') {
          const draftSummary = cleanRows.length > 0 ? buildWinnerSummary(cleanRows) : '';
          db.prepare(
            'UPDATE tournaments SET has_draft_result = 1, pending_winner_summary = CASE WHEN ? != \'\' THEN ? ELSE pending_winner_summary END WHERE id = ?'
          ).run(draftSummary, draftSummary, tournamentId);
        } else if (cleanRows.length > 0) {
          const refreshedSummary = buildWinnerSummary(cleanRows);
          db.prepare('UPDATE tournaments SET winner_summary = ? WHERE id = ?').run(
            refreshedSummary,
            tournamentId
          );
        }
      } else if (requestedAction === 'publish') {
        const publishedSummary = buildWinnerSummary(cleanRows);
        db.prepare(
          `UPDATE tournaments
           SET winner_summary = ?,
               pending_winner_summary = '',
               has_draft_result = 0,
               status = 'Completed'
           WHERE id = ?`
        ).run(publishedSummary, tournamentId);

        if (!alreadyCredited) {
          const hasExplicitRanks = cleanRows.some((r) => r.rankOrder > 0);
          const rankedForPayout = [...cleanRows].sort((a, b) => {
            if (hasExplicitRanks) {
              const ra = a.rankOrder > 0 ? a.rankOrder : Number.MAX_SAFE_INTEGER;
              const rb = b.rankOrder > 0 ? b.rankOrder : Number.MAX_SAFE_INTEGER;
              if (ra !== rb) return ra - rb;
            }
            if (isBattleRoyale) {
              const prizeA = a.bcReward + a.kills * perKill;
              const prizeB = b.bcReward + b.kills * perKill;
              return prizeB - prizeA || b.kills - a.kills || b.totalPoints - a.totalPoints;
            }
            return b.bcReward - a.bcReward || b.placementPoints - a.placementPoints;
          });

          const creditUserStmt = db.prepare(
            'UPDATE users SET wallet_balance = wallet_balance + ?, wins_count = wins_count + ?, kills_count = kills_count + ? WHERE id = ?'
          );
          const statsOnlyUserStmt = db.prepare(
            'UPDATE users SET wins_count = wins_count + ?, kills_count = kills_count + ? WHERE id = ?'
          );
          const insertTxStmt = db.prepare(
            `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
             VALUES (?, 'Match Winning', ?, ?, 'Completed', ?)`
          );
          const insertNotifStmt = db.prepare(
            `INSERT INTO notifications (user_id, title, body, is_read, created_at)
             VALUES (?, ?, ?, 0, ?)`
          );

          const seenPayoutUserIds = new Set<number>();
          rankedForPayout.forEach((item, rankIdx) => {
            if (!item.userId || seenPayoutUserIds.has(item.userId)) return;
            seenPayoutUserIds.add(item.userId);

            const killPrize = isBattleRoyale ? item.kills * perKill : 0;
            const totalWon = Math.max(0, item.bcReward + killPrize);
            const effectiveRank = item.rankOrder > 0 ? item.rankOrder : rankIdx + 1;
            const isWinner = isBattleRoyale
              ? effectiveRank === 1
              : item.bcReward > 0 || item.placementPoints > 0;
            const winInc = isWinner ? 1 : 0;
            const killInc = item.kills;

            if (totalWon > 0) {
              creditUserStmt.run(totalWon, winInc, killInc, item.userId);
              insertTxStmt.run(
                item.userId,
                totalWon,
                `+${totalWon} BC • Match #BE-${tournamentId} Prize`,
                nowIso
              );
              insertNotifStmt.run(
                item.userId,
                `Prize Credited: +${totalWon.toLocaleString()} BC`,
                `Match #BE-${tournamentId} (${latestT.title}) rewards have been credited to your Brutal Coins wallet.`,
                nowIso
              );
              creditedTotalBc += totalWon;
              creditedUsersCount += 1;
            } else if (winInc > 0 || killInc > 0) {
              statsOnlyUserStmt.run(winInc, killInc, item.userId);
            }
          });

          db.prepare(
            'UPDATE tournaments SET prizes_credited = 1, prizes_credited_at = ? WHERE id = ?'
          ).run(nowIso, tournamentId);
        }
      } else if (syncWinnerSummary && cleanRows.length > 0) {
        const legacySummary = buildWinnerSummary(cleanRows);
        if (req.user!.role === 'owner') {
          db.prepare('UPDATE tournaments SET winner_summary = ? WHERE id = ?').run(
            legacySummary,
            tournamentId
          );
        } else {
          db.prepare(
            'UPDATE tournaments SET winner_summary = ?, pending_winner_summary = ? WHERE id = ?'
          ).run(legacySummary, legacySummary, tournamentId);
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save Points & Kills Table.',
      });
      return;
    }

    const actorLabel = `${req.user!.role === 'staff' ? 'Staff' : 'Owner'} ${req.user!.fullName}`;
    if (requestedAction === 'draft') {
      logAudit(
        req.user,
        'Saved Draft Match Results',
        `${actorLabel} saved draft results (${cleanRows.length} rows) for ${existingTournament.title}`
      );
    } else if (requestedAction === 'publish') {
      logAudit(
        req.user,
        alreadyCredited ? 'Updated Published Match Results' : 'Published Results & Credited Prizes',
        alreadyCredited
          ? `${actorLabel} updated published results for ${existingTournament.title} (prizes already locked)`
          : `${actorLabel} published ${existingTournament.title} and credited +${creditedTotalBc} BC across ${creditedUsersCount} player wallet(s)`
      );
    } else {
      logAudit(
        req.user,
        'Updated Points & Kills Table',
        `${actorLabel} saved ${cleanRows.length} Points & Kills rows for ${existingTournament.title}`
      );
    }

    const saved = getMatchPointsTableRows(tournamentId);
    const latestStatusRow = db
      .prepare('SELECT status, prizes_credited, prizes_credited_at FROM tournaments WHERE id = ?')
      .get(tournamentId) as
      | { status: string; prizes_credited: number; prizes_credited_at: string }
      | undefined;
    res.json({
      ok: true,
      status: String(latestStatusRow?.status ?? ''),
      prizesCredited: Boolean(latestStatusRow?.prizes_credited),
      prizesCreditedAt: String(latestStatusRow?.prizes_credited_at ?? ''),
      alreadyCredited,
      creditedTotalBc,
      creditedUsersCount,
      perKillPrize: saved.perKillPrize,
      rows: saved.rows,
    });
  }
);

app.post('/api/admin/wallet-adjust', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const { userId, amount, reason, tournamentId, winnerSummary } = req.body ?? {};
  const targetId = Number(userId);
  const delta = Math.round(Number(amount));

  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'Select a valid player.' });
    return;
  }
  if (!Number.isFinite(delta) || delta === 0) {
    res.status(400).json({ error: 'Enter a non-zero Brutal Coins adjustment.' });
    return;
  }
  if (typeof reason !== 'string' || reason.trim().length < 3) {
    res.status(400).json({ error: 'Provide a clear reason note for this ledger entry.' });
    return;
  }

  const nowIso = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE');
    const targetUser = db.prepare('SELECT id, wallet_balance, ign FROM users WHERE id = ?').get(targetId) as
      | { id: number; wallet_balance: number; ign: string }
      | undefined;

    if (!targetUser) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Player account not found.' });
      return;
    }

    const nextBalance = Math.max(0, targetUser.wallet_balance + delta);
    db.prepare('UPDATE users SET wallet_balance = ? WHERE id = ?').run(nextBalance, targetId);

    const txType = tournamentId ? 'Match Winning' : delta > 0 ? 'Admin Bonus' : 'Admin Adjustment';
    db.prepare(
      `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
       VALUES (?, ?, ?, ?, 'Completed', ?)`
    ).run(targetId, txType, delta, reason.trim(), nowIso);

    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(
      targetId,
      delta > 0 ? `Wallet Credited: +${delta} BC` : `Wallet Adjusted: ${delta} BC`,
      reason.trim(),
      nowIso
    );

    if (tournamentId && typeof winnerSummary === 'string' && winnerSummary.trim().length > 0) {
      db.prepare(
        "UPDATE tournaments SET winner_summary = ?, pending_winner_summary = '', status = 'Completed' WHERE id = ?"
      ).run(winnerSummary.trim(), Number(tournamentId));
    }

    db.exec('COMMIT');

    logAudit(
      req.user,
      'Wallet Adjustment',
      `Owner adjusted ${targetUser.ign} by ${delta > 0 ? '+' : ''}${delta} BC (${reason.trim()})`
    );

    res.json({ ok: true, newBalance: nextBalance });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Adjustment failed.' });
  }
});

app.patch(
  '/api/admin/tickets/:id',
  requireStaffPermission('replyTickets'),
  (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const { status, adminReply } = req.body ?? {};
    const allowed = new Set(['Open', 'In Review', 'Resolved']);
    if (typeof status !== 'string' || !allowed.has(status)) {
      res.status(400).json({ error: 'Invalid ticket status.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }

    const cleanReply = typeof adminReply === 'string' ? adminReply.trim() : String(existing.admin_reply);
    const nowIso = new Date().toISOString();

    db.prepare('UPDATE tickets SET status = ?, admin_reply = ?, updated_at = ? WHERE id = ?').run(
      status,
      cleanReply,
      nowIso,
      id
    );

    db.prepare(
      `INSERT INTO notifications (user_id, title, body, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(
      Number(existing.user_id),
      `Support Ticket #${id} — ${status}`,
      cleanReply || `Your ${String(existing.category)} ticket status changed to ${status}.`,
      nowIso
    );

    logAudit(
      req.user,
      'Ticket Reply',
      `${req.user!.role === 'staff' ? 'Staff' : 'Owner'} ${req.user!.fullName} updated Ticket #${id} -> ${status}`
    );

    res.json({ ok: true });
  }
);

app.post('/api/admin/wallet-requests/:id/resolve', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const { action, adminNote } = req.body ?? {};
  if (action !== 'approve' && action !== 'reject') {
    res.status(400).json({ error: 'Action must be approve or reject.' });
    return;
  }

  const cleanNote = typeof adminNote === 'string' ? adminNote.trim().slice(0, 200) : '';
  const nowIso = new Date().toISOString();

  try {
    db.exec('BEGIN IMMEDIATE');
    const wr = db.prepare('SELECT * FROM wallet_requests WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;

    if (!wr) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Wallet request not found.' });
      return;
    }
    if (String(wr.status) !== 'Pending') {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'This wallet request has already been resolved.' });
      return;
    }

    const userId = Number(wr.user_id);
    const amount = Number(wr.amount);
    const requestType = String(wr.request_type);
    const txId = wr.transaction_id ? Number(wr.transaction_id) : null;
    const nextStatus = action === 'approve' ? 'Approved' : 'Rejected';

    db.prepare('UPDATE wallet_requests SET status = ?, admin_note = ?, resolved_at = ? WHERE id = ?').run(
      nextStatus,
      cleanNote,
      nowIso,
      id
    );

    if (requestType === 'deposit') {
      if (action === 'approve') {
        db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(amount, userId);
        if (txId) {
          db.prepare("UPDATE transactions SET status = 'Completed' WHERE id = ?").run(txId);
        }
        db.prepare(
          `INSERT INTO notifications (user_id, title, body, is_read, created_at)
           VALUES (?, ?, ?, 0, ?)`
        ).run(
          userId,
          `Deposit Approved: +${amount} BC`,
          cleanNote || `Your ${String(wr.method)} deposit of ${amount} BC is credited to your wallet.`,
          nowIso
        );
      } else {
        if (txId) {
          db.prepare("UPDATE transactions SET status = 'Rejected' WHERE id = ?").run(txId);
        }
        db.prepare(
          `INSERT INTO notifications (user_id, title, body, is_read, created_at)
           VALUES (?, ?, ?, 0, ?)`
        ).run(
          userId,
          `Deposit Rejected (${amount} BC)`,
          cleanNote || `Your ${String(wr.method)} deposit (Ref: ${String(wr.account_detail)}) could not be verified.`,
          nowIso
        );
      }
    } else {
      if (action === 'approve') {
        if (txId) {
          db.prepare("UPDATE transactions SET status = 'Completed' WHERE id = ?").run(txId);
        }
        db.prepare(
          `INSERT INTO notifications (user_id, title, body, is_read, created_at)
           VALUES (?, ?, ?, 0, ?)`
        ).run(
          userId,
          `Withdrawal Completed (${amount} BC)`,
          cleanNote || `${amount} BC sent via ${String(wr.method)} to ${String(wr.account_detail)}.`,
          nowIso
        );
      } else {
        db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?').run(amount, userId);
        if (txId) {
          db.prepare("UPDATE transactions SET status = 'Rejected' WHERE id = ?").run(txId);
        }
        db.prepare(
          `INSERT INTO transactions (user_id, type, amount, description, status, created_at)
           VALUES (?, 'Withdrawal Refund', ?, ?, 'Completed', ?)`
        ).run(userId, amount, `Refunded rejected ${String(wr.method)} withdrawal`, nowIso);
        db.prepare(
          `INSERT INTO notifications (user_id, title, body, is_read, created_at)
           VALUES (?, ?, ?, 0, ?)`
        ).run(
          userId,
          `Withdrawal Refunded: +${amount} BC`,
          cleanNote || `Your ${String(wr.method)} withdrawal was declined and ${amount} BC returned to your balance.`,
          nowIso
        );
      }
    }

    db.exec('COMMIT');

    logAudit(
      req.user,
      'Wallet Request Resolved',
      `Owner ${nextStatus.toLowerCase()} ${requestType} #${id} (${amount} BC)`
    );

    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to resolve wallet request.' });
  }
});

app.put('/api/admin/links', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const { telegramUrl, instagramUrl, whatsappUrl, discordUrl, supportEmail } = req.body ?? {};

  const tg = sanitizeUrl(telegramUrl);
  const ig = instagramUrl !== undefined ? sanitizeUrl(instagramUrl) : '';
  const wa = sanitizeUrl(whatsappUrl);
  const dc = discordUrl !== undefined ? sanitizeUrl(discordUrl) : '';
  const em = sanitizeUrl(supportEmail, true);

  if (tg === null || ig === null || wa === null || dc === null || em === null) {
    res.status(400).json({ error: 'Provide valid https:// links and a valid support email.' });
    return;
  }

  const upsert = db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  if (tg) upsert.run('telegram_url', tg);
  if (ig) upsert.run('instagram_url', ig);
  if (wa) upsert.run('whatsapp_url', wa);
  if (dc) upsert.run('discord_url', dc);
  if (em) upsert.run('support_email', em);

  logAudit(req.user, 'Updated Support Links', 'Owner updated community support channel URLs');
  res.json({ ok: true });
});

// --- Owner-Only Staff Management & Ban Routes ---
app.post('/api/owner/staff', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const { fullName, identifier, password, ign, uid, permissions } = req.body ?? {};

  if (typeof fullName !== 'string' || fullName.trim().length < 2) {
    res.status(400).json({ error: 'Staff name must be at least 2 characters.' });
    return;
  }
  if (typeof identifier !== 'string' || identifier.trim().length < 3 || identifier.trim().length > 80) {
    res.status(400).json({ error: 'Enter a valid email or username for staff login.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'Temporary password must be at least 6 characters.' });
    return;
  }

  const cleanId = identifier.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE identifier = ?').get(cleanId);
  if (existing) {
    res.status(409).json({ error: 'An account with this email or username already exists.' });
    return;
  }

  const cleanName = fullName.trim();
  const cleanIgn =
    typeof ign === 'string' && ign.trim().length >= 2
      ? ign.trim()
      : `BE丨STAFF_${cleanName.split(/\s+/)[0].toUpperCase().slice(0, 10)}`;
  const cleanUid =
    typeof uid === 'string' && /^\d{6,14}$/.test(uid.trim())
      ? uid.trim()
      : String(1000000000 + Math.floor(Math.random() * 899999999));

  const cleanPerms = sanitizePermissionsInput(permissions);
  const nowIso = new Date().toISOString();

  const insert = db
    .prepare(
      `INSERT INTO users (identifier, full_name, ign, uid, password_hash, role, wallet_balance, is_suspended, staff_permissions_json, notify_reminders, sound_haptics, card_view, created_at)
       VALUES (?, ?, ?, ?, ?, 'staff', 0, 0, ?, 1, 1, 'detailed', ?)`
    )
    .run(cleanId, cleanName, cleanIgn, cleanUid, hashPassword(password), JSON.stringify(cleanPerms), nowIso);

  const staffId = Number(insert.lastInsertRowid);
  logAudit(req.user, 'Created Staff Account', `Owner added Staff ${cleanName} (${cleanId})`);

  res.status(201).json({
    staffMember: {
      id: staffId,
      identifier: cleanId,
      fullName: cleanName,
      ign: cleanIgn,
      uid: cleanUid,
      isSuspended: false,
      staffPermissions: cleanPerms,
      createdAt: nowIso,
    },
  });
});

app.patch('/api/owner/staff/:id', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Staff account not found.' });
    return;
  }
  if (normalizeRole(existing.role) !== 'staff') {
    res.status(403).json({ error: 'Cannot modify Owner or player accounts from Staff Manager.' });
    return;
  }

  const { isSuspended, permissions } = req.body ?? {};
  const nextSuspended =
    typeof isSuspended === 'boolean' ? (isSuspended ? 1 : 0) : Number(existing.is_suspended ?? 0);
  const currentPerms = parseStaffPermissions(existing.staff_permissions_json, 'staff');
  const nextPerms: StaffPermissions =
    permissions && typeof permissions === 'object'
      ? {
          createEditMatch: false,
          publishRoom:
            typeof permissions.publishRoom === 'boolean'
              ? permissions.publishRoom
              : currentPerms.publishRoom,
          managePlayers:
            typeof permissions.managePlayers === 'boolean'
              ? permissions.managePlayers
              : currentPerms.managePlayers,
          replyTickets:
            typeof permissions.replyTickets === 'boolean'
              ? permissions.replyTickets
              : currentPerms.replyTickets,
          submitResults:
            typeof permissions.submitResults === 'boolean'
              ? permissions.submitResults
              : currentPerms.submitResults,
        }
      : currentPerms;

  db.prepare('UPDATE users SET is_suspended = ?, staff_permissions_json = ? WHERE id = ?').run(
    nextSuspended,
    JSON.stringify(nextPerms),
    id
  );

  // Clear old sessions on restore so pre-ban tokens cannot be reused;
  // while suspended, optionalAuth rejects active tokens with 403 ACCOUNT_SUSPENDED and deletes them.
  if (nextSuspended === 0) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }

  const staffName = String(existing.full_name);
  if (typeof isSuspended === 'boolean' && nextSuspended !== Number(existing.is_suspended ?? 0)) {
    logAudit(
      req.user,
      nextSuspended === 1 ? 'Suspended Staff' : 'Restored Staff',
      `Owner ${nextSuspended === 1 ? 'suspended/banned' : 'restored'} Staff ${staffName} (${String(existing.identifier)})`
    );
  } else {
    logAudit(req.user, 'Updated Staff Permissions', `Owner updated permissions for Staff ${staffName}`);
  }

  res.json({
    staffMember: {
      id,
      identifier: String(existing.identifier),
      fullName: staffName,
      ign: String(existing.ign),
      uid: String(existing.uid),
      isSuspended: Boolean(nextSuspended),
      staffPermissions: nextPerms,
      createdAt: String(existing.created_at),
    },
  });
});

app.delete('/api/owner/staff/:id', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, full_name, identifier, role FROM users WHERE id = ?').get(id) as
    | { id: number; full_name: string; identifier: string; role: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Staff account not found.' });
    return;
  }
  if (normalizeRole(existing.role) !== 'staff') {
    res.status(403).json({ error: 'Cannot delete Owner or player accounts from Staff Manager.' });
    return;
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  logAudit(
    req.user,
    'Deleted Staff Account',
    `Owner permanently removed Staff ${existing.full_name} (${existing.identifier})`
  );
  res.json({ ok: true });
});

app.post('/api/owner/credentials', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const { currentPassword, newIdentifier, newPassword } = req.body ?? {};
  if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
    res.status(400).json({ error: 'Enter your current Super Admin password to confirm.' });
    return;
  }

  const ownerRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as
    | Record<string, unknown>
    | undefined;
  if (!ownerRow || !verifyPassword(currentPassword, String(ownerRow.password_hash))) {
    res.status(401).json({ error: 'Current Super Admin password is incorrect.' });
    return;
  }

  const cleanNewId =
    typeof newIdentifier === 'string' && newIdentifier.trim().length > 0
      ? newIdentifier.trim().toLowerCase()
      : String(ownerRow.identifier);
  if (cleanNewId.length < 3 || cleanNewId.length > 80) {
    res.status(400).json({ error: 'Login email or username must be 3-80 characters.' });
    return;
  }

  const conflict = db
    .prepare('SELECT id FROM users WHERE identifier = ? AND id != ?')
    .get(cleanNewId, req.user!.id);
  if (conflict) {
    res.status(409).json({ error: 'Another account already uses this email or username.' });
    return;
  }

  const hasNewPassword = typeof newPassword === 'string' && newPassword.length > 0;
  if (hasNewPassword && newPassword.length < 6) {
    res.status(400).json({ error: 'New Super Admin password must be at least 6 characters.' });
    return;
  }

  const nextHash = hasNewPassword
    ? hashPassword(newPassword)
    : String(ownerRow.password_hash);

  db.prepare('UPDATE users SET identifier = ?, password_hash = ? WHERE id = ?').run(
    cleanNewId,
    nextHash,
    req.user!.id
  );
  if (req.tokenHash) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(
      req.user!.id,
      req.tokenHash
    );
  }

  const updatedRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as Record<
    string,
    unknown
  >;
  logAudit(
    req.user,
    'Updated Super Admin Credentials',
    `Super Admin updated organizer login credentials (${cleanNewId})`
  );
  res.json({ ok: true, user: mapUserRow(updatedRow) });
});

app.post('/api/owner/staff/:id/reset-password', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const { newPassword } = req.body ?? {};
  if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New Staff password must be 6 to 128 characters.' });
    return;
  }

  const existing = db
    .prepare('SELECT id, full_name, identifier, role FROM users WHERE id = ?')
    .get(id) as
    | { id: number; full_name: string; identifier: string; role: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Staff account not found.' });
    return;
  }
  if (normalizeRole(existing.role) !== 'staff') {
    res.status(403).json({
      error: 'Only Staff accounts can be reset from the Staff Manager.',
    });
    return;
  }

  const nextHash = hashPassword(newPassword);
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    db.prepare(
      'INSERT INTO notifications (user_id, title, body, is_read, created_at) VALUES (?, ?, ?, 0, ?)'
    ).run(
      id,
      'Password Reset by Super Admin',
      'Your Staff password was updated by the Super Admin. Sign in with your new credentials.',
      nowIso
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logAudit(
    req.user,
    'Reset Staff Password',
    `Super Admin reset password for Staff ${existing.full_name} (${existing.identifier})`
  );
  res.json({ ok: true });
});

app.post('/api/owner/platform-recovery-key', requireOwner, (req: AuthenticatedRequest, res: Response) => {
  const envKey = (process.env.PLATFORM_RECOVERY_KEY || '').trim();
  if (envKey.length > 0) {
    res.status(409).json({
      error:
        'Platform Recovery Key is controlled by the PLATFORM_RECOVERY_KEY environment secret. Update it in Secrets.',
    });
    return;
  }

  const { currentPassword, newRecoveryKey } = req.body ?? {};
  if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
    res.status(400).json({ error: 'Enter your current Super Admin password to confirm.' });
    return;
  }
  if (
    typeof newRecoveryKey !== 'string' ||
    newRecoveryKey.trim().length < 8 ||
    newRecoveryKey.trim().length > 128
  ) {
    res.status(400).json({ error: 'Platform Recovery Key must be 8 to 128 characters.' });
    return;
  }

  const ownerRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
    | { password_hash: string }
    | undefined;
  if (!ownerRow || !verifyPassword(currentPassword, String(ownerRow.password_hash))) {
    res.status(401).json({ error: 'Current Super Admin password is incorrect.' });
    return;
  }

  const hashedKey = hashPassword(newRecoveryKey.trim());
  db.prepare(
    "INSERT INTO app_settings (key, value) VALUES ('platform_recovery_key_hash', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(hashedKey);

  logAudit(
    req.user,
    'Updated Platform Recovery Key',
    'Super Admin updated the emergency Platform Recovery Master Key'
  );
  res.json({ ok: true, status: getPlatformRecoveryStatus() });
});

app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = err instanceof Error ? err.message : 'Internal server error.';
  console.error('API Error:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(`${path.sep}sw.js`)) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.endsWith(`${path.sep}manifest.json`)) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          }
        },
      })
    );
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ROYAL ESPORTS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
