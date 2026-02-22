let currentCommit = null;
let pendingComment = null;
let allComments = [];
let selectedFile = null;  // null = 전체 보기
let cachedDiff = null;
let viewMode = 'unified'; // 'unified' or 'split'

const languageMap = {
  js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
  py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java',
  c: 'c', cpp: 'cpp', h: 'c', hpp: 'cpp', cs: 'csharp',
  html: 'xml', htm: 'xml', xml: 'xml', svg: 'xml',
  css: 'css', scss: 'scss', less: 'less',
  json: 'json', yaml: 'yaml', yml: 'yaml', toml: 'ini',
  md: 'markdown', sh: 'bash', bash: 'bash', zsh: 'bash',
  sql: 'sql', php: 'php', swift: 'swift', kt: 'kotlin',
  dockerfile: 'dockerfile', makefile: 'makefile',
};

// Initialize
async function init() {
  await loadRepoPath();
  await loadCommits();
  await loadComments();
}

async function loadRepoPath() {
  const res = await fetch('/api/repo');
  const data = await res.json();
  document.getElementById('repoInput').value = data.path;
}

async function changeRepo() {
  const input = document.getElementById('repoInput');
  const newPath = input.value.trim();

  if (!newPath) return;

  try {
    const res = await fetch('/api/repo', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: newPath })
    });

    if (!res.ok) {
      const error = await res.json();
      alert(error.error || 'Failed to change repository');
      return;
    }

    const data = await res.json();
    input.value = data.path;

    // Reload commits and comments
    currentCommit = null;
    await loadCommits();
    await loadComments();
  } catch (error) {
    alert('Failed to change repository: ' + error.message);
  }
}

async function loadCommits() {
  const res = await fetch('/api/commits');
  const commits = await res.json();

  const select = document.getElementById('commitSelect');
  select.innerHTML = `
    <option value="">Select a commit</option>
    ${commits.map(commit => `
      <option value="${commit.hash}">
        ${commit.hash.slice(0, 7)} - ${escapeHtml(commit.message.slice(0, 50))}
      </option>
    `).join('')}
  `;

  // Select first commit by default
  if (commits.length > 0) {
    select.value = commits[0].hash;
    selectCommit(commits[0].hash);
  }
}

async function selectCommit(hash) {
  if (!hash) return;

  currentCommit = hash;
  selectedFile = null;

  // Load diff
  const res = await fetch(`/api/diff/${hash}`);
  const data = await res.json();

  cachedDiff = data.diff;
  renderFileList(data.files || []);
  renderDiff(cachedDiff);
}

function renderFileList(files) {
  const container = document.getElementById('fileList');

  if (files.length === 0) {
    container.innerHTML = '<div class="empty-state">Select a commit</div>';
    return;
  }

  const statusLabel = { A: 'A', M: 'M', D: 'D' };
  const statusTitle = { A: 'Added', M: 'Modified', D: 'Deleted' };

  // 트리 구조 생성
  const tree = {};
  files.forEach(file => {
    const parts = file.path.split('/');
    let current = tree;
    parts.forEach((part, i) => {
      if (i === parts.length - 1) {
        // 파일
        current[part] = { _file: true, _status: file.status, _path: file.path };
      } else {
        // 폴더
        if (!current[part]) current[part] = {};
        current = current[part];
      }
    });
  });

  // 트리 렌더링
  let folderId = 0;
  function renderTree(node, depth = 0) {
    let html = '';
    const entries = Object.entries(node).sort((a, b) => {
      // 폴더 먼저, 그 다음 파일
      const aIsFile = a[1]._file;
      const bIsFile = b[1]._file;
      if (aIsFile !== bIsFile) return aIsFile ? 1 : -1;
      return a[0].localeCompare(b[0]);
    });

    for (const [name, value] of entries) {
      if (value._file) {
        // 파일
        html += `
          <div class="file-item ${selectedFile === value._path ? 'active' : ''}"
               data-path="${escapeAttr(value._path)}"
               onclick="selectFile('${escapeAttr(value._path)}')"
               title="${statusTitle[value._status] || value._status}"
               style="padding-left: ${12 + depth * 16}px">
            <span class="status ${value._status}">${statusLabel[value._status] || value._status}</span>
            <span class="filename">${escapeHtml(name)}</span>
          </div>
        `;
      } else {
        // 폴더
        const id = `folder-${folderId++}`;
        html += `
          <div class="folder-item" onclick="toggleFolder('${id}')" style="padding-left: ${12 + depth * 16}px">
            <span class="folder-arrow" id="${id}-arrow">▼</span>
            <span class="folder-name">${escapeHtml(name)}</span>
          </div>
          <div class="folder-children" id="${id}">
            ${renderTree(value, depth + 1)}
          </div>
        `;
      }
    }
    return html;
  }

  const allItem = `
    <div class="file-item ${selectedFile === null ? 'active' : ''}" onclick="selectFile(null)">
      <span class="status all">All</span>
      <span class="filename">${files.length} files changed</span>
    </div>
  `;

  container.innerHTML = allItem + renderTree(tree);
}

