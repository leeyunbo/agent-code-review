# Agent Code Review

Git 커밋의 변경사항을 브라우저에서 보고, 라인별 코멘트를 달 수 있는 코드 리뷰 도구.
Claude와 대화형으로 코드 리뷰 가능.

## 실행

```bash
npm start                    # 현재 디렉토리 리뷰
npm start /path/to/project   # 특정 프로젝트 리뷰
```

http://localhost:3000

## /reply 스킬

`.claude/skills/reply/SKILL.md` 참고.
리뷰 대상 프로젝트에서 `/reply` 실행하면 코멘트에 Claude가 답변.
