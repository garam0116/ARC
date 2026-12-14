# 비정상기록관리국 (Anomalous Records Commission)

> 텍스트 기반 방치형 증분형 게임 · 게임 제목 미정

**ARC — 기록되지 않은 것은 존재하지 않는다.** *(What is unrecorded does not exist.)*

대외적으로 ARC는 **Archives and Records Center(국립기록보관소)**, 지극히 평범하고 지루한 행정 부서로 알려져 있습니다. 1급 기밀 인가자들 사이에서만 ARC는 **Anomalous Records Commission(비정상기록관리국)**으로 불립니다.

플레이어는 세상의 모든 것이 기록되어야 한다고 믿는 거대 조직의 한 업무 단위를 운영합니다. 일상적인 행정 문서를 생산하고 처리하는 한편, 통상적인 규정으로 설명할 수 없는 기록과 현상도 다룹니다.

게임의 재미는 **자원 생산과 조직 확장**, **새로운 문서의 발견과 수집**, 그리고 평범한 업무 기록 사이에 드물게 끼어드는 **은은한 이상 현상**에서 나옵니다.

## 현재 기획의 핵심

- 장르: 텍스트 중심 방치형 / 증분형(Idle / Incremental)
- 핵심 경험: 자원 생산, 시설 확장, 문서 발견과 수집
- 세계관 방향: 전체주의적 정보 통제 관료제 + 비밀 초현상 관리 기관
- 공포 강도: 은은하고 드문 기괴함
- 텍스트 출력: 실시간 피드 + 누적 아카이브
- 서사: 필수 메인 시나리오 없이 문서와 시스템 메시지로 세계관을 암시
- 개발 방식: AI 코딩 에이전트를 활용한 작은 단위의 구현·실행·검증
- 플랫폼: 웹 브라우저 (1인용, 서버 없음)
- 기술 스택: TypeScript + Vite + Vitest, 저장은 브라우저 localStorage

## 문서 안내

| 문서 | 목적 |
|---|---|
| [`AGENTS.md`](AGENTS.md) | AI 코딩 에이전트의 작업 지침 |
| [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md) | 게임의 기준 기획서 |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | 개발 단계와 진행 상황 |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | 확정된 결정과 변경 이력 |
| [`docs/CONTENT_GUIDELINES.md`](docs/CONTENT_GUIDELINES.md) | 게임 내 텍스트와 이상 현상 콘텐츠 지침 |

## 현재 개발 단계

**웹 프로토타입 — 성장 확장 및 플레이 테스트 단계**

클릭·자동 생산, 시설 5종, 업그레이드 8종, 전광판·업무 현황판·업무 로그, 문서고(38종), 통계, 자동 저장이 작동합니다. 자원 이름("기록"), 플레이어 직책, 가격·생산량 같은 수치는 **임시값**입니다(`docs/DECISIONS.md` D-015, D-017). 게임 제목은 아직 정하지 않았습니다.

부재 중에도 시간 제한 없이 자동 생산량의 100%를 받습니다. 1분 이상 부재하고 실적이 있으면 업무 인계 보고서를 확인할 수 있습니다. 인가 탭에서 누적 실적에 따른 회람을 읽고 인가점으로 전담반을 배정합니다. 기존 저장은 자동 이전됩니다.

## 게임 실행하기 (내 컴퓨터)

1. [Node.js](https://nodejs.org/) **LTS 버전**(24 이상 권장)을 설치합니다.
2. 이 저장소를 내려받은 폴더에서 터미널을 엽니다.
3. 처음 한 번만 다음 명령을 실행합니다. 오류 없이 끝나면 성공입니다.
   ```bash
   npm install
   ```
4. 게임을 실행합니다.
   ```bash
   npm run dev
   ```
   `Local: http://localhost:5173/` 같은 주소가 나오면 그 주소를 브라우저에서 엽니다. 끝낼 때는 터미널에서 `Ctrl + C`를 누릅니다.

진행 상황은 브라우저에 자동 저장됩니다. 브라우저 데이터를 지우거나 다른 브라우저에서 열면 진행 상황이 보이지 않습니다.

## 웹에 게시하기 (GitHub Pages)

`main` 브랜치에 변경이 반영되면 GitHub Actions가 자동으로 테스트하고 게시합니다. 처음 한 번만 다음 설정이 필요합니다.

1. GitHub 저장소 페이지에서 **Settings → Pages**로 이동합니다.
2. **Build and deployment → Source**를 **GitHub Actions**로 선택합니다.
3. **Actions** 탭에서 "Test and deploy to GitHub Pages" 작업이 초록색 체크로 끝나면, Pages 화면에 표시된 주소( https://garam0116.github.io/ARC/ )에서 게임을 열 수 있습니다.

## 확인 명령

| 명령 | 용도 |
|---|---|
| `npm test` | 게임 규칙·저장·데이터 자동 검사 |
| `npm run build` | 타입 검사 후 게시용 파일(`dist/`) 생성 |
| `npm run preview` | 빌드 결과를 내 컴퓨터에서 미리 보기 |

## 폴더 구조

| 위치 | 내용 |
|---|---|
| `src/data/` | 문서·시설·업그레이드·설정 데이터(JSON). 콘텐츠 추가는 여기서 합니다 |
| `src/game/` | 화면과 분리된 게임 규칙, 저장 처리, 테스트 |
| `src/main.ts`, `src/ui/`, `src/style.css`, `index.html` | 화면 표시 |
| `docs/` | 기획·결정·로드맵·콘텐츠 지침 |

## 시작할 때

AI 코딩 에이전트에게 먼저 `AGENTS.md`와 `docs/GAME_DESIGN.md`를 읽도록 요청하세요. 구현을 시작하기 전에는 `docs/ROADMAP.md`의 현재 단계와 `docs/DECISIONS.md`의 미확정 사항을 확인해야 합니다.
