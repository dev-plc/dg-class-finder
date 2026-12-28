# DGfinder — Supabase 조회 이관 셋업

조회 경로만 Supabase 로 옮긴 상태다. 출석 쓰기는 여전히 시트(GAS)가 원본이다.

## 프로젝트는 plc 와 따로 판다

교육과정도 시트도 별개이고, 무엇보다 **한쪽의 `service_role` 키가 새더라도
다른 쪽 명단·출석에 닿지 않게** 하려는 것이다. 공유하면 DGfinder 의 Actions 시크릿이
plc 의 실명·연락처·출석 이력까지 읽고 쓸 수 있게 된다.

무료 티어는 조직당 프로젝트 2개까지라 plc + DG 는 그대로 들어간다.

---

## 1. Supabase

1. 새 프로젝트 생성 (region 은 `Northeast Asia (Seoul)` 권장)
2. SQL Editor 에서 `supabase/dg_schema.sql` 실행
3. Settings → API 에서 두 값을 `scripts/supabase-config.js` 에 붙여넣기
   - `SUPABASE_URL`
   - `anon` `public` 키 → `SUPABASE_ANON_KEY`

`service_role` 키는 이 파일에 넣지 않는다. 저장소가 public 이다.

## 2. GAS

`scripts/gas/README.md` 대로 `doGet` 에 네 군데를 추가한다
(`cohortHint`, `sessionDates`, `attendanceByDate`, 그리고 응답에 두 필드 추가).

재배포는 **"배포 관리 → ✏️ → 새 버전"**. "새 배포"를 누르면 URL 이 새로 생겨
시크릿에 든 옛 URL 이 404 가 난다. URL 은 반드시 `/exec` 로 끝나야 한다.

### GAS 스크립트 속성

에디터 왼쪽 **⚙️ 프로젝트 설정 → 스크립트 속성**. 시트가 아니라 스크립트
프로젝트에 붙는 값이고, 저장소에는 들어가지 않는다.

| 이름 | 필요한가 | 값 |
|---|---|---|
| `DG_SUPABASE_URL` | 필요 | 프로젝트 URL |
| `DG_SUPABASE_SERVICE_KEY` | 필요 | `service_role` 키 |
| `DG_START_YEAR` | **보통 불필요** | 첫 회차의 연도 |

`DG_START_YEAR` 은 못박고 싶을 때만 쓴다. 헤더 칸이 진짜 날짜 값이면 GAS 가
그 연도를 그대로 쓰고, 글자 `MM/DD` 만 있을 때도 앞선 날짜 칸에서 연도를
이어받는다. 시트에 날짜 칸이 하나도 없고 학기가 해를 넘길 때만 지정하면 된다.

### 10분 트리거

에디터에서 `DG_installTrigger` 를 한 번 실행한다. 시트를 사람이 직접 고친 것과
doPost 의 밀어넣기가 실패한 건을 `DG_pushToDb` 가 10분마다 메운다.

## 3. 시트

`출석부(DB)` 탭 **윗 6행 안쪽 아무 빈 칸**에 대상 표식을 적는다.

```
DG-2026
```

이 표식이 없으면 동기화가 중단된다. 엉뚱한 대상에 명단을 밀어넣어
기존 인원이 통째로 `inactive` 가 되는 사고를 구조적으로 막기 위한 것이다.

## 4. GitHub Secrets

Settings → Secrets and variables → Actions

| 이름 | 값 |
|---|---|
| `SUPABASE_URL` | 새 DG 프로젝트 URL |
| `SUPABASE_SERVICE_ROLE_KEY` | 새 DG 프로젝트의 `service_role` 키 |
| `GAS_API_URL` | 기존 GAS `/exec` URL |
| `GAS_READ_KEY` | GAS 읽기 열쇠 — GAS 스크립트 속성 `DG_READ_KEY` 와 **같은 값** (GAS v33~, `scripts/gas/README.md`). 없으면 열쇠를 안 보낸다 |

## 4-1. 관리자 계정 (v134~)

관리자 화면은 Supabase 로그인으로 들어간다. **계정 · 비밀번호는 대시보드에만 둔다** — 코드 ·
문서 어디에도 적지 않는다. 자세한 것은 `docs/HANDOVER.md` 함정 6-11.

1. Authentication → Users → **Add user** → Create new user
   - Email 관리자 메일. `@plch.or.kr` 계정이면 로그인 화면에서 `@` 앞 아이디만 쳐도 된다
     (다른 도메인이면 메일을 통째로 친다). **어떤 메일인지는 이 저장소에 적지 않는다**
   - Password 직접 정한다 · **Auto Confirm User** 켠다
2. SQL Editor 에서 **`supabase/dg_admin.sql`** 실행 — 관리자 표시와 관리자 전용 함수.
   3번의 `v_email` 을 방금 만든 메일로 고쳐서 실행한다 (고친 것은 커밋하지 않는다).
   메일이 틀리면 오류로 멈춘다. 끝의 결과에 그 메일이 나오고 `dg_admin` · `confirmed` 가 `true` 여야 한다
3. (앱 v134 가 사이트에 나간 뒤) **`supabase/dg_admin_lock.sql`** 실행 — 나이 · 담당교역자 열을
   관리자만 읽게 잠근다. ⚠️ 그 전에 실행하면 조회 화면이 죽는다 (v133 은 `select=*` 로 읽는다)
