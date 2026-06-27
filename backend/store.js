// Pure-JS persistence (no native modules). Stores everything in data/nebula.json.
// Drop-in replacement for the previous SQLite store: same public API.
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'nebula.json');

const defaultDb = { users: [], folders: [], chats: [], messages: [], memory: [], seq: {} };
let data = defaultDb;

function load() {
  try {
    if (fs.existsSync(DB_FILE)) {
      data = Object.assign({}, defaultDb, JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
    }
  } catch (_) { data = JSON.parse(JSON.stringify(defaultDb)); }
}
load();

let writeTimer = null;
function save() {
  // Debounced write to avoid thrashing the disk during streaming.
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    fs.writeFileSync(DB_FILE, JSON.stringify(data));
  }, 50);
}

function nextId(table) {
  data.seq[table] = (data.seq[table] || 0) + 1;
  return data.seq[table];
}

module.exports = {
  // ---- Users ----
  createUser(username, displayName, hash) {
    const user = {
      id: nextId('users'), username, display_name: displayName || username,
      avatar: '', password_hash: hash, theme: 'dark', created_at: Date.now()
    };
    data.users.push(user); save();
    return user;
  },
  getUserByName(username) { return data.users.find(u => u.username === username); },
  getUserById(id) { return data.users.find(u => u.id === id); },
  updateUser(id, fields) {
    const u = this.getUserById(id);
    if (!u) return null;
    for (const k of ['display_name', 'avatar', 'theme']) {
      if (fields[k] !== undefined) u[k] = fields[k];
    }
    save(); return u;
  },
  // ---- Folders ----
  createFolder(userId, name) {
    const f = { id: nextId('folders'), user_id: userId, name, created_at: Date.now() };
    data.folders.push(f); save(); return f;
  },
  listFolders(userId) {
    return data.folders.filter(f => f.user_id === userId).sort((a, b) => b.created_at - a.created_at);
  },
  deleteFolder(userId, id) {
    data.chats.forEach(c => { if (c.folder_id === id && c.user_id === userId) c.folder_id = null; });
    data.folders = data.folders.filter(f => !(f.id === id && f.user_id === userId));
    save();
  },
  // ---- Chats ----
  createChat(userId, { title, model, mode, folderId }) {
    const now = Date.now();
    const c = {
      id: nextId('chats'), user_id: userId, folder_id: folderId || null,
      title: title || 'New chat', model: model || '', mode: mode || 'normal',
      created_at: now, updated_at: now
    };
    data.chats.push(c); save(); return c;
  },
  listChats(userId) {
    return data.chats.filter(c => c.user_id === userId).sort((a, b) => b.updated_at - a.updated_at);
  },
  getChat(userId, id) {
    return data.chats.find(c => c.id === id && c.user_id === userId);
  },
  updateChat(userId, id, fields) {
    const c = this.getChat(userId, id);
    if (!c) return null;
    for (const k of ['title', 'model', 'mode', 'folder_id']) {
      if (fields[k] !== undefined) c[k] = fields[k];
    }
    c.updated_at = Date.now(); save(); return c;
  },
  deleteChat(userId, id) {
    data.messages = data.messages.filter(m => m.chat_id !== id);
    data.chats = data.chats.filter(c => !(c.id === id && c.user_id === userId));
    save();
  },
  // ---- Messages ----
  addMessage(chatId, role, content) {
    const m = { id: nextId('messages'), chat_id: chatId, role, content, created_at: Date.now() };
    data.messages.push(m);
    const c = data.chats.find(x => x.id === chatId);
    if (c) c.updated_at = Date.now();
    save(); return m;
  },
  listMessages(chatId) {
    return data.messages.filter(m => m.chat_id === chatId).sort((a, b) => a.created_at - b.created_at);
  },
  // ---- Memory ----
  addMemory(userId, chatId, summary) {
    data.memory.push({ id: nextId('memory'), user_id: userId, chat_id: chatId, summary, created_at: Date.now() });
    save();
  },
  recentMemory(userId, limit = 8) {
    return data.memory.filter(m => m.user_id === userId)
      .sort((a, b) => b.created_at - a.created_at).slice(0, limit);
  }
};
