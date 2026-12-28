# 검증

브라우저를 실제로 띄워 화면을 확인하는 검사들이다. 단위 테스트가 아니라
**사람이 보는 화면이 그렇게 보이는지**를 본다 — 인쇄물이 A4 한 장에 들어가는지,
조 차례가 맞는지, 새로 고침이 옛 값을 덮는지 같은 것들.

```bash
npm install          # playwright (devDependency)
npx playwright install chromium   # 브라우저가 없다면
npm test             # 전부
node tests/run-all.mjs print att  # 이름에 그 글자가 든 것만
node tests/verify-print.mjs       # 하나만
```

## 무엇을 보는가

| 파일 | 무엇 |
|---|---|
| `verify-print.mjs` | 출석부 출력 — A4 한 장 안에 드는가, 집계표, 장 고르기(뺀 장이 새로 그려도 · 인쇄에서도 빠지는가 — 집계표 포함), 김밥·과제 붙기, 메모(넣기 · 한꺼번에 고치기 · 칸 맞춤 · 화면을 얼마나 가리는가 · 닫기 버튼 색 · 두 기기에서 같은 목록 · 저장과 조회가 안 될 때 · 브라우저 메모 옮기기) |
| `verify-admin.mjs` | 관리자 화면 — 검색(초성 · 겹자음 포함)·조별·개인별, 조 차례(YF · YM · C · 남 · 여) |
| `verify-admin-att.mjs` | 출석 관리 — 스냅숏·일괄 버튼·보호값(◎ − 돌봄)·빈칸→결석 |
| `verify-absence.mjs` | 결석 현황 — 이 주차 결석자(`과제` 포함), 2회 이상, 하차 검토와 완화 대상(원칙 5), 교역자별 정렬 |
| `verify-attendance.mjs` | 조장 화면 — 열 때 받는 것이 없다 · 조회는 서버(`dg_lookup`)가 확인 · 이름 일부/초성으로는 못 찾음 · 확인 중/시도 제한/연결 실패 문구 · **잠긴 표를 한 번도 안 읽는다** · 명단을 브라우저에 안 남긴다 · 저장에 `by` · 배경 갱신에도 체크 유지 · `seen`·`changed` · `과제`·`돌봄` 은 읽기 전용 |
| `verify-matrix.mjs` | 전체 출석표 — 조원 × 회차, 🍙 · 📝, 시트발/앱발 `과제` 가 같은 모양인가 |
| `verify-myatt.mjs` | 내 출석 현황 · 안 낸 과제(첫 기록 이후만) · 종류가 모자란 제출 |
| `verify-login.mjs` | 관리자 로그인(Supabase) — 맞으면 바로, 틀렸을 때만 알림 · 옛 뒷문/가짜 토큰/관리자 표시 없는 계정은 못 들어감 · 토큰 새로 받기 · **저장소에 옛 비밀번호 글자가 없는가** |
| `verify-links.mjs` | 안내방 버튼 — 조 방·부서 방, 대소문자가 어긋난 링크 키 |
| `verify-mobile.mjs` | 폰 크기에서 버튼·표가 깨지지 않는가 |
| `verify-sync-btn.mjs` | 시트 동기화 버튼 · 자동 새로고침(`dg_sync_log` 끝 표시) · 5초마다 지난 시간 · 걸린 시간 |
| `verify-sync-retry.mjs` | 동기화 — GAS 가 한 번 삐끗해도 그날 일이 날아가지 않는가 · 읽기 열쇠를 실어 보내되 **로그에 안 찍는가** |
| `verify-sync-purge.mjs` | 시트에서 지운 출석이 DB 에서도 지워지는가 · **함부로 안 지우는가**(안전장치) |
| `verify-sync-report.mjs` | 동기화 기록 — 공개 로그에 실명이 새지 않는가 · 안 맞는 아이디 갈래 |
| `verify-sw.mjs` | Service Worker 자동 갱신 (배포 → 재배포 → 탭 복귀) |
| `verify-gas-lunch.mjs` | GAS 읽기 — 김밥 X 를 신청으로 세지 않는가 · **읽기 열쇠**(`DG_READ_KEY`)가 안 맞으면 시트를 열지 않는가 |
| `verify-gas-save.mjs` | GAS 저장(`doPost`) — 시트를 먼저 고친 칸을 덮지 않는가 (`seen` → `changed`) · 돌봄은 kept · 지우기 · 동기화는 관리자만(v34) · **조장만 · 자기 조만**(v35) |
| `verify-gas-archive.mjs` | 출석부 보관(`dgArchive.gs`) — **주차 사본 흐름**(메모 비움 · 사본에만 필터 + 담당교역자 순 · 출석부(DB) 는 안 건드림 · 메모 있는 보기용 탭을 안 덮음) · 공유내용 복사(진짜 브라우저에서 눌러 붙여 본다) · 값만 옮기는가 · 깨진 담당교역자만 지금 명단으로 채우는가(강의 순서 · 백업 탭은 숨김) · **보기용 사본과 똑같은 원본 탭만 지우는가**(다르거나 · 노트가 다르거나 · 수식이 쓰거나 · 못 견줬으면 남긴다) · 결석자 확인이 A2 를 따르는가 · `과제제출.gs` 가 A2 를 출석 열로 착각하지 않는가 |
| `verify-db.mjs` | **실제 Postgres** 로 `supabase/*.sql` 을 돌린다 — `dg_lookup`(정확한 이름만 · 본인 것만 · 조장은 자기 조만 · 시도 제한 · 속도) · 잠근 뒤 anon/로그인/관리자/service_role 이 각각 무엇을 읽는가 · 관리자 표시 SQL. Postgres 가 없으면 건너뛰고 크게 말한다. 출석부 메모 함수(관리자만 · 같은 글은 합친다 · 기수끼리 안 섞인다)는 화면 검증의 가짜 서버(`harness.mjs` `printMemoRpc`)와 같은 요청을 보내 답을 견준다 |

