const express = require('express');
const simpleGit = require('simple-git');
const fs = require('fs').promises;
const path = require('path');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static('public'));

// 리뷰할 대상 저장소 경로 (기본값: 현재 디렉토리)
let targetRepo = process.argv[2] || __dirname;

function getCommentsFile() {
  return path.join(targetRepo, '.review', 'comments.json');
}

async function getGit() {
  return simpleGit(targetRepo);
}

// 코멘트 파일 초기화 (대상 프로젝트 내에 생성)
async function ensureCommentsFile() {
  const commentsFile = getCommentsFile();
  const reviewDir = path.dirname(commentsFile);

  try {
    await fs.access(reviewDir);
  } catch {
    await fs.mkdir(reviewDir, { recursive: true });
  }

  try {
    await fs.access(commentsFile);
  } catch {
    await fs.writeFile(commentsFile, JSON.stringify([], null, 2));
  }
}

// 최근 커밋 목록
app.get('/api/commits', async (req, res) => {
  try {
    const git = await getGit();
    const log = await git.log({ maxCount: 20 });
    res.json(log.all);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 특정 커밋의 diff
app.get('/api/diff/:hash', async (req, res) => {
  try {
    const git = await getGit();
    const { hash } = req.params;

    // 커밋의 diff 가져오기
    const diff = await git.show([hash, '--format=']);

    // 변경된 파일 목록 (status: A=added, M=modified, D=deleted)
    // --root 플래그로 첫 커밋도 처리
    const filesRaw = await git.raw(['diff-tree', '--no-commit-id', '--name-status', '-r', '--root', hash]);
    const files = filesRaw.trim().split('\n').filter(Boolean).map(line => {
      const [status, ...pathParts] = line.split('\t');
      return { status, path: pathParts.join('\t') };
    });

    res.json({ diff, files });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 두 커밋 간 diff
app.get('/api/diff/:from/:to', async (req, res) => {
  try {
    const git = await getGit();
    const { from, to } = req.params;

    const diff = await git.diff([`${from}..${to}`]);

    res.json({ diff });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 코멘트 목록 조회
app.get('/api/comments', async (req, res) => {
  try {
    await ensureCommentsFile();
    const data = await fs.readFile(getCommentsFile(), 'utf-8');
    res.json(JSON.parse(data));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 코멘트 추가
app.post('/api/comments', async (req, res) => {
  try {
    await ensureCommentsFile();
    const commentsFile = getCommentsFile();
    const data = await fs.readFile(commentsFile, 'utf-8');
    const comments = JSON.parse(data);

    const newComment = {
      id: Date.now(),
      file: req.body.file,
      line: req.body.line,
      content: req.body.content,
      context: req.body.context,
      commitHash: req.body.commitHash,
      createdAt: new Date().toISOString()
    };

    comments.push(newComment);
    await fs.writeFile(commentsFile, JSON.stringify(comments, null, 2));

    res.json(newComment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 코멘트 삭제
app.delete('/api/comments/:id', async (req, res) => {
  try {
    const commentsFile = getCommentsFile();
    const data = await fs.readFile(commentsFile, 'utf-8');
    let comments = JSON.parse(data);

    comments = comments.filter(c => c.id !== parseInt(req.params.id));
    await fs.writeFile(commentsFile, JSON.stringify(comments, null, 2));

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 코멘트에 답글 추가
app.post('/api/comments/:id/reply', async (req, res) => {
  try {
    const commentsFile = getCommentsFile();
    const data = await fs.readFile(commentsFile, 'utf-8');
    let comments = JSON.parse(data);

    const comment = comments.find(c => c.id === parseInt(req.params.id));
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    // replies 배열 초기화 (기존 aiReply 마이그레이션)
    if (!comment.replies) {
      comment.replies = comment.aiReply ? [{ author: 'claude', content: comment.aiReply }] : [];
      delete comment.aiReply;
    }

    comment.replies.push({
      author: req.body.author,
      content: req.body.content,
      createdAt: new Date().toISOString()
    });

    await fs.writeFile(commentsFile, JSON.stringify(comments, null, 2));
    res.json(comment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 대상 저장소 경로 조회
app.get('/api/repo', (req, res) => {
  res.json({ path: targetRepo });
});

// 대상 저장소 경로 변경
app.put('/api/repo', async (req, res) => {
  try {
    // 절대경로로 변환
    const newPath = path.resolve(req.body.path);

    // 경로 유효성 검사
    await fs.access(newPath);

    // git 저장소인지 확인
    const git = simpleGit(newPath);
    await git.status();

    targetRepo = newPath;
    res.json({ path: targetRepo });
  } catch (error) {
    res.status(400).json({ error: 'Invalid git repository path' });
  }
});

app.listen(PORT, () => {
  console.log(`Code Review Server running at http://localhost:${PORT}`);
  console.log(`Reviewing repository: ${targetRepo}`);
});
