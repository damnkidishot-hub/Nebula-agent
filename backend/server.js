// Embedded Express backend. Exposes auth, folders, chats, messages, models,
// settings, and a streaming chat endpoint (normal + agent modes).
const express = require('express');
const cors = require('cors');
const http = require('http');

const auth = require('./auth');
const store = require('./store');
const models = require('./models');
const openrouter = require('./openrouter');
const local = require('./local-llm');
const memory = require('./memory');
const { runAgent } = require('./agent/runner');

function startServer() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '20mb' }));

  // ---- Auth ----
  app.post('/api/register', (req, res) => {
    try {
      const { username, password, displayName } = req.body;
      res.json(auth.register(username, password, displayName));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/login', (req, res) => {
    try {
      const { username, password } = req.body;
      res.json(auth.login(username, password));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // Everything below requires a token.
  app.use('/api', auth.middleware);

  app.get('/api/me', (req, res) => res.json(auth.safe(req.user)));
  app.patch('/api/me', (req, res) => {
    const updated = store.updateUser(req.user.id, {
      display_name: req.body.displayName,
      avatar: req.body.avatar,
      theme: req.body.theme
    });
    res.json(auth.safe(updated));
  });

  // ---- Models ----
  app.get('/api/models', (req, res) => res.json(models.listModels()));

  // ---- Folders ----
  app.get('/api/folders', (req, res) => res.json(store.listFolders(req.user.id)));
  app.post('/api/folders', (req, res) => res.json(store.createFolder(req.user.id, req.body.name || 'New folder')));
  app.delete('/api/folders/:id', (req, res) => { store.deleteFolder(req.user.id, +req.params.id); res.json({ ok: true }); });

  // ---- Chats ----
  app.get('/api/chats', (req, res) => res.json(store.listChats(req.user.id)));
  app.post('/api/chats', (req, res) => res.json(store.createChat(req.user.id, req.body)));
  app.patch('/api/chats/:id', (req, res) => res.json(store.updateChat(req.user.id, +req.params.id, req.body)));
  app.delete('/api/chats/:id', (req, res) => { store.deleteChat(req.user.id, +req.params.id); res.json({ ok: true }); });
  app.get('/api/chats/:id/messages', (req, res) => {
    const chat = store.getChat(req.user.id, +req.params.id);
    if (!chat) return res.status(404).json({ error: 'Not found' });
    res.json(store.listMessages(chat.id));
  });

  // ---- Non-streaming chat (reliable fallback) ----
  // Body: { chatId, content, modelName, mode, apiKey?, workspace? }
  // Returns { content } or { error }. Used by the renderer for maximum reliability.
  app.post('/api/chat/send', async (req, res) => {
    const { chatId, content, modelName, mode, apiKey, workspace } = req.body;
    const chat = store.getChat(req.user.id, +chatId);
    if (!chat) return res.status(404).json({ error: 'Chat not found' });
    const model = models.getModel(modelName);
    if (!model) return res.status(400).json({ error: 'Model not found: ' + modelName });

    store.addMessage(chat.id, 'user', content);
    if (chat.title === 'New chat') store.updateChat(req.user.id, chat.id, { title: content.slice(0, 40) });

    const resolveKey = () => {
      const key = apiKey || model.api;
      if (!key || key === 'none' || /your-.*key/i.test(key)) {
        const provider = model.type === 'groq' ? 'Groq' : 'OpenRouter';
        throw new Error(`No valid API key for this ${provider} model. Open Settings (or the model JSON) and add a valid key.`);
      }
      return key;
    };

    // Plain completion (normal mode + local).
    const complete = async (messages) => {
      if (model.type === 'local') return local.streamChat({ ggufFile: model.model, messages, onToken: () => {} });
      return openrouter.streamChat({ apiKey: resolveKey(), baseUrl: model.apiBaseUrl, model: model.model, messages, onToken: () => {} });
    };

    // Tool-aware completion for the agent loop (native function calling for OpenRouter).
    const callModel = async ({ messages, tools }) => {
      if (model.type === 'local') {
        // Local models: no native tools; return text for the fallback parser.
        const text = await local.streamChat({ ggufFile: model.model, messages, onToken: () => {} });
        return { content: text, toolCalls: [] };
      }
      return openrouter.chat({ apiKey: resolveKey(), baseUrl: model.apiBaseUrl, model: model.model, messages, tools });
    };

    try {
      let reply;
      const toolLog = [];
      if (mode === 'agent' && model.agentSupport) {
        reply = await runAgent({
          callModel, userPrompt: content, workspace: workspace || process.cwd(),
          onEvent: (ev) => { if (ev.type !== 'final') toolLog.push(ev); }
        });
      } else {
        const messages = memory.assembleMessages(req.user.id, chat.id, content,
          'You are Nebula, a helpful AI coding assistant. Use markdown and fenced code blocks.');
        reply = await complete(messages);
      }
      store.addMessage(chat.id, 'assistant', reply);
      memory.remember(req.user.id, chat.id, content, reply);
      res.json({ content: reply, tools: toolLog });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ---- Streaming chat (SSE) ----
  // Body: { chatId, content, modelName, mode, apiKey?, workspace? }
  app.post('/api/chat/stream', async (req, res) => {
    const { chatId, content, modelName, mode, apiKey, workspace } = req.body;
    const chat = store.getChat(req.user.id, +chatId);
    if (!chat) return res.status(404).json({ error: 'Chat not found' });

    const model = models.getModel(modelName);
    if (!model) return res.status(400).json({ error: 'Model not found' });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    });
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    // Persist user message + auto-title on first message.
    store.addMessage(chat.id, 'user', content);
    if (chat.title === 'New chat') {
      store.updateChat(req.user.id, chat.id, { title: content.slice(0, 40) });
    }

    // Provider-agnostic completion used by both modes.
    const completeStream = async (messages, onToken) => {
      if (model.type === 'local') {
        return local.streamChat({ ggufFile: model.model, messages, onToken });
      }
      return openrouter.streamChat({
        apiKey: apiKey || model.api,
        baseUrl: model.apiBaseUrl,
        model: model.model,
        messages,
        onToken
      });
    };

    try {
      let fullReply = '';

      if (mode === 'agent' && model.agentSupport) {
        // Non-streamed completion wrapper for the agent loop.
        const complete = (messages) => completeStream(messages, () => {});
        fullReply = await runAgent({
          complete,
          userPrompt: content,
          workspace: workspace || process.cwd(),
          onEvent: (ev) => send(ev.type, ev)
        });
      } else {
        const messages = memory.assembleMessages(
          req.user.id, chat.id, content,
          'You are Nebula, a helpful AI coding assistant. Use markdown and fenced code blocks.'
        );
        fullReply = await completeStream(messages, (tok) => send('token', { token: tok }));
      }

      store.addMessage(chat.id, 'assistant', fullReply);
      memory.remember(req.user.id, chat.id, content, fullReply);
      send('done', { content: fullReply });
    } catch (e) {
      send('error', { error: e.message });
    } finally {
      res.end();
    }
  });

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      resolve({ port: server.address().port, server });
    });
  });
}

module.exports = { startServer };
