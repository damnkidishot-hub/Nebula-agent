// Reads the /models folder. Each model = a .json descriptor (and optional .gguf weight).
// The JSON file name is the model's display name.
const fs = require('fs');
const path = require('path');

const MODELS_DIR = path.join(__dirname, '..', 'models');
if (!fs.existsSync(MODELS_DIR)) fs.mkdirSync(MODELS_DIR, { recursive: true });

function listModels() {
  const files = fs.readdirSync(MODELS_DIR).filter(f => f.toLowerCase().endsWith('.json'));
  const models = [];
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(MODELS_DIR, file), 'utf8');
      const data = JSON.parse(raw);
      const name = path.basename(file, '.json');
      models.push(normalize(name, data));
    } catch (e) {
      // Skip malformed descriptors but keep the rest usable.
      models.push({ name: path.basename(file, '.json'), error: 'Invalid JSON: ' + e.message });
    }
  }
  return models;
}

// Default OpenAI-compatible base URLs per provider.
const DEFAULT_BASE = {
  openrouter: 'https://openrouter.ai/api/v1',
  groq: 'https://api.groq.com/openai/v1'
};

// Accept the loose key style described by the user and normalize to camelCase.
function normalize(name, d) {
  const get = (...keys) => {
    for (const k of keys) {
      if (d[k] !== undefined) return d[k];
      const lower = Object.keys(d).find(x => x.toLowerCase() === k.toLowerCase());
      if (lower) return d[lower];
    }
    return undefined;
  };
  const type = (get('Model type', 'type', 'modelType') || 'openrouter').toLowerCase();
  // Use the provider default base url if none provided (or 'none' for local).
  let apiBaseUrl = get('Api-base-url', 'apiBaseUrl');
  if (!apiBaseUrl || apiBaseUrl === 'none') apiBaseUrl = DEFAULT_BASE[type] || DEFAULT_BASE.openrouter;
  return {
    name,
    type,
    api: get('Api', 'api') || null,
    agentSupport: /yes|true/i.test(String(get('Agent-support', 'agentSupport') || 'no')),
    apiBaseUrl,
    model: get('Model', 'model') || ''
  };
}

function getModel(name) {
  return listModels().find(m => m.name === name);
}

function modelsDir() { return MODELS_DIR; }

module.exports = { listModels, getModel, modelsDir };
