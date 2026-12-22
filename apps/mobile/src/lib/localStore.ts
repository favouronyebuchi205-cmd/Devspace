import * as SQLite from "expo-sqlite";
import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";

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
let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;
const DATABASE_KEY_NAME = "sabi_sqlcipher_key";

export async function getDatabase() {
  if (database) return database;
  if (databasePromise) return databasePromise;

  databasePromise = (async () => {
    let key = await SecureStore.getItemAsync(DATABASE_KEY_NAME);
    if (!key) {
      key = Crypto.randomUUID() + Crypto.randomUUID();
      await SecureStore.setItemAsync(DATABASE_KEY_NAME, key, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    }

    const opened = await SQLite.openDatabaseAsync("sabi.db");
    let cipher: {cipher_version:string} | null = null;
    try {
      cipher = await opened.getFirstAsync<{cipher_version:string}>("PRAGMA cipher_version");
    } catch (error) {
      await opened.closeAsync().catch(() => {});
      throw new Error("Encrypted local storage is unavailable in this build. Rebuild SABI with SQLCipher enabled. " + String(error));
    }
    if (!cipher?.cipher_version) {
      await opened.closeAsync();
      throw new Error("Encrypted local storage is unavailable in this build. Rebuild SABI with SQLCipher enabled; do not use an unencrypted database.");
    }

    try {
      // SQLCipher requires the key before the first database read (including sqlite_master).
      await opened.execAsync("PRAGMA key = '" + key + "'; PRAGMA cipher_memory_security = ON;");
      await opened.getFirstAsync<{count:number}>("SELECT COUNT(*) AS count FROM sqlite_master");
      await opened.execAsync(
        "PRAGMA journal_mode = WAL;" +
        "PRAGMA foreign_keys = ON;" +
        "CREATE TABLE IF NOT EXISTS conversations (" +
        "id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);" +
        "CREATE TABLE IF NOT EXISTS messages (" +
        "id TEXT PRIMARY KEY NOT NULL, conversation_id TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('user','assistant'))," +
        "content TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'offline', created_at TEXT NOT NULL, attachment_uri TEXT," +
        "FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE);" +
        "CREATE INDEX IF NOT EXISTS messages_conversation_created ON messages(conversation_id, created_at);" +
        "CREATE TABLE IF NOT EXISTS sandbox_workspaces (" +
        "id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);" +
        "CREATE TABLE IF NOT EXISTS sandbox_files (" +
        "id TEXT PRIMARY KEY NOT NULL, workspace_id TEXT NOT NULL, path TEXT NOT NULL, content TEXT NOT NULL DEFAULT ''," +
        "created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(workspace_id,path)," +
        "FOREIGN KEY(workspace_id) REFERENCES sandbox_workspaces(id) ON DELETE CASCADE);" +
        "CREATE INDEX IF NOT EXISTS sandbox_files_workspace_updated ON sandbox_files(workspace_id,updated_at);" +
        "CREATE TABLE IF NOT EXISTS sandbox_checkpoints (" +
        "id TEXT PRIMARY KEY NOT NULL, file_id TEXT NOT NULL, workspace_id TEXT NOT NULL, file_path TEXT NOT NULL, content TEXT NOT NULL," +
        "created_at TEXT NOT NULL, FOREIGN KEY(file_id) REFERENCES sandbox_files(id) ON DELETE CASCADE," +
        "FOREIGN KEY(workspace_id) REFERENCES sandbox_workspaces(id) ON DELETE CASCADE);" +
        "CREATE INDEX IF NOT EXISTS sandbox_checkpoints_file_created ON sandbox_checkpoints(file_id,created_at DESC);" +
        "CREATE TABLE IF NOT EXISTS sandbox_features (" +
        "id TEXT PRIMARY KEY NOT NULL, workspace_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT ''," +
        "manifest_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','tested','available','active','disabled'))," +
        "created_at TEXT NOT NULL, updated_at TEXT NOT NULL," +
        "FOREIGN KEY(workspace_id) REFERENCES sandbox_workspaces(id) ON DELETE CASCADE);" +
        "CREATE INDEX IF NOT EXISTS sandbox_features_workspace_status ON sandbox_features(workspace_id,status);" +
        "CREATE TABLE IF NOT EXISTS local_memories (" +
        "id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);" +
        "CREATE INDEX IF NOT EXISTS local_memories_updated ON local_memories(updated_at DESC);" +
        "CREATE TABLE IF NOT EXISTS capability_requests (" +
        "id TEXT PRIMARY KEY NOT NULL, capability_key TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL," +
        "example_request TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','building','ready','declined','disabled','promotion_requested','promoted'))," +
        "sandbox_feature_id TEXT, user_feedback TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);" +
        "CREATE INDEX IF NOT EXISTS capability_requests_status_updated ON capability_requests(status,updated_at DESC);"
      );
      const columns = await opened.getAllAsync<{name:string}>("PRAGMA table_info(messages)");
      if (!columns.some((column) => column.name === "attachment_uri")) {
        await opened.execAsync("ALTER TABLE messages ADD COLUMN attachment_uri TEXT");
      }
      database = opened;
      return opened;
    } catch (error) {
      await opened.closeAsync().catch(() => {});
      throw new Error("SABI could not unlock its encrypted local history. The secure database key may be unavailable or the database may be damaged. " + String(error));
    }
  })();

  try {
    return await databasePromise;
  } catch (error) {
    databasePromise = null;
    throw error;
  }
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
  let selectedId = "";
  await db.withTransactionAsync(async () => {
    const latest = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM conversations ORDER BY updated_at DESC,id DESC LIMIT 1",
    );
    if (latest?.id) {
      selectedId = latest.id;
      return;
    }
    selectedId = createId();
    const now = new Date().toISOString();
    await db.runAsync(
      "INSERT INTO conversations (id,title,created_at,updated_at) VALUES (?,?,?,?)",
      selectedId, "New conversation", now, now,
    );
  });
  if (!selectedId) throw new Error("SABI couldn't create a local conversation.");
  return selectedId;
}

