// Long-term memory: builds compact context from prior chat summaries without
// dumping entire histories into the model (keeps token usage low).
const store = require('./store');

// Summarize a finished exchange into one short line and persist it.
function remember(userId, chatId, userMsg, aiMsg) {
  const snippet = (userMsg || '').replace(/\s+/g, ' ').slice(0, 140);
  const reply = (aiMsg || '').replace(/\s+/g, ' ').slice(0, 140);
  store.addMemory(userId, chatId, `User asked: "${snippet}" -> Assistant: "${reply}"`);
}

// Returns a system message string with the most relevant recent memories.
function buildMemoryContext(userId) {
  const mem = store.recentMemory(userId, 8);
  if (!mem.length) return '';
  const lines = mem.map(m => '- ' + m.summary).join('\n');
  return `Relevant long-term memory about this user (use only if helpful):\n${lines}`;
}

// Assemble messages for the model: memory + recent turns (capped) + new prompt.
function assembleMessages(userId, chatId, newUserContent, systemBase) {
  const history = store.listMessages(chatId);
  const recent = history.slice(-10); // cap context window usage
  const messages = [];
  const memCtx = buildMemoryContext(userId);
  const system = [systemBase, memCtx].filter(Boolean).join('\n\n');
  if (system) messages.push({ role: 'system', content: system });
  for (const m of recent) messages.push({ role: m.role, content: m.content });
  messages.push({ role: 'user', content: newUserContent });
  return messages;
}

module.exports = { remember, buildMemoryContext, assembleMessages };
