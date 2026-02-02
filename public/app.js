let currentCommit = null;
let pendingComment = null;
let allComments = [];

// Initialize
async function init() {
  await loadRepoPath();
  await loadCommits();
  await loadComments();
}

async function loadRepoPath() {
  const res = await fetch('/api/repo');
  const data = await res.json();
  document.getElementById('repoPath').textContent = data.path;
}

async function loadCommits() {
  const res = await fetch('/api/commits');
  const commits = await res.json();

  const list = document.getElementById('commitList');
  list.innerHTML = commits.map(commit => `
    <li data-hash="${commit.hash}" onclick="selectCommit('${commit.hash}')">
      <div class="commit-hash">${commit.hash.slice(0, 7)}</div>
      <div class="commit-message">${escapeHtml(commit.message)}</div>
      <div class="commit-date">${formatDate(commit.date)}</div>
    </li>
  `).join('');

  // Select first commit by default
  if (commits.length > 0) {
    selectCommit(commits[0].hash);
  }
}

async function selectCommit(hash) {
  currentCommit = hash;

  // Update active state
  document.querySelectorAll('.commit-list li').forEach(li => {
    li.classList.toggle('active', li.dataset.hash === hash);
  });

  document.getElementById('selectedCommit').textContent = `Commit: ${hash.slice(0, 7)}`;

  // Load diff
  const res = await fetch(`/api/diff/${hash}`);
  const data = await res.json();

  renderDiff(data.diff);
}

function renderDiff(diff) {
  const view = document.getElementById('diffView');

  if (!diff || diff.trim() === '') {
    view.innerHTML = '<div class="empty-state">No changes in this commit</div>';
    return;
  }

  const files = parseDiff(diff);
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
    const lineId = `${file.path}:${line.number}`;
    const hasComment = allComments.some(c =>
      c.file === file.path && c.line === line.number && c.commitHash === currentCommit
    );

    const typeClass = line.type === 'hunk' ? 'hunk-header' : line.type;
    const commentClass = hasComment ? 'has-comment' : '';

    return `
      <div class="diff-line ${typeClass} ${commentClass}"
           data-file="${file.path}"
           data-line="${line.number}"
           onclick="openCommentModal('${escapeAttr(file.path)}', ${line.number}, '${escapeAttr(line.content)}')">
        <span class="line-number">${line.number || ''}</span>
        <span class="line-content">${escapeHtml(line.content)}</span>
      </div>
    `;
  }).join('');

  return `
    <div class="diff-file">
      <div class="diff-file-header">${escapeHtml(file.path)}</div>
      <div class="diff-content">${linesHtml}</div>
    </div>
  `;
}

async function loadComments() {
  const res = await fetch('/api/comments');
  allComments = await res.json();
  renderComments();
}

function renderComments() {
  const list = document.getElementById('commentsList');

  // Filter comments for current commit
  const comments = allComments.filter(c => c.commitHash === currentCommit);

  if (comments.length === 0) {
    list.innerHTML = '<div class="empty-state">No comments yet.<br>Click on a line to add one.</div>';
    return;
  }

  list.innerHTML = comments.map(comment => `
    <div class="comment-item" data-id="${comment.id}">
      <div class="comment-location">${escapeHtml(comment.file)}:${comment.line}</div>
      <div class="comment-context">${escapeHtml(comment.context || '')}</div>
      <div class="comment-content">${escapeHtml(comment.content)}</div>
      <div class="comment-time">${formatDate(comment.createdAt)}</div>
      <div class="comment-actions">
        <button onclick="deleteComment(${comment.id})">Delete</button>
      </div>
    </div>
  `).join('');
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
  pendingComment = null;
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

  // Re-render diff to show comment indicator
  const res = await fetch(`/api/diff/${currentCommit}`);
  const data = await res.json();
  renderDiff(data.diff);
}

async function deleteComment(id) {
  await fetch(`/api/comments/${id}`, { method: 'DELETE' });
  await loadComments();

  // Re-render diff
  const res = await fetch(`/api/diff/${currentCommit}`);
  const data = await res.json();
  renderDiff(data.diff);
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