function selectFile(path) {
  selectedFile = path;

  // Update active state
  document.querySelectorAll('.file-item').forEach(item => {
    const itemPath = item.dataset.path;
    const isAll = item.querySelector('.status.all');
    if (path === null) {
      item.classList.toggle('active', isAll !== null);
    } else {
      item.classList.toggle('active', itemPath === path);
    }
  });

  renderDiff(cachedDiff);
}

function toggleFolder(id) {
  const children = document.getElementById(id);
  const arrow = document.getElementById(`${id}-arrow`);

  if (children.classList.contains('collapsed')) {
    children.classList.remove('collapsed');
    arrow.textContent = '▼';
  } else {
    children.classList.add('collapsed');
    arrow.textContent = '▶';
  }
}

function setViewMode(mode) {
  viewMode = mode;
  document.querySelectorAll('.toggle-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  if (cachedDiff) renderDiff(cachedDiff);
}

function getLanguage(filePath) {
  const ext = filePath.split('.').pop().toLowerCase();
  return languageMap[ext] || null;
}

function highlightFileLines(file) {
  const lang = getLanguage(file.path);
  if (!lang || typeof hljs === 'undefined') return null;

  // Collect all line contents (both old and new) for highlighting
  // We need to highlight old lines and new lines separately for correct context
  const newLines = [];
  const oldLines = [];
  file.lines.forEach(line => {
    if (line.type === 'addition') {
      newLines.push({ idx: newLines.length, content: line.content });
    } else if (line.type === 'deletion') {
      oldLines.push({ idx: oldLines.length, content: line.content });
    } else if (line.type === 'context') {
      newLines.push({ idx: newLines.length, content: line.content });
      oldLines.push({ idx: oldLines.length, content: line.content });
    }
  });

  // Highlight full code blocks
  let highlightedNew = null;
  let highlightedOld = null;
  try {
    if (newLines.length > 0) {
      const newCode = newLines.map(l => l.content).join('\n');
      highlightedNew = hljs.highlight(newCode, { language: lang, ignoreIllegals: true }).value.split('\n');
    }
    if (oldLines.length > 0) {
      const oldCode = oldLines.map(l => l.content).join('\n');
      highlightedOld = hljs.highlight(oldCode, { language: lang, ignoreIllegals: true }).value.split('\n');
    }
  } catch (e) {
    return null;
  }

  // Map back to each line
  let newIdx = 0;
  let oldIdx = 0;
  const result = {};
  file.lines.forEach((line, i) => {
    if (line.type === 'addition') {
      result[i] = highlightedNew ? (highlightedNew[newIdx] || '') : null;
      newIdx++;
    } else if (line.type === 'deletion') {
      result[i] = highlightedOld ? (highlightedOld[oldIdx] || '') : null;
      oldIdx++;
    } else if (line.type === 'context') {
      result[i] = highlightedNew ? (highlightedNew[newIdx] || '') : null;
      newIdx++;
      oldIdx++;
    }
  });
  return result;
}

function renderDiff(diff) {
  const view = document.getElementById('diffView');

  if (!diff || diff.trim() === '') {
    view.innerHTML = '<div class="empty-state">No changes in this commit</div>';
    return;
  }

  let files = parseDiff(diff);

  // 선택된 파일만 필터링
  if (selectedFile !== null) {
    files = files.filter(f => f.path === selectedFile);
  }

  if (viewMode === 'split') {
    view.innerHTML = files.map(file => renderFileSplit(file)).join('');
  } else {
    view.innerHTML = files.map(file => renderFile(file)).join('');
  }
}

function parseDiff(diff) {
  const files = [];
  const lines = diff.split('\n');
  let currentFile = null;
  let newLineNumber = 0;
  let oldLineNumber = 0;

  for (const line of lines) {
    if (line.startsWith('diff --git')) {
      if (currentFile) files.push(currentFile);
      const match = line.match(/diff --git a\/(.*) b\/(.*)/);
      currentFile = {
        path: match ? match[2] : 'unknown',
        lines: []
      };
      newLineNumber = 0;
      oldLineNumber = 0;
    } else if (currentFile) {
      if (line.startsWith('@@')) {
        const match = line.match(/@@ -(\d+)(?:,\d+)? \+(\d+)/);
        oldLineNumber = match ? parseInt(match[1]) - 1 : 0;
        newLineNumber = match ? parseInt(match[2]) - 1 : 0;
        currentFile.lines.push({ type: 'hunk', content: line, number: null, oldNumber: null });
      } else if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('index ')) {
        // Skip these header lines
      } else if (line.startsWith('+')) {
        newLineNumber++;
        currentFile.lines.push({ type: 'addition', content: line.slice(1), number: newLineNumber, oldNumber: null });
      } else if (line.startsWith('-')) {
        oldLineNumber++;
        currentFile.lines.push({ type: 'deletion', content: line.slice(1), number: null, oldNumber: oldLineNumber });
      } else if (line.startsWith(' ') || line === '') {
        newLineNumber++;
        oldLineNumber++;
        currentFile.lines.push({ type: 'context', content: line.slice(1) || '', number: newLineNumber, oldNumber: oldLineNumber });
      }
    }
  }

  if (currentFile) files.push(currentFile);
  return files;
}