4. (권장) Authentication 설정에서 새 가입(Sign up)을 끈다. 켜져 있어도 가입한 사람이 관리자가 될
   수는 없지만(표시는 사용자가 못 바꾼다) 둘 이유가 없다

**비밀번호를 바꾸거나 잊었으면** 재설정 메일을 보내지 말고(이 앱에 그 링크를 받는 화면이 없다)
Authentication → Users 에서 **계정을 지우고 같은 메일로 다시 만든다.** 그다음 `dg_admin.sql` 3번을
다시 실행한다 — 새로 만든 계정에는 관리자 표시가 없다.

## 4-2. 조회를 서버로 (v135~)

조회 화면은 표를 직접 읽지 않고 DB 함수 `dg_lookup` 만 부른다. 명단 · 출결 · 김밥 · 과제 · 안내방 표는
관리자만 읽는다. 자세한 것은 `docs/HANDOVER.md` 함정 6-12.

1. SQL Editor 에서 **`supabase/dg_lookup.sql`** 실행 — 조회 함수와 틀린 시도 기록 표. 아무것도 안 막는다.
   `dg_admin.sql` 을 먼저 실행해 두어야 한다
2. (앱 v135 가 사이트에 나간 뒤) **`supabase/dg_lookup_lock.sql`** 실행 — 다섯 표를 관리자만 읽게 잠근다.
   ⚠️ 그 전에 실행하면 조회 화면이 죽는다 (v134 는 표를 직접 읽는다). 되돌리는 SQL 은 파일 끝에
3. GAS v35 재배포 (`scripts/gas/README.md`) — 조장만 · 자기 조만 저장

## 4-3. 기수 마무리 백업 (v142~)

SQL Editor 에서 **`supabase/dg_archive.sql`** 실행 — 시트의 탭을 줄 그대로 담는 표 둘. 관리자만 읽는다.
`dg_admin.sql` 을 먼저 실행해 두어야 한다. 쓰는 차례는 `docs/NEW_COURSE.md`.

## 4-4. 김밥 신청 받기 (v143~)

1. SQL Editor 에서 **`supabase/dg_lunch_request.sql`** 실행 — 받는 때 · 기간 · 안내 메모 · 신청을 담는 표 넷과 함수.
   결과 네 줄의 `anon_can_read` · `admin_can_read` 가 모두 `false` 여야 한다 (함수로만 나간다).
   `dg_admin.sql` · `dg_lunch.sql` 을 먼저 실행해 두어야 한다
2. **`supabase/dg_lookup.sql`** 을 **다시** 실행 — 조장에게 기간 · 메모 · 자기 조 신청을 실어 준다. 앱 v141 도 그대로 돈다
3. 앱 v143 이 사이트에 나간 뒤 GAS v37 재배포 (`scripts/gas/README.md`)

처음은 닫혀 있어 조장 화면은 그대로다. 규칙은 `docs/RULES.md` '김밥 신청 받기'.
**계좌번호는 관리자 화면의 안내 메모에만 적는다** — 코드 · 문서 · 커밋에 적지 않는다.

이 SQL 들은 `npm test` 의 `verify-db` 가 이 기계의 Postgres 로 실제로 돌려 본다.

## 5. 동기화 — dry-run 먼저

Actions → **시트 → DB 동기화** → Run workflow

1. **`dry_run` 체크**하고 실행 → 인원 수·위치·안내방 건수, "건너뜀" 명단 확인
2. 숫자가 맞으면 체크 해제하고 다시 실행

이후 **2시간마다** 자동으로 돈다 (Supabase 7일 pause 방지 겸용).

과제·김밥·명단은 이 워크플로로만 DB 에 들어온다 — GAS 의 10분 트리거는
출석만 민다. 하루 한 번이던 때는 낮에 낸 과제가 다음 날까지 앱에 안 보였다.

---

## 알아둘 것

**동기화는 upsert 만 한다.** 시트에서 지운 행은 DB 에 남는다.
시트를 정리했으면 DB 쪽도 지우고 다시 동기화해야 맞는다.
단 **인원은 삭제하지 않고 `status='inactive'`** 로 내린다 — 이력을 잃지 않으려는 것.

**출석은 이번 범위 밖이다.** 원본은 시트이고 쓰기는 GAS 로 간다.
`dg_attendance` 는 시트를 비추기만 한다. DB 값은 시트보다 뒤처질 수 있으므로
(워크플로 2시간 · GAS 트리거 10분), 조원 명단을 열 때는 시트에서 다시 읽는다.

**캐시 버전.** 프론트엔드 파일을 고쳤으면 배포 전에 이것 하나만 돌린다.

```
npm run bump
```

저장소 전체의 `?v=` 와 `sw.js` 의 `CACHE_VERSION` 을 한 번에 올리고, 빠진 곳이
없는지 스스로 확인한다. **손으로 고치지 말 것** — 한 곳만 빠뜨려도 그 파일만
옛것이 나오고, 원인을 찾는 데 오래 걸린다.

`npm run bump:check` 는 올리지 않고 어긋난 곳만 알려준다.

**저장소가 public 이다.** 실명·전화번호가 든 파일을 커밋하지 않는다.
Actions 로그도 누구나 볼 수 있다는 점을 감안할 것.
