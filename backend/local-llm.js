// Local GGUF inference via node-llama-cpp (OPTIONAL native dependency).
// If node-llama-cpp is not installed, local models fail gracefully with a clear message.
const path = require('path');
const { modelsDir } = require('./models');

let llamaModule = null;
let llamaUnavailable = false;
const cache = new Map(); // ggufFile -> { model, context, session }

async function getLlama() {
  if (llamaUnavailable) throw new Error(LLAMA_HINT);
  if (!llamaModule) {
    try {
      llamaModule = await import('node-llama-cpp');
    } catch (e) {
      llamaUnavailable = true;
      throw new Error(LLAMA_HINT);
    }
  }
  return llamaModule;
}

const LLAMA_HINT =
  'Local GGUF support requires the optional "node-llama-cpp" package, which needs C++ build tools. ' +
  'Install Visual Studio Build Tools ("Desktop development with C++") then run: npm install node-llama-cpp. ' +
  'Until then, use an OpenRouter model.';

async function loadModel(ggufFile) {
  if (cache.has(ggufFile)) return cache.get(ggufFile);
  const { getLlama: init, LlamaChatSession } = await getLlama();
  const llama = await init();
  const model = await llama.loadModel({ modelPath: path.join(modelsDir(), ggufFile) });
  const context = await model.createContext();
  const session = new LlamaChatSession({ contextSequence: context.getSequence() });
  const entry = { model, context, session };
  cache.set(ggufFile, entry);
  return entry;
}

async function streamChat({ ggufFile, messages, onToken }) {
  const { session } = await loadModel(ggufFile);
  const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
  const lastUser = [...messages].reverse().find(m => m.role === 'user');
  const prompt = lastUser ? lastUser.content : '';

  let full = '';
  await session.prompt(prompt, {
    systemPrompt: system || undefined,
    onTextChunk(chunk) { full += chunk; onToken(chunk); }
  });
  return full;
}

module.exports = { streamChat };