function renderFile(file) {
  const highlighted = highlightFileLines(file);

  const linesHtml = file.lines.map((line, idx) => {
    const lineComments = allComments.filter(c =>
      c.file === file.path && c.line === line.number && c.commitHash === currentCommit
    );
    const hasComment = lineComments.length > 0;

    const typeClass = line.type === 'hunk' ? 'hunk-header' : line.type;
    const commentClass = hasComment ? 'has-comment' : '';

    const contentHtml = (highlighted && highlighted[idx] != null)
      ? highlighted[idx]
      : escapeHtml(line.content);

    let html = `
      <div class="diff-line ${typeClass} ${commentClass}"
           data-file="${file.path}"
           data-line="${line.number}"
           onclick="openCommentModal('${escapeAttr(file.path)}', ${line.number}, '${escapeAttr(line.content)}')">
        <span class="line-number">${line.number || ''}</span>
        <span class="line-content">${contentHtml}</span>
      </div>
    `;

    // 인라인 코멘트 렌더링
    if (hasComment) {
      html += lineComments.map(comment => {
        // replies 배열 또는 기존 aiReply 지원
        const replies = comment.replies || (comment.aiReply ? [{ author: 'claude', content: comment.aiReply }] : []);

        const repliesHtml = replies.map(reply => `
          <div class="thread-reply ${reply.author}">
            <div class="thread-reply-header">${reply.author === 'claude' ? 'Claude' : 'You'}</div>
            <div class="thread-reply-content">${reply.author === 'claude' ? marked.parse(reply.content) : escapeHtml(reply.content)}</div>
          </div>
        `).join('');

        // 마지막 답글이 claude면 사용자 답글 버튼 표시
        const lastReply = replies[replies.length - 1];
        const showReplyBtn = replies.length === 0 || (lastReply && lastReply.author === 'claude');

        return `
          <div class="inline-comment" data-comment-id="${comment.id}">
            <div class="inline-comment-content">${escapeHtml(comment.content)}</div>
            <div class="inline-comment-meta">
              <span class="inline-comment-time">${formatDate(comment.createdAt)}</span>
              <button class="inline-comment-delete" onclick="event.stopPropagation(); deleteComment(${comment.id})">Delete</button>
            </div>
            ${repliesHtml}
            ${showReplyBtn ? `
              <button class="thread-reply-btn" onclick="event.stopPropagation(); openReplyModal(${comment.id})">Reply</button>
            ` : `
              <div class="thread-waiting">Waiting for Claude's reply... (/reply)</div>
            `}
          </div>
        `;
      }).join('');
    }

    return html;
  }).join('');

  return `
    <div class="diff-file">
      <div class="diff-file-header" data-path="${escapeAttr(file.path)}">${escapeHtml(file.path)}</div>
      <div class="diff-content">${linesHtml}</div>
    </div>
  `;
}

