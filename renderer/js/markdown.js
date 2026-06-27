// Minimal, safe-ish markdown renderer with fenced code blocks + copy buttons.
function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderMarkdown(text) {
  const codeBlocks = [];
  // Extract fenced code blocks first.
  let out = text.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(
      `<pre><button class="copy-code">Copy</button><code class="lang-${escapeHtml(lang)}">${escapeHtml(code)}</code></pre>`
    );
    return `\u0000CODE${idx}\u0000`;
  });

  out = escapeHtml(out);
  // Inline formatting.
  out = out
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/^### (.*)$/gm, '<h4>$1</h4>')
    .replace(/^## (.*)$/gm, '<h3>$1</h3>')
    .replace(/^# (.*)$/gm, '<h2>$1</h2>')
    .replace(/^\s*[-*] (.*)$/gm, '<li>$1</li>')
    .replace(/(<li>[\s\S]*?<\/li>)/g, '<ul>$1</ul>')
    .replace(/\n{2,}/g, '<br><br>')
    .replace(/\n/g, '<br>');

  // Restore code blocks.
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeBlocks[+i]);
  return out;
}

function attachCopyButtons(scope) {
  scope.querySelectorAll('.copy-code').forEach(btn => {
    btn.addEventListener('click', () => {
      const code = btn.parentElement.querySelector('code').innerText;
      navigator.clipboard.writeText(code);
      btn.textContent = 'Copied!';
      setTimeout(() => (btn.textContent = 'Copy'), 1500);
    });
  });
}
