import * as SQLite from "expo-sqlite";
import * as FileSystem from "expo-file-system/legacy";

export type ChatMessage = {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  mode: "offline" | "online";
  attachmentUri?: string | null;
};

let database: SQLite.SQLiteDatabase | null = null;

export async function getDatabase() {
  if (database) return database;
  database = await SQLite.openDatabaseAsync("sabi.db");
  await database.execAsync(
    "PRAGMA journal_mode = WAL;" +
    "PRAGMA foreign_keys = ON;" +
    "CREATE TABLE IF NOT EXISTS conversations (" +
    "id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);" +
    "CREATE TABLE IF NOT EXISTS messages (" +
    "id TEXT PRIMARY KEY NOT NULL, conversation_id TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('user','assistant'))," +
    "content TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'offline', created_at TEXT NOT NULL, attachment_uri TEXT," +
    "FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE);" +
    "CREATE INDEX IF NOT EXISTS messages_conversation_created ON messages(conversation_id, created_at);"
  );
  const columns = await database.getAllAsync<{name:string}>("PRAGMA table_info(messages)");
  if (!columns.some((column) => column.name === "attachment_uri")) {
    await database.execAsync("ALTER TABLE messages ADD COLUMN attachment_uri TEXT");
  }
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

export async function getOrCreateLatestConversation(createId: () => string) {
  const db = await getDatabase();
  const latest = await db.getFirstAsync<any>("SELECT id FROM conversations ORDER BY updated_at DESC LIMIT 1");
  if (latest?.id) return String(latest.id);
  const id = createId();
  await ensureConversation(id);
  return id;
}

export async function createConversation(id: string, title = "New conversation") {
  await ensureConversation(id, title);
  return id;
}

export async function listConversations() {
  const db = await getDatabase();
  return db.getAllAsync<any>(
    "SELECT c.id,c.title,c.created_at,c.updated_at,(SELECT content FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC LIMIT 1) AS preview FROM conversations c ORDER BY c.updated_at DESC",
  );
}

export async function saveMessage(message: ChatMessage) {
  const db = await getDatabase();
  await db.runAsync(
    "INSERT OR REPLACE INTO messages (id,conversation_id,role,content,mode,created_at,attachment_uri) VALUES (?,?,?,?,?,?,?)",
    message.id, message.conversationId, message.role, message.content, message.mode,
    message.createdAt, message.attachmentUri ?? null,
  );
  await db.runAsync("UPDATE conversations SET updated_at=? WHERE id=?", message.createdAt, message.conversationId);
  const firstUser = await db.getFirstAsync<any>(
    "SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at ASC LIMIT 1",
    message.conversationId,
  );
  if (firstUser?.content) {
    await db.runAsync("UPDATE conversations SET title=? WHERE id=?", String(firstUser.content).slice(0, 48), message.conversationId);
  }
}

export async function loadMessages(conversationId: string): Promise<ChatMessage[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    "SELECT id,conversation_id,role,content,mode,created_at,attachment_uri FROM messages WHERE conversation_id=? ORDER BY created_at ASC",
    conversationId,
  );
  return rows.map((row) => ({
    id: row.id, conversationId: row.conversation_id, role: row.role,
    content: row.content, mode: row.mode, createdAt: row.created_at,
    attachmentUri: row.attachment_uri ?? null,
  }));
}

export async function deleteConversation(id: string) {
  const db = await getDatabase();
  await db.runAsync("DELETE FROM messages WHERE conversation_id=?", id);
  await db.runAsync("DELETE FROM conversations WHERE id=?", id);
}

export async function clearLocalHistory() {
  const db = await getDatabase();
  const attachments = await db.getAllAsync<{attachment_uri:string|null}>(
    "SELECT attachment_uri FROM messages WHERE attachment_uri IS NOT NULL",
  );
  await Promise.all(attachments.map((item) =>
    item.attachment_uri ? FileSystem.deleteAsync(item.attachment_uri, { idempotent: true }).catch(() => {}) : Promise.resolve()
  ));
  await db.runAsync("DELETE FROM messages");
  await db.runAsync("DELETE FROM conversations");
}
