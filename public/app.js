let currentCommit = null;
let pendingComment = null;
let allComments = [];
let selectedFile = null;  // null = 전체 보기
let cachedDiff = null;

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

  view.innerHTML = files.map(file => renderFile(file)).join('');
}

function parseDiff(diff) {
  const files = [];
  const lines = diff.split('\n');
  let currentFile = null;
  let lineNumber = 0;

  for (const line of lines) {
    if (line.startsWith('diff --git')) {
      if (currentFile) files.push(currentFile);
      const match = line.match(/diff --git a\/(.*) b\/(.*)/);
      currentFile = {
        path: match ? match[2] : 'unknown',
        lines: []
      };
      lineNumber = 0;
    } else if (currentFile) {
      if (line.startsWith('@@')) {
        const match = line.match(/@@ -\d+(?:,\d+)? \+(\d+)/);
        lineNumber = match ? parseInt(match[1]) - 1 : 0;
        currentFile.lines.push({ type: 'hunk', content: line, number: null });
      } else if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('index ')) {
        // Skip these header lines
      } else if (line.startsWith('+')) {
        lineNumber++;
        currentFile.lines.push({ type: 'addition', content: line.slice(1), number: lineNumber });
      } else if (line.startsWith('-')) {
        currentFile.lines.push({ type: 'deletion', content: line.slice(1), number: null });
      } else if (line.startsWith(' ') || line === '') {
        lineNumber++;
        currentFile.lines.push({ type: 'context', content: line.slice(1) || '', number: lineNumber });
      }
    }
  }

  if (currentFile) files.push(currentFile);
  return files;
}

function renderFile(file) {
  const linesHtml = file.lines.map(line => {
    const lineComments = allComments.filter(c =>
      c.file === file.path && c.line === line.number && c.commitHash === currentCommit
    );
    const hasComment = lineComments.length > 0;

    const typeClass = line.type === 'hunk' ? 'hunk-header' : line.type;
    const commentClass = hasComment ? 'has-comment' : '';

    let html = `
      <div class="diff-line ${typeClass} ${commentClass}"
           data-file="${file.path}"
           data-line="${line.number}"
           onclick="openCommentModal('${escapeAttr(file.path)}', ${line.number}, '${escapeAttr(line.content)}')">
        <span class="line-number">${line.number || ''}</span>
        <span class="line-content">${escapeHtml(line.content)}</span>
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

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeModal();
  }
  if (e.key === 'Enter' && e.metaKey && !document.getElementById('commentModal').classList.contains('hidden')) {
    submitComment();
  }
});

init();