export async function createConversation(id: string, title = "New conversation") {
  await ensureConversation(id, title);
  return id;
}

export async function listConversations() {
  const db = await getDatabase();
  return db.getAllAsync<any>(
    "SELECT c.id,c.title,c.created_at,c.updated_at,(SELECT content FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS preview FROM conversations c ORDER BY c.updated_at DESC,c.id DESC",
  );
}

export async function searchConversations(query: string) {
  const db = await getDatabase();
  const term = query.trim().slice(0, 120);
  if (!term) return listConversations();
  return db.getAllAsync<any>(
    "SELECT c.id,c.title,c.created_at,c.updated_at," +
    "(SELECT content FROM messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS preview " +
    "FROM conversations c WHERE instr(lower(c.title),lower(?))>0 OR EXISTS (" +
    "SELECT 1 FROM messages match_message WHERE match_message.conversation_id=c.id AND instr(lower(match_message.content),lower(?))>0" +
    ") ORDER BY c.updated_at DESC,c.id DESC LIMIT 200",
    term, term,
  );
}

export type LocalMemory = { id: string; title: string; content: string; created_at: string; updated_at: string };

export async function listLocalMemories(): Promise<LocalMemory[]> {
  const db = await getDatabase();
  return db.getAllAsync<LocalMemory>(
    "SELECT id,title,content,created_at,updated_at FROM local_memories ORDER BY updated_at DESC LIMIT 100",
  );
}

export async function saveLocalMemory(title: string, content: string) {
  const safeTitle = title.trim().slice(0, 80);
  const safeContent = content.trim().slice(0, 2000);
  if (!safeTitle) throw new Error("Enter a title for this memory.");
  if (!safeContent) throw new Error("Enter something for SABI to remember.");
  const db = await getDatabase();
  const id = Crypto.randomUUID();
  const now = new Date().toISOString();
  await db.runAsync(
    "INSERT INTO local_memories (id,title,content,created_at,updated_at) VALUES (?,?,?,?,?)",
    id, safeTitle, safeContent, now, now,
  );
  return id;
}

export async function deleteLocalMemory(id: string) {
  const db = await getDatabase();
  await db.runAsync("DELETE FROM local_memories WHERE id=?", id);
}

export async function getLocalMemoryContext() {
  const memories = await listLocalMemories();
  return memories.slice(0, 20).map((item) => item.title + ": " + item.content).join("\n").slice(0, 6000);
}

export async function saveMessage(message: ChatMessage) {
  if (!message.id.trim() || !message.conversationId.trim()) {
    throw new Error("A message and conversation ID are required.");
  }
  if (typeof message.content !== "string" || !message.content.trim()) {
    throw new Error("A message cannot be empty.");
  }
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    const conversation = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM conversations WHERE id=?",
      message.conversationId,
    );
    if (!conversation) {
      throw new Error("This conversation no longer exists. Start a new conversation and try again.");
    }
    await db.runAsync(
      "INSERT INTO messages (id,conversation_id,role,content,mode,created_at,attachment_uri) VALUES (?,?,?,?,?,?,?) " +
      "ON CONFLICT(id) DO UPDATE SET conversation_id=excluded.conversation_id,role=excluded.role," +
      "content=excluded.content,mode=excluded.mode,created_at=excluded.created_at,attachment_uri=excluded.attachment_uri",
      message.id, message.conversationId, message.role, message.content, message.mode,
      message.createdAt, message.attachmentUri ?? null,
    );
    await db.runAsync(
      "UPDATE conversations SET updated_at=MAX(updated_at,?) WHERE id=?",
      message.createdAt, message.conversationId,
    );
    const firstUser = await db.getFirstAsync<{ content: string }>(
      "SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at ASC,id ASC LIMIT 1",
      message.conversationId,
    );
    if (firstUser?.content?.trim()) {
      const title = firstUser.content.trim().replace(/\s+/g, " ").slice(0, 48);
      await db.runAsync("UPDATE conversations SET title=? WHERE id=?", title, message.conversationId);
    }
  });
}

export async function loadMessages(conversationId: string): Promise<ChatMessage[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    "SELECT id,conversation_id,role,content,mode,created_at,attachment_uri FROM messages WHERE conversation_id=? ORDER BY created_at ASC,id ASC",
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
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM messages WHERE conversation_id=?", id);
    await db.runAsync("DELETE FROM conversations WHERE id=?", id);
  });
}

export async function clearLocalHistory() {
  const db = await getDatabase();
  const screenshotCache = FileSystem.cacheDirectory ? FileSystem.cacheDirectory + "sabi-screens/" : null;
  if (screenshotCache) {
    await FileSystem.deleteAsync(screenshotCache, { idempotent: true }).catch(() => {});
  }
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM messages");
    await db.runAsync("DELETE FROM conversations");
  });
}
