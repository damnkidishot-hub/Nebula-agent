// OpenRouter client (OpenAI-compatible). Supports:
//  - streamChat(): token streaming for normal chat
//  - chat(): non-streaming completion, optionally with native function/tool calling
const fetch = require('node-fetch');

function endpoint(baseUrl) {
  return (baseUrl || 'https://openrouter.ai/api/v1').replace(/\/$/, '') + '/chat/completions';
}
function authHeaders(apiKey) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    'HTTP-Referer': 'https://nebula-ai-code.local',
    'X-Title': 'Nebula AI Code'
  };
}

// Token streaming (SSE) for normal chat.
async function streamChat({ apiKey, baseUrl, model, messages, onToken, signal }) {
  const res = await fetch(endpoint(baseUrl), {
    method: 'POST', signal, headers: authHeaders(apiKey),
    body: JSON.stringify({ model, messages, stream: true })
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);

  let full = '', buffer = '';
  for await (const chunk of res.body) {
    buffer += chunk.toString('utf8');
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const data = t.slice(5).trim();
      if (data === '[DONE]') return full;
      try {
        const delta = JSON.parse(data).choices?.[0]?.delta?.content;
        if (delta) { full += delta; onToken(delta); }
      } catch (_) {}
    }
  }
  return full;
}

// Non-streaming completion. If `tools` is provided, requests native function calling.
// Returns { content, toolCalls }. toolCalls = [{ id, name, args }].
async function chat({ apiKey, baseUrl, model, messages, tools }) {
  const body = { model, messages };
  if (tools && tools.length) { body.tools = tools; body.tool_choice = 'auto'; }

  const res = await fetch(endpoint(baseUrl), {
    method: 'POST', headers: authHeaders(apiKey), body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);

  const json = await res.json();
  const msg = json.choices?.[0]?.message || {};
  const toolCalls = (msg.tool_calls || []).map(tc => ({
    id: tc.id,
    name: tc.function?.name,
    args: safeParse(tc.function?.arguments) || {}
  }));
  return { content: msg.content || '', toolCalls, rawMessage: msg };
}

function safeParse(s) { try { return JSON.parse(s); } catch (_) { return null; } }

module.exports = { streamChat, chat };
