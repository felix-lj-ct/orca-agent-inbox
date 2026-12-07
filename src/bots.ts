// Read-only view of Orca bot "Needs you" items from <orcaDataDir>/bot-items.sqlite.
// Orca has no plugin API or CLI for bot items yet, so this reads the SQLite store defensively:
// a missing database, a runtime without node:sqlite/sqlite3, or an unknown schema degrades to [].
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { WaitingItem } from './protocol'

/** node:sqlite or sqlite3 -json row, read field by field */
type Raw = any

export interface BotNeedRow {
  uid: string
  number: number
  ownerBotId: string
  chatId: string
  title: string
  description: string | null
  lastActivityAt: number
  questionData: string | null
  questionAt: number | null
  url: string | null
}

export const BOT_ITEMS_DB = 'bot-items.sqlite'
export const BOT_ITEMS_WATCH_FILES = new Set([BOT_ITEMS_DB, `${BOT_ITEMS_DB}-wal`, `${BOT_ITEMS_DB}-shm`])

export const botItemsDbPath = (dataDir: string): string => join(dataDir, BOT_ITEMS_DB)

const QUERY_NEEDS_YOU = `
SELECT
  i.uid AS uid,
  i.number AS number,
  i.owner_bot_id AS ownerBotId,
  i.chat_id AS chatId,
  i.title AS title,
  i.description AS description,
  i.last_activity_at AS lastActivityAt,
  e.data AS questionData,
  e.created_at AS questionAt,
  (
    SELECT l.ref
    FROM item_links l
    WHERE l.item_uid = i.uid AND l.kind = 'url'
    ORDER BY l.added_event DESC
    LIMIT 1
  ) AS url
FROM items i
LEFT JOIN item_events e ON e.id = i.question_event
WHERE i.status = 'needs_you'
  AND (i.snoozed_until IS NULL OR i.snoozed_until <= ?)
ORDER BY i.last_activity_at DESC
`

function toNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : fallback
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

function normalizeRow(row: Raw): BotNeedRow | null {
  if (!row || typeof row !== 'object') return null
  const uid = toStringOrNull(row.uid)
  const ownerBotId = toStringOrNull(row.ownerBotId)
  const chatId = toStringOrNull(row.chatId)
  const title = toStringOrNull(row.title)
  if (!uid || !ownerBotId || !chatId || !title) return null
  return {
    uid,
    number: toNumber(row.number, 0),
    ownerBotId,
    chatId,
    title,
    description: toStringOrNull(row.description),
    lastActivityAt: toNumber(row.lastActivityAt, 0),
    questionData: toStringOrNull(row.questionData),
    questionAt: row.questionAt === null || row.questionAt === undefined ? null : toNumber(row.questionAt, 0),
    url: toStringOrNull(row.url)
  }
}

/**
 * Reads active (non-snoozed) `needs_you` rows from bot-items.sqlite through node:sqlite, read-only.
 * Returns null when node:sqlite is unavailable so the caller may fall back to the sqlite3 CLI;
 * returns [] when the database does not exist or its schema cannot be read.
 */
export async function queryBotNeedsSqlite(dbPath: string, now: number): Promise<BotNeedRow[] | null> {
  if (!existsSync(dbPath)) return []
  let sqlite: { DatabaseSync: new (path: string, options: { readOnly: boolean }) => Raw }
  try {
    sqlite = await import('node:sqlite')
  } catch {
    return null
  }
  let database: Raw
  try {
    database = new sqlite.DatabaseSync(dbPath, { readOnly: true })
  } catch {
    return []
  }
  try {
    const rows = database.prepare(QUERY_NEEDS_YOU).all(now)
    return Array.isArray(rows) ? rows.map(normalizeRow).filter((r): r is BotNeedRow => r !== null) : []
  } catch {
    return []
  } finally {
    try {
      database.close()
    } catch {
      // ignore close errors on read-only handle
    }
  }
}

/** Builds a safe SQL query with a numeric timestamp literal for the sqlite3 CLI fallback. */
export function botNeedsCliSql(now: number): string {
  const ts = Number.isFinite(now) ? Math.floor(now) : 0
  return QUERY_NEEDS_YOU.replace('?', String(ts)).replace(/\s+/g, ' ').trim()
}

/** Parses `sqlite3 -readonly -json` output into normalized rows. */
export function parseBotNeedsJson(json: string): BotNeedRow[] {
  if (!json.trim()) return []
  try {
    const rows = JSON.parse(json)
    return Array.isArray(rows) ? rows.map(normalizeRow).filter((r): r is BotNeedRow => r !== null) : []
  } catch {
    return []
  }
}

/** Extracts the human-readable Markdown reason from a question_event's JSON data, falling back to description. */
export function botNeedReason(questionData: string | null, description: string | null): string | null {
  if (questionData) {
    try {
      const parsed = JSON.parse(questionData) as { text?: unknown; ask?: { context?: unknown } }
      const text = toStringOrNull(parsed?.text) ?? toStringOrNull(parsed?.ask?.context)
      if (text) return text
    } catch {
      // fall through to raw or description
    }
  }
  return description
}

/** Converts bot `needs_you` rows into panel WaitingItems, applying the same text/key/url caps as messages. */
export function botWaitingItems(
  rows: BotNeedRow[],
  botNames: Map<string, string>,
  limits: { clip: (text: string, max: number) => string; maxKey: number; maxText: number; maxUrl: number }
): WaitingItem[] {
  return rows.map((row): WaitingItem => {
    const knownName = botNames.get(row.ownerBotId) ?? ''
    const repo = knownName || 'Orca Bot'
    const rawKey = row.number > 0 ? `#${row.number} ${row.title}` : row.title
    const rawReason = botNeedReason(row.questionData, row.description)
    const url = row.url !== null && row.url.length <= limits.maxUrl ? row.url : null
    return {
      path: `bot:${row.uid}`,
      key: limits.clip(rawKey, limits.maxKey),
      repo,
      reason: rawReason !== null ? limits.clip(rawReason, limits.maxText) : null,
      since: row.questionAt ?? (row.lastActivityAt > 0 ? row.lastActivityAt : null),
      url,
      terminal: null,
      resumed: false,
      bot: {
        name: knownName,
        chatId: row.chatId,
        itemUid: row.uid
      }
    }
  })
}