function parseDiffSplit(file) {
  const rows = [];
  let i = 0;
  const lines = file.lines;

  while (i < lines.length) {
    const line = lines[i];

    if (line.type === 'hunk') {
      rows.push({ type: 'hunk', content: line.content });
      i++;
      continue;
    }

    if (line.type === 'context') {
      rows.push({
        type: 'context',
        left: { number: line.oldNumber, content: line.content, origIdx: i },
        right: { number: line.number, content: line.content, origIdx: i },
        lineNumber: line.number
      });
      i++;
      continue;
    }

    // Collect consecutive deletions and additions for pairing
    if (line.type === 'deletion') {
      const deletions = [];
      while (i < lines.length && lines[i].type === 'deletion') {
        deletions.push({ ...lines[i], origIdx: i });
        i++;
      }
      const additions = [];
      while (i < lines.length && lines[i].type === 'addition') {
        additions.push({ ...lines[i], origIdx: i });
        i++;
      }

      const maxLen = Math.max(deletions.length, additions.length);
      for (let j = 0; j < maxLen; j++) {
        const del = deletions[j] || null;
        const add = additions[j] || null;
        rows.push({
          type: 'change',
          left: del ? { number: del.oldNumber, content: del.content, origIdx: del.origIdx, lineType: 'deletion' } : null,
          right: add ? { number: add.number, content: add.content, origIdx: add.origIdx, lineType: 'addition' } : null,
          lineNumber: add ? add.number : null
        });
      }
      continue;
    }

    if (line.type === 'addition') {
      rows.push({
        type: 'change',
        left: null,
        right: { number: line.number, content: line.content, origIdx: i, lineType: 'addition' },
        lineNumber: line.number
      });
      i++;
      continue;
    }

    i++;
  }

  return rows;
}