## 환경변수

| | |
|---|---|
| `DG_CHROMIUM` | 크로미움 실행 파일 경로. playwright 가 찾는 것과 다를 때만 |
| `DG_SHOT_DIR` | 스크린샷을 둘 곳 (기본 `tests/.shots`) |

## 짤 때

- **Supabase·GAS 로 실제로 나가지 않는다.** `page.route` 로 가짜 응답을 준다.
  그래야 어느 컴퓨터에서든 같은 결과가 나온다.
- **날짜를 고정한다.** `page.clock.setFixedTime` 없이 '가장 가까운 주차' 같은 것을
  검사하면 오늘 통과하고 내일 깨진다.
- **고친 뒤에는 되돌려서 실패하는지 본다.** 통과만 보고 넘기면, 아무것도 검사하지
  않는 검사를 늘리게 된다.

---

## 함정

- **`page.pdf()` 는 지금 흉내 내고 있는 매체를 따른다.** `emulateMedia({media:'screen'})`
  뒤에 그냥 부르면 인쇄 규칙이 하나도 안 걸린 화면이 PDF 가 된다.
  쪽수를 세려면 `emulateMedia({ media: 'print' })` 를 먼저 부를 것 (`verify-print.mjs`).
- **`nth-child` 로 표의 열을 집지 말 것.** 전체 출석표는 앞쪽 회차를 `.old-col`
  (`display:none`)로 접는다 — 숨은 칸의 좌표는 뜻이 없어 sticky 가 깨진 것처럼 보인다.
- **가짜 응답은 조회 조건까지 흉내 낸다.** `dg_attendance` 를 사람 구별 없이 다 돌려주면
  상세 모달의 '기록 없음' 칸이 사라져 검증이 헛돈다 (`verify-admin.mjs` 참고).
- 조회 화면 픽스처는 GAS 의 `attendanceByDate`(키가 `이름+전화`), 관리자 픽스처는
  `dg_attendance` REST(키가 **uuid**). **서로 못 가져다 쓴다.**
