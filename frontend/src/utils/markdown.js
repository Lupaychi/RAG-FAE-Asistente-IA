export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function stripBasicPii(text) {
  return String(text || '')
    .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b/g, '[dato omitido]')
    .replace(/\b(?:\+?56\s?)?9\s?\d{4}\s?\d{4}\b/g, '[teléfono omitido]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[correo omitido]');
}

export function renderMarkdownSafe(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let inUl = false;
  let inOl = false;
  let inTable = false;

  const closeLists = () => {
    if (inUl) { html += '</ul>'; inUl = false; }
    if (inOl) { html += '</ol>'; inOl = false; }
  };
  const closeTable = () => {
    if (inTable) { html += '</tbody></table></div>'; inTable = false; }
  };
  const formatInline = (text) => {
    const cleaned = String(text || '')
      .replace(/\s*[\[(]\s*(?:Fuentes?|Documento(?:\s+de\s+referencia)?)\s*#?\s*\d+(?:\s*[,y\-–]\s*#?\d+)*\s*[\])]/gi, '')
      .replace(/[ \t]+([.,;:!?])/g, '$1');
    let s = escapeHtml(cleaned);
    s = s.replace(/&lt;br\s*\/?&gt;/gi, '<br />');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
    s = s.replace(/\*{3,}([^*]+)\*{3,}/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
    s = s.replace(/\*\*/g, '');
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    return s;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) { closeLists(); closeTable(); continue; }

    if (line.startsWith('|') && line.endsWith('|')) {
      closeLists();
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      if (!inTable) {
        inTable = true;
        html += `<div class="table-wrap"><table><thead><tr>${cells.map((c) => `<th>${formatInline(c)}</th>`).join('')}</tr></thead><tbody>`;
      } else {
        html += `<tr>${cells.map((c) => `<td>${formatInline(c)}</td>`).join('')}</tr>`;
      }
      continue;
    } else {
      closeTable();
    }

    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      closeLists();
      html += `<h${hMatch[1].length}>${formatInline(hMatch[2])}</h${hMatch[1].length}>`;
      continue;
    }

    if (line.startsWith('>')) {
      closeLists();
      html += `<blockquote>${formatInline(line.replace(/^>\s?/, ''))}</blockquote>`;
      continue;
    }

    if (/^-{3,}$/.test(line)) { closeLists(); continue; }

    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (inOl) { html += '</ol>'; inOl = false; }
      if (!inUl) { html += '<ul>'; inUl = true; }
      html += `<li>${formatInline(ulMatch[1])}</li>`;
      continue;
    }

    const olMatch = line.match(/^(\d+)[.)]\s+(.+)$/);
    if (olMatch) {
      if (inUl) { html += '</ul>'; inUl = false; }
      if (!inOl) { html += '<ol>'; inOl = true; }
      html += `<li data-step="${olMatch[1]}">${formatInline(olMatch[2])}</li>`;
      continue;
    }

    closeLists();
    html += `<p>${formatInline(line)}</p>`;
  }

  closeLists();
  closeTable();
  return html;
}
