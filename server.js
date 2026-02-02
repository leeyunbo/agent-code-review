const express = require('express');
const simpleGit = require('simple-git');
const fs = require('fs').promises;
const path = require('path');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static('public'));

const COMMENTS_FILE = path.join(__dirname, '.review', 'comments.json');

// 리뷰할 대상 저장소 경로 (기본값: 현재 디렉토리)
let targetRepo = process.argv[2] || __dirname;

async function getGit() {
  return simpleGit(targetRepo);
}

// 코멘트 파일 초기화
async function ensureCommentsFile() {
  try {
    await fs.access(COMMENTS_FILE);
  } catch {
    await fs.writeFile(COMMENTS_FILE, JSON.stringify([], null, 2));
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

    res.json({ diff });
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
    const data = await fs.readFile(COMMENTS_FILE, 'utf-8');
    res.json(JSON.parse(data));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 코멘트 추가
app.post('/api/comments', async (req, res) => {
  try {
    await ensureCommentsFile();
    const data = await fs.readFile(COMMENTS_FILE, 'utf-8');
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
    await fs.writeFile(COMMENTS_FILE, JSON.stringify(comments, null, 2));

    res.json(newComment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 코멘트 삭제
app.delete('/api/comments/:id', async (req, res) => {
  try {
    const data = await fs.readFile(COMMENTS_FILE, 'utf-8');
    let comments = JSON.parse(data);

    comments = comments.filter(c => c.id !== parseInt(req.params.id));
    await fs.writeFile(COMMENTS_FILE, JSON.stringify(comments, null, 2));

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 대상 저장소 경로 조회
app.get('/api/repo', (req, res) => {
  res.json({ path: targetRepo });
});

app.listen(PORT, () => {
  console.log(`Code Review Server running at http://localhost:${PORT}`);
  console.log(`Reviewing repository: ${targetRepo}`);
});
