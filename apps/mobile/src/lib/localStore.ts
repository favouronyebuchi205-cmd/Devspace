import * as SQLite from "expo-sqlite";

export type ChatMessage = {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  mode: "offline" | "online";
};

let database: SQLite.SQLiteDatabase | null = null;

export async function getDatabase() {
  if (database) return database;
  database = await SQLite.openDatabaseAsync("sabi.db");
  await database.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY NOT NULL,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user','assistant')),
      content TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'offline',
      created_at TEXT NOT NULL,
      FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS messages_conversation_created
      ON messages(conversation_id, created_at);
  `);
  return database;
}

export async function ensureConversation(id: string, title = "New conversation") {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync(
    "INSERT OR IGNORE INTO conversations (id,title,created_at,updated_at) VALUES (?,?,?,?)",
    id, title, now, now,
  );
}

export async function saveMessage(message: ChatMessage) {
  const db = await getDatabase();
  await db.runAsync(
    "INSERT OR REPLACE INTO messages (id,conversation_id,role,content,mode,created_at) VALUES (?,?,?,?,?,?)",
    message.id, message.conversationId, message.role, message.content, message.mode, message.createdAt,
  );
  await db.runAsync("UPDATE conversations SET updated_at=? WHERE id=?", message.createdAt, message.conversationId);
}

export async function loadMessages(conversationId: string): Promise<ChatMessage[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    "SELECT id,conversation_id,role,content,mode,created_at FROM messages WHERE conversation_id=? ORDER BY created_at ASC",
    conversationId,
  );
  return rows.map((row) => ({
    id: row.id, conversationId: row.conversation_id, role: row.role,
    content: row.content, mode: row.mode, createdAt: row.created_at,
  }));
}

export async function listConversations() {
  const db = await getDatabase();
  return db.getAllAsync<any>("SELECT * FROM conversations ORDER BY updated_at DESC");
}

export async function deleteConversation(id: string) {
  const db = await getDatabase();
  await db.runAsync("DELETE FROM messages WHERE conversation_id=?", id);
  await db.runAsync("DELETE FROM conversations WHERE id=?", id);
}