function renderFileSplit(file) {
  const highlighted = highlightFileLines(file);
  const rows = parseDiffSplit(file);

  const rowsHtml = rows.map(row => {
    if (row.type === 'hunk') {
      return `
        <tr class="split-row">
          <td colspan="3">
            <div class="split-cell hunk-header">
              <span class="line-content">${escapeHtml(row.content)}</span>
            </div>
          </td>
        </tr>
      `;
    }

    const leftClass = row.left
      ? (row.left.lineType === 'deletion' ? 'deletion' : (row.type === 'context' ? '' : ''))
      : 'empty-cell';
    const rightClass = row.right
      ? (row.right.lineType === 'addition' ? 'addition' : (row.type === 'context' ? '' : ''))
      : 'empty-cell';

    const leftContent = row.left
      ? ((highlighted && highlighted[row.left.origIdx] != null) ? highlighted[row.left.origIdx] : escapeHtml(row.left.content))
      : '';
    const rightContent = row.right
      ? ((highlighted && highlighted[row.right.origIdx] != null) ? highlighted[row.right.origIdx] : escapeHtml(row.right.content))
      : '';

    const leftNum = row.left ? (row.left.number || '') : '';
    const rightNum = row.right ? (row.right.number || '') : '';

    // Use the right line number for comments (addition/context lines have line numbers)
    const commentLineNum = row.right ? row.right.number : null;
    const clickContent = row.right ? row.right.content : (row.left ? row.left.content : '');

    let html = `
      <tr class="split-row"
          onclick="openCommentModal('${escapeAttr(file.path)}', ${commentLineNum}, '${escapeAttr(clickContent)}')"
          style="cursor: pointer;">
        <td class="split-left">
          <div class="split-cell ${leftClass}">
            <span class="line-number">${leftNum}</span>
            <span class="line-content">${leftContent}</span>
          </div>
        </td>
        <td class="split-divider"></td>
        <td class="split-right">
          <div class="split-cell ${rightClass}">
            <span class="line-number">${rightNum}</span>
            <span class="line-content">${rightContent}</span>
          </div>
        </td>
      </tr>
    `;

    // Render inline comments for this row
    if (commentLineNum !== null) {
      const lineComments = allComments.filter(c =>
        c.file === file.path && c.line === commentLineNum && c.commitHash === currentCommit
      );
      if (lineComments.length > 0) {
        const commentsHtml = lineComments.map(comment => {
          const replies = comment.replies || (comment.aiReply ? [{ author: 'claude', content: comment.aiReply }] : []);
          const repliesHtml = replies.map(reply => `
            <div class="thread-reply ${reply.author}">
              <div class="thread-reply-header">${reply.author === 'claude' ? 'Claude' : 'You'}</div>
              <div class="thread-reply-content">${reply.author === 'claude' ? marked.parse(reply.content) : escapeHtml(reply.content)}</div>
            </div>
          `).join('');

          const lastReply = replies[replies.length - 1];
          const showReplyBtn = replies.length === 0 || (lastReply && lastReply.author === 'claude');

          return `
            <div class="inline-comment" data-comment-id="${comment.id}">
              <div class="inline-comment-content">${escapeHtml(comment.content)}</div>
              <div class="inline-comment-meta">
                <span class="inline-comment-time">${formatDate(comment.createdAt)}</span>
                <button class="inline-comment-delete" onclick="event.stopPropagation(); deleteComment(${comment.id})">Delete</button>
              </div>
              ${repliesHtml}
              ${showReplyBtn ? `
                <button class="thread-reply-btn" onclick="event.stopPropagation(); openReplyModal(${comment.id})">Reply</button>
              ` : `
                <div class="thread-waiting">Waiting for Claude's reply... (/reply)</div>
              `}
            </div>
          `;
        }).join('');

        html += `
          <tr class="split-comment-row" onclick="event.stopPropagation()">
            <td colspan="3" class="split-comment-cell">${commentsHtml}</td>
          </tr>
        `;
      }
    }

    return html;
  }).join('');

  return `
    <div class="diff-file">
      <div class="diff-file-header" data-path="${escapeAttr(file.path)}">${escapeHtml(file.path)}</div>
      <div class="diff-content">
        <table class="split-table">
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;
}

async function loadComments() {
  const res = await fetch('/api/comments');
  allComments = await res.json();
  // 코멘트가 인라인으로 표시되므로 diff를 다시 렌더링
  if (cachedDiff) {
    renderDiff(cachedDiff);
  }
}

function openCommentModal(file, line, context) {
  if (line === null) return; // Don't allow comments on deletion lines or hunk headers

  pendingComment = { file, line, context };

  document.getElementById('modalContext').textContent = `${file}:${line}\n${context}`;
  document.getElementById('commentInput').value = '';
  document.getElementById('commentModal').classList.remove('hidden');
  document.getElementById('commentInput').focus();
}

function closeModal() {
  document.getElementById('commentModal').classList.add('hidden');
  document.getElementById('replyModal').classList.add('hidden');
  pendingComment = null;
  pendingReplyCommentId = null;
}

let pendingReplyCommentId = null;

function openReplyModal(commentId) {
  pendingReplyCommentId = commentId;
  document.getElementById('replyInput').value = '';
  document.getElementById('replyModal').classList.remove('hidden');
  document.getElementById('replyInput').focus();
}

async function submitReply() {
  const content = document.getElementById('replyInput').value.trim();
  if (!content || !pendingReplyCommentId) return;

  await fetch(`/api/comments/${pendingReplyCommentId}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      author: 'user',
      content: content
    })
  });

  closeModal();
  await loadComments();
}

