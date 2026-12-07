// Tests for reading Orca bot "Needs you" items from bot-items.sqlite and mapping them to WaitingItem.
import { assert, test } from 'orca/testing'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { botNeedReason, botNeedsCliSql, botWaitingItems, parseBotNeedsJson, queryBotNeedsSqlite } from './bots'

async function createBotItemsDb(dir: string, now: number): Promise<string> {
  const dbPath = join(dir, 'bot-items.sqlite')
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(dbPath)
  try {
    db.exec(`
      CREATE TABLE items (
        uid TEXT PRIMARY KEY,
        number INTEGER NOT NULL UNIQUE,
        owner_bot_id TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        source TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL,
        question_event INTEGER,
        last_activity_at INTEGER NOT NULL,
        snoozed_until INTEGER
      );
      CREATE TABLE item_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_uid TEXT NOT NULL,
        kind TEXT NOT NULL,
        actor TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE item_links (
        item_uid TEXT NOT NULL,
        kind TEXT NOT NULL,
        ref TEXT NOT NULL,
        added_event INTEGER NOT NULL,
        PRIMARY KEY (item_uid, kind, ref)
      );
    `)
    db.prepare(
      `INSERT INTO item_events (id, item_uid, kind, actor, data, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(11, 'u-open', 'commented', '{"kind":"bot"}', JSON.stringify({ text: 'Pick **A** or **B**?' }), now - 30_000)
    db.prepare(
      `INSERT INTO item_events (id, item_uid, kind, actor, data, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(12, 'u-past-snooze', 'commented', '{"kind":"bot"}', JSON.stringify({ ask: { context: 'Snooze elapsed' } }), now - 120_000)

    const insertItem = db.prepare(
      `INSERT INTO items (uid, number, owner_bot_id, chat_id, source, title, description, status, question_event, last_activity_at, snoozed_until)
       VALUES (?, ?, ?, ?, '{}', ?, ?, ?, ?, ?, ?)`
    )
    insertItem.run('u-open', 4, 'bot-1', 'chat-1', 'MD-18966 decision', 'fallback desc', 'needs_you', 11, now - 20_000, null)
    insertItem.run('u-past-snooze', 5, 'bot-2', 'chat-2', 'Past snooze item', 'desc 2', 'needs_you', 12, now - 100_000, now - 1_000)
    insertItem.run('u-snoozed', 6, 'bot-1', 'chat-3', 'Future snooze item', 'desc 3', 'needs_you', null, now - 10_000, now + 60_000)
    insertItem.run('u-working', 7, 'bot-1', 'chat-4', 'Working item', 'desc 4', 'working', null, now - 5_000, null)
    insertItem.run('u-no-event', 8, 'bot-missing', 'chat-5', 'Fallback desc item', 'Only description here', 'needs_you', null, now - 50_000, null)

    db.prepare(`INSERT INTO item_links (item_uid, kind, ref, added_event) VALUES (?, ?, ?, ?)`).run(
      'u-open',
      'url',
      'https://wonder.atlassian.net/browse/MD-18966',
      1
    )
  } finally {
    db.close()
  }
  return dbPath
}

test('queryBotNeedsSqlite reads active and unsnoozed needs_you items with question text and url', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-inbox-bots-'))
  const now = 1_800_000_000_000
  const dbPath = await createBotItemsDb(dir, now)

  const rows = await queryBotNeedsSqlite(dbPath, now)
  assert.ok(rows !== null)
  assert.deepEqual(
    rows.map((r) => [r.uid, r.number, r.ownerBotId, r.url]),
    [
      ['u-open', 4, 'bot-1', 'https://wonder.atlassian.net/browse/MD-18966'],
      ['u-no-event', 8, 'bot-missing', null],
      ['u-past-snooze', 5, 'bot-2', null]
    ]
  )

  const items = botWaitingItems(rows, new Map([['bot-1', 'Felix CT'], ['bot-2', 'Requirement Analyst']]), {
    clip: (s, n) => (s.length <= n ? s : `${s.slice(0, n)}…`),
    maxKey: 200,
    maxText: 4000,
    maxUrl: 8192
  })
  assert.deepEqual(items, [
    {
      path: 'bot:u-open',
      key: '#4 MD-18966 decision',
      repo: 'Felix CT',
      reason: 'Pick **A** or **B**?',
      since: now - 30_000,
      url: 'https://wonder.atlassian.net/browse/MD-18966',
      terminal: null,
      resumed: false,
      bot: { name: 'Felix CT', chatId: 'chat-1', itemUid: 'u-open' }
    },
    {
      path: 'bot:u-no-event',
      key: '#8 Fallback desc item',
      repo: 'Orca Bot',
      reason: 'Only description here',
      since: now - 50_000,
      url: null,
      terminal: null,
      resumed: false,
      bot: { name: '', chatId: 'chat-5', itemUid: 'u-no-event' }
    },
    {
      path: 'bot:u-past-snooze',
      key: '#5 Past snooze item',
      repo: 'Requirement Analyst',
      reason: 'Snooze elapsed',
      since: now - 120_000,
      url: null,
      terminal: null,
      resumed: false,
      bot: { name: 'Requirement Analyst', chatId: 'chat-2', itemUid: 'u-past-snooze' }
    }
  ])
})

test('missing database degrades to empty list and helper parsers handle malformed inputs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-inbox-bots-missing-'))
  assert.deepEqual(await queryBotNeedsSqlite(join(dir, 'nope.sqlite'), Date.now()), [])
  assert.equal(botNeedReason('not json', 'fallback'), 'fallback')
  assert.equal(botNeedReason(JSON.stringify({ text: '  ' }), 'fallback'), 'fallback')
  assert.deepEqual(parseBotNeedsJson(''), [])
  assert.deepEqual(parseBotNeedsJson('invalid'), [])
  assert.match(botNeedsCliSql(12345.9), /snoozed_until <= 12345/)
})
