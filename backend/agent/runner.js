// Agent loop with NATIVE function calling.
//
// The caller provides callModel({ messages, tools }) -> { content, toolCalls, rawMessage }.
// When the model returns structured toolCalls, we execute them and feed back proper
// tool-role messages (OpenAI protocol). If a model ignores native tools and emits
// text instead, we fall back to parsing <tool_call>/JSON from the text.
//
// Before each tool runs, the loop awaits an optional `confirm(call)` gate so the
// UI can prompt the user. If confirm resolves falsy, the tool is skipped and a
// "skipped by user" result is fed back to the model.
const { runTool, toolSpec, toolSchemas } = require('./tools');

const SYSTEM = `You are Nebula, an autonomous coding agent. Use the provided tools to complete the user's task.
Call tools to create/read/edit files, run commands, and search the web. Use RELATIVE file paths
(the workspace directory is already set). When the task is fully complete, stop calling tools and
write a short summary of what you did.

If for some reason you cannot call tools natively, you may instead output a single JSON object:
{"tool":"<name>","args":{...}} and {"tool":"final","args":{"answer":"..."}} when done.
${toolSpec}`;
// ----- Text fallback parsing (for models that ignore native tools) -----
function safeParse(s) { try { return JSON.parse(s); } catch (_) { return null; } }
function extractJsonObjects(text) {
  const objs = []; let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') { if (depth === 0) start = i; depth++; }
    else if (c === '}') { depth--; if (depth === 0 && start !== -1) { const p = safeParse(text.slice(start, i + 1)); if (p) objs.push(p); start = -1; } }
  }
  return objs;
}
function parseTextToolCalls(text) {
  const calls = [];
  const tagRe = /<tool_call>\s*([a-z_]+)\s*(\{[\s\S]*?\})/gi;
  let m;
  while ((m = tagRe.exec(text)) !== null) { const a = safeParse(m[2]); if (a) calls.push({ name: m[1], args: a }); }
  if (calls.length) return calls;
  for (const obj of extractJsonObjects(text.replace(/```(?:json)?/gi, ''))) {
    if (obj && obj.tool) calls.push({ name: obj.tool, args: obj.args || {} });
  }
  return calls;
}

// confirm: optional async (call) => boolean. Returns true when the tool may run.
async function gate(confirm, call) {
  if (typeof confirm !== 'function') return true;
  try { return !!(await confirm(call)); } catch (_) { return true; }
}

async function runAgent({ callModel, userPrompt, workspace, onEvent, confirm, maxSteps = 12 }) {
  const emit = (ev) => Promise.resolve(onEvent(ev));
  const messages = [
    { role: 'system', content: SYSTEM + `\nWorkspace: ${workspace}` },
    { role: 'user', content: userPrompt }
  ];

  for (let step = 0; step < maxSteps; step++) {
    const { content, toolCalls, rawMessage } = await callModel({ messages, tools: toolSchemas });
// --- Native tool calls path ---
    if (toolCalls && toolCalls.length) {
      // Push the assistant message exactly as returned (preserves tool_call ids).
      messages.push(rawMessage || { role: 'assistant', content: content || '', tool_calls: toolCalls.map(toRaw) });
      for (const call of toolCalls) {
        const approved = await gate(confirm, call);
        if (!approved) {
          await emit({ type: 'tool_result', tool: call.name, args: call.args, result: 'Skipped by user.' });
          messages.push({ role: 'tool', tool_call_id: call.id, name: call.name, content: 'Skipped by user.' });
          continue;
        }
        await emit({ type: 'tool_call', tool: call.name, args: call.args });
        let result;
        try { result = await runTool(workspace, call.name, call.args); }
        catch (e) { result = 'ERROR: ' + e.message; }
        await emit({ type: 'tool_result', tool: call.name, args: call.args, result: String(result).slice(0, 2000) });
        messages.push({ role: 'tool', tool_call_id: call.id, name: call.name, content: String(result).slice(0, 6000) });
      }
      continue;
    }

    // --- Text fallback path ---
    const textCalls = parseTextToolCalls(content || '');
    const finalText = textCalls.find(c => c.name === 'final');
    if (textCalls.length && !finalText) {
      const results = [];
      for (const call of textCalls) {
        const approved = await gate(confirm, call);
        if (!approved) {
          await emit({ type: 'tool_result', tool: call.name, args: call.args, result: 'Skipped by user.' });
          results.push(`Tool ${call.name} -> Skipped by user.`);
          continue;
        }
        await emit({ type: 'tool_call', tool: call.name, args: call.args });
        let result;
        try { result = await runTool(workspace, call.name, call.args); }
        catch (e) { result = 'ERROR: ' + e.message; }
        await emit({ type: 'tool_result', tool: call.name, args: call.args, result: String(result).slice(0, 2000) });
        results.push(`Tool ${call.name} -> ${String(result).slice(0, 3000)}`);
      }
      messages.push({ role: 'assistant', content: content });
      messages.push({ role: 'user', content: 'Tool results:\n' + results.join('\n\n') + '\n\nContinue or finish.' });
      continue;
    }

    // No tool calls (or explicit final) -> done.
    const answer = finalText?.args?.answer || content || 'Done.';
    await emit({ type: 'final', text: answer });
    return answer;
  }

  const msg = 'Reached max steps without finishing.';
  await emit({ type: 'final', text: msg });
  return msg;
}
function toRaw(call) {
  return { id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.args || {}) } };
}

module.exports = { runAgent };
