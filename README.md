# Agent Code Review

Git 커밋의 변경사항을 브라우저에서 보고, 라인별 코멘트를 달 수 있는 코드 리뷰 도구.

Claude Code와 연동하여 **대화형 코드 리뷰**가 가능합니다.

## 스크린샷

```
┌─────────────────────────────────────────────────────────────┐
│ Code Review          [/path/to/repo] [Change] [Commit ▼]   │
├──────────────┬──────────────────────────────────────────────┤
│ Files        │                                              │
│ ▼ src/       │  42 │ const result = fetchData();           │
│   [M] app.ts │     ├─ 왜 async 안 썼어?                    │
│   [A] utils  │     │  └─ Claude: fetchData()가 동기 함수... │
│ [M] index.ts │     │     └─ You: 그럼 이건?                │
│              │     │        └─ Claude: 그건...             │
│              │     │  [Reply]                              │
└──────────────┴──────────────────────────────────────────────┘
```

## 주요 기능

- **Git Diff 뷰어**: 커밋별 변경사항을 GitHub 스타일로 표시
- **파일 트리**: 폴더 구조로 변경된 파일 목록 표시 (접기/펴기 지원)
- **인라인 코멘트**: 코드 라인을 클릭하여 코멘트 작성
- **대화형 리뷰**: Claude와 스레드 형식으로 대화 (Reply 버튼)
- **마크다운 지원**: Claude 답변이 마크다운으로 렌더링

## 설치

```bash
git clone https://github.com/your-username/agent-code-review.git
cd agent-code-review
npm install
```

## 사용법

### 1. 서버 실행

```bash
# 현재 디렉토리 리뷰
npm start

# 특정 프로젝트 리뷰
npm start /path/to/your/project
```

http://localhost:3000 에서 확인

### 2. 코멘트 작성

1. 커밋 선택 (드롭다운)
2. 파일 선택 (왼쪽 트리)
3. 코드 라인 클릭 → 코멘트 작성

### 3. Claude 답변 받기

리뷰 대상 프로젝트에서 Claude Code 실행 후:

```bash
/reply
```

Claude가 `.review/comments.json`의 코멘트를 읽고 답변을 추가합니다.

### 4. 대화 이어가기

1. 브라우저 새로고침
2. Claude 답변 아래 **Reply** 버튼 클릭
3. 추가 질문 작성
4. 다시 `/reply` 실행

## 프로젝트 구조

```
agent-code-review/
├── server.js              # Express 서버
├── public/
│   ├── index.html         # 메인 페이지
│   ├── app.js             # 프론트엔드 로직
│   └── style.css          # 스타일
├── .claude/
│   └── skills/
│       └── reply/
│           └── SKILL.md   # /reply 스킬 정의
└── package.json
```

## /reply 스킬 설정

리뷰 대상 프로젝트에서 `/reply` 명령어를 사용하려면:

**방법 1: 글로벌 설치**
```bash
mkdir -p ~/.claude/skills/reply
cp .claude/skills/reply/SKILL.md ~/.claude/skills/reply/
```

**방법 2: 프로젝트별 설치**
```bash
# 리뷰 대상 프로젝트에서
mkdir -p .claude/skills/reply
cp /path/to/agent-code-review/.claude/skills/reply/SKILL.md .claude/skills/reply/
```

## 코멘트 저장 위치

코멘트는 **리뷰 대상 프로젝트** 내에 저장됩니다:

```
your-project/
└── .review/
    └── comments.json
```

`.review/`는 `.gitignore`에 추가하는 것을 권장합니다.

## 라이선스

MIT
