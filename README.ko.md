# Agent Code Review

AI Agent의 코드 변경사항을 추적하고 대화하며 이해하는 페어 프로그래밍 도구

## 이런 분들에게

- Claude Code로 개발하는데, 변경된 코드를 일일이 따라가기 힘든 분
- Agent가 작성한 코드에 "왜 이렇게 했어?"라고 물어보고 싶은 분
- 코드 리뷰하면서 AI와 대화하고 싶은 분

## 주요 기능

- **Git Diff 뷰어** - 커밋별 변경사항을 한눈에
- **파일 트리** - 변경된 파일을 폴더 구조로 탐색
- **라인별 코멘트** - 궁금한 코드 라인에 바로 질문
- **대화형 리뷰** - Claude와 스레드로 대화 (질문 → 답변 → 추가 질문 → ...)
- **마크다운 렌더링** - Claude 답변이 깔끔하게 표시

## 스크린샷

![Agent Code Review](docs/screenshot.png)

## 설치

```bash
git clone https://github.com/leeyunbo/agent-code-review.git
cd agent-code-review
npm install
```

## 사용법

### 1. 서버 실행

```bash
npm start
```

브라우저에서 http://localhost:3000 접속

### 2. 리뷰할 프로젝트 선택

상단 입력창에 프로젝트 경로 입력 후 Change 클릭

### 3. 코멘트 작성

1. 커밋 선택
2. 파일 선택
3. 코드 라인 클릭 → 코멘트 작성

### 4. Claude 답변 받기

리뷰 대상 프로젝트에서 Claude Code 실행:

```bash
/reply
```

### 5. 대화 이어가기

브라우저 새로고침 → Reply 버튼으로 추가 질문 → `/reply`로 답변 받기

## /reply 스킬 설정

### 글로벌 설치 (모든 프로젝트에서 사용)

```bash
mkdir -p ~/.claude/skills/reply
cp .claude/skills/reply/SKILL.md ~/.claude/skills/reply/
```

### 프로젝트별 설치

```bash
mkdir -p your-project/.claude/skills/reply
cp .claude/skills/reply/SKILL.md your-project/.claude/skills/reply/
```

## 코멘트 저장 위치

코멘트는 리뷰 대상 프로젝트 내에 저장됩니다:

```
your-project/.review/comments.json
```

> `.review/`는 `.gitignore`에 추가하세요.

## 라이선스

MIT