async function submitComment() {
  const content = document.getElementById('commentInput').value.trim();
  if (!content || !pendingComment) return;

  await fetch('/api/comments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      file: pendingComment.file,
      line: pendingComment.line,
      content: content,
      context: pendingComment.context,
      commitHash: currentCommit
    })
  });

  closeModal();
  await loadComments();
}

async function deleteComment(id) {
  await fetch(`/api/comments/${id}`, { method: 'DELETE' });
  await loadComments();
}

// Helpers
function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  if (!str) return '';
  return str
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"');
}

function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleString('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

// ============================================
// Go to Definition - Cmd+Click
// ============================================

// Track meta key state for cursor hint
document.addEventListener('keydown', (e) => {
  if (e.key === 'Meta' || e.key === 'Control') {
    document.body.classList.add('meta-key-held');
  }
});

document.addEventListener('keyup', (e) => {
  if (e.key === 'Meta' || e.key === 'Control') {
    document.body.classList.remove('meta-key-held');
  }
});

// Cmd+Click handler on .line-content elements
// capture: true → inline onclick보다 먼저 실행되어 comment modal 방지
document.addEventListener('click', (e) => {
  if (!(e.metaKey || e.ctrlKey)) return;

  const lineContent = e.target.closest('.line-content');
  if (!lineContent) return;

  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();

  const word = getWordAtClick(e, lineContent);
  if (!word || word.length < 2) return;

  searchDefinition(word, e.clientX, e.clientY);
}, true);

function getWordAtClick(event, element) {
  // Try caretPositionFromPoint (Firefox) or caretRangeFromPoint (Chrome/Safari)
  let offset = 0;
  let textNode = null;

  if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(event.clientX, event.clientY);
    if (pos) {
      textNode = pos.offsetNode;
      offset = pos.offset;
    }
  } else if (document.caretRangeFromPoint) {
    const range = document.caretRangeFromPoint(event.clientX, event.clientY);
    if (range) {
      textNode = range.startContainer;
      offset = range.startOffset;
    }
  }

  if (!textNode || textNode.nodeType !== Node.TEXT_NODE) {
    // Fallback: get text content and try to extract a reasonable word
    const text = element.textContent;
    // Use a simple heuristic - find word-like tokens
    const match = text.match(/[a-zA-Z_$][a-zA-Z0-9_$]*/g);
    return match ? match[0] : null;
  }

  const text = textNode.textContent;
  // Find word boundaries around the click offset
  const wordChars = /[a-zA-Z0-9_$]/;

  let start = offset;
  while (start > 0 && wordChars.test(text[start - 1])) start--;

  let end = offset;
  while (end < text.length && wordChars.test(text[end])) end++;

  const word = text.slice(start, end);
  return word.length >= 2 ? word : null;
}

async function searchDefinition(symbol, x, y) {
  const popover = document.getElementById('symbolPopover');
  showPopoverAt(popover, x, y);
  popover.innerHTML = '<div class="symbol-popover-loading">Searching</div>';

  try {
    const commitParam = currentCommit ? `&commit=${encodeURIComponent(currentCommit)}` : '';
    const res = await fetch(`/api/search/definition?symbol=${encodeURIComponent(symbol)}${commitParam}`);
    const results = await res.json();

    if (!Array.isArray(results) || results.length === 0) {
      popover.innerHTML = `
        <div class="symbol-popover-header">Definition of <strong>${escapeHtml(symbol)}</strong></div>
        <div class="symbol-popover-empty">No definitions found</div>
      `;
      return;
    }

    popover.innerHTML = `
      <div class="symbol-popover-header">Definition of <strong>${escapeHtml(symbol)}</strong> (${results.length} result${results.length > 1 ? 's' : ''})</div>
      ${results.map(r => `
        <div class="symbol-popover-item" onclick="openFileViewer('${escapeAttr(r.file)}', ${r.line}); closePopover();">
          <span class="symbol-popover-type">${escapeHtml(r.matchType)}</span>
          <span class="symbol-popover-location">${escapeHtml(r.file)}:${r.line}</span>
          <span class="symbol-popover-code">${escapeHtml(r.content)}</span>
        </div>
      `).join('')}
    `;
  } catch (error) {
    popover.innerHTML = `<div class="symbol-popover-empty">Search failed: ${escapeHtml(error.message)}</div>`;
  }
}

