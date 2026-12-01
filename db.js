const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'sahab.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'model')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_messages_conversation
    ON messages(conversation_id, id);
`);

/**
 * List all saved conversations ordered by most recently updated.
 */
function listConversations() {
  const stmt = db.prepare(`
    SELECT
      c.id,
      c.title,
      c.created_at,
      c.updated_at,
      COUNT(m.id) AS message_count
    FROM conversations c
    LEFT JOIN messages m ON m.conversation_id = c.id
    GROUP BY c.id
    ORDER BY c.updated_at DESC, c.rowid DESC
  `);
  return stmt.all();
}

/**
 * Get a single conversation and all its messages in chronological order.
 */
function getConversation(id) {
  const conv = db
    .prepare('SELECT id, title, created_at, updated_at FROM conversations WHERE id = ?')
    .get(id);
  if (!conv) return null;

  const messages = db
    .prepare('SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY id ASC')
    .all(id);

  return { ...conv, messages };
}

/**
 * Ensure a conversation exists and append a message atomically.
 */
function addMessage(conversationId, role, content, titleHint = 'محادثة جديدة') {
  const now = new Date().toISOString();
  const safeTitle = String(titleHint || 'محادثة جديدة').trim().slice(0, 80) || 'محادثة جديدة';

  db.exec('BEGIN');
  try {
    const existing = db
      .prepare('SELECT id, title FROM conversations WHERE id = ?')
      .get(conversationId);

    if (!existing) {
      db.prepare(
        'INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)'
      ).run(conversationId, safeTitle, now, now);
    } else {
      const nextTitle = existing.title === 'محادثة جديدة' && safeTitle !== 'محادثة جديدة'
        ? safeTitle
        : existing.title;
      db.prepare(
        'UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?'
      ).run(nextTitle, now, conversationId);
    }

    const info = db
      .prepare('INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)')
      .run(conversationId, role, content, now);

    db.exec('COMMIT');
    return {
      id: Number(info.lastInsertRowid),
      conversation_id: conversationId,
      role,
      content,
      created_at: now,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Delete a conversation and all its messages (via ON DELETE CASCADE).
 */
function deleteConversation(id) {
  const result = db.prepare('DELETE FROM conversations WHERE id = ?').run(id);
  return result.changes > 0;
}

module.exports = {
  DB_PATH,
  listConversations,
  getConversation,
  addMessage,
  deleteConversation,
};
