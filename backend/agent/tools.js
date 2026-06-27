// Agent tools: file create/read/edit, run command, web search.
// All file/cmd ops are scoped to a workspace directory chosen by the user.
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const fetch = require('node-fetch');
const cheerio = require('cheerio');

function resolveSafe(workspace, file) {
  const full = path.resolve(workspace, file);
  if (!full.startsWith(path.resolve(workspace))) {
    throw new Error('Path escapes workspace');
  }
  return full;
}

const tools = {
  async create_file(ws, { file_path, content }) {
    const full = resolveSafe(ws, file_path);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content ?? '', 'utf8');
    return `Created ${file_path}`;
  },
  async read_file(ws, { file_path }) {
    const full = resolveSafe(ws, file_path);
    return fs.readFileSync(full, 'utf8');
  },
  // Replace lines [start_line, end_line] (1-indexed, inclusive) with new_content.
  async edit_file(ws, { file_path, start_line, end_line, new_content }) {
    const full = resolveSafe(ws, file_path);
    const lines = fs.readFileSync(full, 'utf8').split('\n');
    const s = Math.max(1, start_line) - 1;
    const e = Math.min(lines.length, end_line);
    const replacement = String(new_content ?? '').split('\n');
    lines.splice(s, e - s, ...replacement);
    fs.writeFileSync(full, lines.join('\n'), 'utf8');
    return `Edited ${file_path} lines ${start_line}-${end_line}`;
  },
  async run_cmd(ws, { command }) {
    return new Promise((resolve) => {
      exec(command, { cwd: ws, timeout: 60000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
        resolve([stdout, stderr, err ? `exit: ${err.code}` : ''].filter(Boolean).join('\n') || 'OK');
      });
    });
  },
  async web_search(_ws, { query }) {
    // Free approach: DuckDuckGo HTML endpoint, parsed with cheerio.
    const res = await fetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query), {
      headers: { 'User-Agent': 'Mozilla/5.0 Nebula' }
    });
    const html = await res.text();
    const $ = cheerio.load(html);
    const results = [];
    $('.result__body').slice(0, 5).each((_, el) => {
      const title = $(el).find('.result__a').text().trim();
      const snippet = $(el).find('.result__snippet').text().trim();
      const link = $(el).find('.result__a').attr('href');
      if (title) results.push(`${title}\n${snippet}\n${link}`);
    });
    return results.join('\n\n') || 'No results';
  }
};

// JSON schema-ish descriptions injected into the agent system prompt.
const toolSpec = `AVAILABLE TOOLS (output exactly one of these JSON shapes per message):
{"tool":"create_file","args":{"file_path":"relative/path.py","content":"full file content"}}
{"tool":"read_file","args":{"file_path":"relative/path.py"}}
{"tool":"edit_file","args":{"file_path":"relative/path.py","start_line":1,"end_line":1,"new_content":"new lines"}}
{"tool":"run_cmd","args":{"command":"npm install"}}
{"tool":"web_search","args":{"query":"search terms"}}
{"tool":"final","args":{"answer":"what you accomplished"}}

Notes:
- file_path is RELATIVE to the workspace. Do NOT use absolute paths like E:\\... ; the workspace is already set.
- Put complete file contents in the "content" arg (properly JSON-escaped).`;

async function runTool(workspace, name, args) {
  if (!tools[name]) throw new Error('Unknown tool: ' + name);
  return tools[name](workspace, args || {});
}

// OpenAI/OpenRouter native function-calling schema for each tool.
const toolSchemas = [
  {
    type: 'function',
    function: {
      name: 'create_file',
      description: 'Create or overwrite a file with the given content. Path is relative to the workspace.',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string', description: 'Relative path, e.g. src/game.py' },
          content: { type: 'string', description: 'Full file content' }
        },
        required: ['file_path', 'content']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read the full contents of a file. Path is relative to the workspace.',
      parameters: {
        type: 'object',
        properties: { file_path: { type: 'string' } },
        required: ['file_path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'edit_file',
      description: 'Replace lines start_line..end_line (1-indexed, inclusive) with new_content.',
      parameters: {
        type: 'object',
        properties: {
          file_path: { type: 'string' },
          start_line: { type: 'integer' },
          end_line: { type: 'integer' },
          new_content: { type: 'string' }
        },
        required: ['file_path', 'start_line', 'end_line', 'new_content']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'run_cmd',
      description: 'Run a shell command in the workspace directory and return its output.',
      parameters: {
        type: 'object',
        properties: { command: { type: 'string' } },
        required: ['command']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Search the web and return the top results.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query']
      }
    }
  }
];

module.exports = { runTool, toolSpec, toolSchemas, tools };