function showPopoverAt(popover, x, y) {
  popover.classList.remove('hidden');
  popover.style.left = `${x}px`;
  popover.style.top = `${y + 10}px`;

  // Adjust if off-screen
  requestAnimationFrame(() => {
    const rect = popover.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
      popover.style.left = `${window.innerWidth - rect.width - 16}px`;
    }
    if (rect.bottom > window.innerHeight) {
      popover.style.top = `${y - rect.height - 10}px`;
    }
  });
}

function closePopover() {
  document.getElementById('symbolPopover').classList.add('hidden');
}

// Close popover on outside click or Esc
document.addEventListener('click', (e) => {
  const popover = document.getElementById('symbolPopover');
  if (!popover.classList.contains('hidden') && !popover.contains(e.target) && !(e.metaKey || e.ctrlKey)) {
    closePopover();
  }
});

// ============================================
// File Viewer
// ============================================

async function openFileViewer(filePath, targetLine) {
  const modal = document.getElementById('fileViewerModal');
  const pathEl = document.getElementById('fileViewerPath');
  const contentEl = document.getElementById('fileViewerContent');

  pathEl.textContent = filePath;
  contentEl.innerHTML = '<div class="symbol-popover-loading" style="padding:32px">Loading</div>';
  modal.classList.remove('hidden');

  try {
    const commitParam = currentCommit ? `&commit=${encodeURIComponent(currentCommit)}` : '';
    const res = await fetch(`/api/file?path=${encodeURIComponent(filePath)}${commitParam}`);
    const data = await res.json();

    if (data.error) {
      contentEl.innerHTML = `<div class="symbol-popover-empty" style="padding:32px">${escapeHtml(data.error)}</div>`;
      return;
    }

    const lines = data.content.split('\n');
    const lang = getLanguage(filePath);

    let highlightedLines = null;
    if (lang && typeof hljs !== 'undefined') {
      try {
        const result = hljs.highlight(data.content, { language: lang, ignoreIllegals: true });
        highlightedLines = result.value.split('\n');
      } catch {}
    }

    contentEl.innerHTML = lines.map((line, i) => {
      const lineNum = i + 1;
      const isTarget = lineNum === targetLine;
      const contentHtml = (highlightedLines && highlightedLines[i] != null)
        ? highlightedLines[i]
        : escapeHtml(line);

      return `
        <div class="file-viewer-line ${isTarget ? 'highlighted' : ''}" id="fv-line-${lineNum}">
          <span class="line-number">${lineNum}</span>
          <span class="line-content">${contentHtml}</span>
        </div>
      `;
    }).join('');

    // Scroll to target line
    if (targetLine) {
      requestAnimationFrame(() => {
        const targetEl = document.getElementById(`fv-line-${targetLine}`);
        if (targetEl) {
          targetEl.scrollIntoView({ block: 'center' });
        }
      });
    }
  } catch (error) {
    contentEl.innerHTML = `<div class="symbol-popover-empty" style="padding:32px">Failed to load file: ${escapeHtml(error.message)}</div>`;
  }
}

function closeFileViewer() {
  document.getElementById('fileViewerModal').classList.remove('hidden');
  document.getElementById('fileViewerModal').classList.add('hidden');
}

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    // Close in order: popover → file viewer → modals
    const popover = document.getElementById('symbolPopover');
    const fileViewer = document.getElementById('fileViewerModal');

    if (!popover.classList.contains('hidden')) {
      closePopover();
    } else if (!fileViewer.classList.contains('hidden')) {
      closeFileViewer();
    } else {
      closeModal();
    }
  }
  if (e.key === 'Enter' && e.metaKey && !document.getElementById('commentModal').classList.contains('hidden')) {
    submitComment();
  }
});

init();
