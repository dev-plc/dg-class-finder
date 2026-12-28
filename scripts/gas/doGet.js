// DGfinder — Google Apps Script 전체 코드 (v39)
//
// ===========================================================================
// ⚠️ 붙여넣는 곳: **dev 계정의 독립 Apps Script 프로젝트**
//    출석부(DB) 시트에 붙은 GAS(시트 → 확장 프로그램 → Apps Script)가 **아니다.**
//    그쪽은 scripts/gas/sheet-bound/ 이고 배포가 없다. 이 파일을 거기에 붙이면
//    아무 일도 안 일어나고, 앱·동기화는 옛 버전을 계속 부른다.
//
//    - 열 때: dev 계정으로 script.google.com → 이 프로젝트 (SHEET_ID 로 시트를 연다)
//    - 바꾼 뒤: 배포 관리 → ✏️ → 새 버전 (아래)
//    - 10분 트리거(DG_pushToDb)도 이 프로젝트의 ⏰ 트리거에 있다
//    - 아래 DG_addMenu 의 'DGfinder' 메뉴는 독립 프로젝트에서는 시트에 안 붙는다.
//      DG_checkHomeworkIds · DG_installTrigger · DG_pushToDb 는 이 프로젝트 편집기에서
//      함수를 골라 ▶ 실행한다
//
//    **새 버전을 적을 때마다** 아래 버전 기록 첫 줄에 붙여넣을 곳을 함께 적는다
//    ('vNN — dev 계정 독립 프로젝트'). 두 프로젝트를 헷갈려 엉뚱한 쪽을 고친 일이 있다.
// ===========================================================================
//
// 이 파일은 GAS 에디터에 붙여넣는 내용의 사본이다 (버전 관리용).
// 고칠 일이 있으면 여기서 고치고 GAS 로 옮긴 뒤, 반드시 아래 방식으로 재배포한다.
//
//   배포 → 배포 관리 → 기존 배포의 ✏️ → 버전 "새 버전" → 배포
//
// "새 배포" 를 누르면 URL 이 새로 생겨 GitHub Secrets 에 든 옛 URL 이 404 가 난다.
// URL 은 반드시 /exec 로 끝나야 한다. /dev 는 본인만 접근할 수 있어 Actions 에서 404 다.
//
// ---------------------------------------------------------------------------
// 구조: 원본은 시트 하나. DB 는 버려도 되는 사본.
//
//   앱에서 출석 체크 → doPost → ① 시트에 쓴다 (여기까지 됐으면 데이터는 안전)
//                              → ② DB 에 민다 (실패해도 잃는 것이 없다)
//   시트를 사람이 직접 고침  → 10분 트리거 pushToDb 가 DB 를 맞춘다
//   앱 조회                  → Supabase 를 직접 읽는다 (빠르다)
//
// 두 곳에서 쓰면 어느 쪽이 최신인지 판단할 근거가 사라진다. 그래서 쓰기는
// 언제나 시트로 모으고, DB 는 비추기만 한다. 어긋나도 다음 밀어넣기가 맞춘다.
// ---------------------------------------------------------------------------
//
// v39 — dev 계정 독립 프로젝트
//   - **기수 마무리 백업이 보기용 시트의 주차 탭도 담는다.** 지난 주차의 결석 사유는 보기용에만 있다
//     (작업 시트의 9~35강 탭은 2026-12-28 에 옮기고 지웠다. 1~8강은 처음부터 보기용에만 있다).
//       · 이름에 'N강' 이 든 탭 전부 — '결석자(9강)' · '1강 출석부_260329'. 같은 이름이 작업 시트에 있으면 작업 시트 것
//       · 어느 파일인지는 시트 메뉴 '보기용 시트 지정' 이 남긴 것을 읽는다(dgArchive.gs v12). 여기에 따로 적을 것은 없다
//       · 지정이 없거나, 지난 기수에 지정한 것이거나, 못 열면 **백업을 시작하지 않고** 까닭을 알린다
//   - ⚠️ **보기용 시트의 공유에 이 프로젝트의 계정(dev)이 있어야 한다** ('뷰어' 면 된다).
//   - ⚠️ dgArchive.gs v12 를 붙여넣고 '보기용 시트 지정' 을 한 번 한 뒤에 쓴다. 앱 v156 은 이보다 옛 버전이면 백업을 안 한다.
//
// v38 — dev 계정 독립 프로젝트
//   - **온라인 성도의 현장참석** — action:'onsite'. 온라인 조의 사람이 현장 모임에 온 것을 '현장참석' 탭에 적고,
//     그 사람의 출석 칸에 O 를 넣고, 출석부(DB) A열에 'O1, C3(현장:26,29강)' 을 쌓는다. 이어서 DB(dg_onsite)에 넣는다.
//       · 탭이 없으면 만든다. 출석부(DB) 의 강의명 · 날짜 두 줄을 그대로 옮긴다
//       · 현장조의 조장은 '현장 참석' 만. 사전 배정 · 현장조 바꾸기는 관리자만 (규칙은 docs/RULES.md)
//       · 앱에서 이름으로 찾아 더한 분은 뒤 4자리를 모르므로 DB 의 고유 번호(uuid)로 온다 — 동명이인이 섞이지 않는다
//       · 체크하기 전의 출석 값은 '현장참석' 탭 칸의 메모에 적어 둔다. 풀면 그 값으로 되돌린다
//   - doGet 이 그 탭도 읽어 준다(onsite). 손으로 고친 것이 다음 동기화 때 DB 에 들어간다.
//   - ⚠️ 앱 v145 보다 **먼저 올려도 된다.** supabase/dg_onsite.sql 이 먼저 있어야 한다.
//
// v37 — dev 계정 독립 프로젝트
//   - **김밥 신청 저장** — action:'lunch'. 조장이 앱에서 출석과 함께 넣은 신청을 DG신청 탭에 적고
//     이어서 DB(dg_lunch_requests · dg_lunch)에 넣는다. 관리자 화면 '김밥 신청' 탭도 이것을 쓴다.
//       · 조장은 **자기 조만 · 받는 동안만 · 정해진 주만.** 받는 중인가는 DB 함수 dg_lunch_window 가 정한다
//       · 관리자 토큰이 있으면 마감 뒤에도, 다른 주로도 고칠 수 있다
//       · 적는 꼴은 폼과 같다('3월' · '5강만,6강만'). 뺄 때는 줄을 지우지 않고 '미신청' 으로 바꾼다
//       · 같은 것을 두 번 저장해도 줄이 늘지 않는다
//   - 조장 · 자기 조 확인을 함수(DG_denyNotTutor_)로 떼어 출석 저장과 같이 쓴다. 출석 쪽 동작은 그대로다.
//   - ⚠️ 앱 v143 보다 **먼저 올려도 된다** (옛 앱은 이 기능을 안 부른다). 뒤에 올리면 그 사이
//     김밥 저장만 '옛 버전' 안내로 실패한다. supabase/dg_lunch_request.sql 이 먼저 있어야 한다.
//
// v36 — dev 계정 독립 프로젝트
//   - **기수 마무리 백업** — action:'archive'. 시트의 탭을 줄 그대로 DB(dg_archive)에 담는다.
//     관리자 화면 '기수 마무리 · DB 백업' 버튼이 부른다. 관리자 토큰이 없으면 거절한다.
//       step:'start'  담을 탭 목록을 정하고 백업 번호(run)를 만든다
//       step:'tab'    탭 하나를 담고 **다시 읽어 한 줄씩 견준다** (같은 탭을 또 불러도 된다)
//       step:'finish' 빠진 탭이 없으면 끝 표시를 하고, 시트에 '무엇을 담았는지'를 적어 둔다
//     탭마다 나눠 부르는 것은 한 번에 하면 실행 한도(6분)에 걸리기 때문이다.
//   - 시트의 내용은 바꾸지 않는다. 끝 표시만 문서 메타데이터(DG_ARCHIVE_STAMP_KEY)에 적는다 —
//     시트에 붙은 dgArchive.gs 의 '비우기' 가 그것을 보고, 그 뒤로 바뀐 것이 있으면 비우지 않는다.
//   - ⚠️ supabase/dg_archive.sql 을 먼저 실행해야 한다. 앱 v142 와는 어느 쪽이 먼저여도 된다.
//
// v35 — dev 계정 독립 프로젝트 (2026-11-23 배포)
//   - **출석 저장은 조장만, 자기 조만.** 예전에는 이름+뒤 4자리만 맞으면 누구의 출석이든
//     O/X 로 쓸 수 있었다 (명단이 공개여서 그 값은 누구나 알았다).
//     앱(v135~)이 **저장하는 사람**을 body.by = { name, phone } 으로 보낸다. 시트 명단에서
//       · 그 사람이 있고, role 에 조장 · 서브튜터 · 관리자가 들고 (DG_isTutorRole_)
//       · 저장하려는 사람이 **전부 그 사람과 같은 team** 일 때만 쓴다.
//     아니면 code:'not-tutor' 로 돌려보내고 아무것도 안 쓴다.
//     관리자 로그인 토큰(v34)이 있으면 조와 상관없이 쓴다 (관리자 화면).
//   - 이미 읽어 둔 시트 값(잠금 안)에서 team · role 열을 본다 — 왕복이 늘지 않는다.
//     그 두 열을 못 찾으면 확인할 길이 없으므로 **거절한다** (열어 두지 않는다).
//   - ⚠️ 조장 확인은 이름+뒤 4자리뿐이다 (비밀번호를 따로 두지 않기로 했다). 조장의 이름과
//     번호를 **아는 사람**은 그 조장처럼 저장할 수 있다. 막는 것은 명단을 모르는 바깥 사람이다.
//   - ⚠️ 앱 v135 가 사이트에 나간 **뒤에** 배포할 것. v134 는 by 를 안 보내서, 이 버전을
//     먼저 올리면 조장 화면의 저장이 전부 거절된다.
//
// v34 — dev 계정 독립 프로젝트 (2026-11-15 배포)
//   - **동기화 실행과 출석 기록 지우기는 관리자만.** doPost 는 누구나 부를 수 있어서,
//     주소만 알면 동기화를 돌리고 지난 회차 기록을 빈칸으로 지울 수 있었다.
//     앱(v134~)이 관리자 로그인 토큰을 body.token 으로 함께 보내고, DG_isAdmin_ 이
//     그 토큰을 Supabase 에 물어 관리자 표시(app_metadata.dg_admin)를 확인한다.
//       action:'sync'            → 관리자 토큰이 없으면 code:'admin-required'
//       빈 값('')이 든 출석 저장  → 관리자 토큰이 없으면 code:'admin-required' (아무것도 안 쓴다)
//       O/X 만 든 출석 저장       → 예전처럼 토큰 없이도 된다 (조장 화면)
//     확인 결과는 5분 캐시한다 — 저장마다 왕복이 늘지 않게.
//   - ⚠️ **O/X 쓰기는 여전히 누구나 할 수 있다.** 조장에게는 계정이 없다. 이것을 닫으려면
//     조장 확인을 서버로 옮겨야 한다 (docs/HANDOVER.md '알려진 한계').
//   - ⚠️ 앱 v134 가 사이트에 나간 **뒤에** 배포할 것. v133 은 토큰을 안 보내서, 이 버전을
//     먼저 올리면 관리자 화면의 동기화 버튼과 '전체 지우기' 가 거절된다.
//
// v33 — dev 계정 독립 프로젝트 (2026-11-13 배포)
//   - **읽기(doGet)에 열쇠를 건다.** 이 주소는 앱 코드에 적혀 있어 누구나 아는데,
//     열쇠 없이 부르면 명단 · 전 회차 출결 · 김밥 · 과제 내용이 통째로 나왔다.
//     앱은 v131 부터 doGet 을 부르지 않는다(출결을 DB 에서 읽는다) — 부르는 것은
//     GitHub 동기화 하나뿐이라, 그쪽만 열쇠를 들고 오면 된다.
//       스크립트 속성 DG_READ_KEY  =  GitHub Secret GAS_READ_KEY  (같은 값)
//     ?key=… 가 속성과 같을 때만 읽어 준다. 시트를 열기 **전에** 본다.
//   - **속성이 없으면 예전처럼 열려 있다.** 배포 순서를 강제하지 않으려는 것이다 —
//     v33 을 먼저 올려도, Secret 을 먼저 넣어도 동기화가 안 깨진다.
//     **잠기는 것은 DG_READ_KEY 를 넣는 순간**이다 (재배포 필요 없음).
//     DG_authorizeAndCheck 가 지금 잠겨 있는지 알려 준다.
//   - doPost(출석 저장 · 동기화 실행)는 그대로다 — 앱이 쓰는 길이라 열쇠를 걸 수 없다.
//
// v32 — dev 계정 독립 프로젝트 (2026-11-07 배포)
//   - **시트를 먼저 고친 칸을 덮지 않는다** — 저장 요청의 사람마다 seen(앱 화면에
//     띄웠던 값)을 받아, 시트의 지금 칸과 다르면 쓰지 않고 changed 로 돌려준다.
//     앱(v131~)은 출결을 DB 에서 읽는데 DB 는 시트보다 최대 10분 뒤처진다
//     (10분 트리거). 그 사이 시트에 손으로 넣은 O 를 앱은 빈칸으로 보여주고,
//     조장이 그대로 저장하면 X 가 나가 **시트의 O 가 말없이 덮였다.**
//     이미 잡고 있는 잠금 안에서 견주므로 왕복이 늘지 않는다.
//     seen 을 안 보내는 옛 화면에는 예전처럼 쓴다. 보내려는 값이 이미 시트에
//     있으면(같은 값) 막을 까닭이 없으므로 쓴다.
//   - 전원이 changed 여도 실패가 아니다 (success: true, saved: 0).
//
// v31
//   - **머리글 줄을 위 10줄까지 찾는다** (예전 5줄). 김밥 탭 위에 줄이 하나 더
//     붙어 id 머리글이 6행으로 밀리자 김밥 탭을 통째로 못 읽었다. 동기화는
//     김밥을 넣지도 지우지도 못한 채 열흘을 돌았다 — 새 신청은 안 들어오고
//     취소는 안 빠졌다(2026-10). 출석부·저장·과제 점검도 같은 함수를 쓴다.
//   - **김밥을 못 읽으면 왜인지 같이 준다** — lunchReason
//     ('no-sheet' · 'no-header' · 'no-dates'). 예전에는 빈 값만 줘서 동기화
//     로그에 엉뚱한 안내('v21 로 재배포 필요')만 찍혔다.
//   - **결과 카드의 김밥(kimbapMap)이 회차별 김밥에서 고른다.** 같은 탭을 제
//     해석으로 따로 읽던 30줄을 걷어냈다 — 한쪽만 고장 나 카드는 맞아 보이는데
//     목록·출석부만 얼어붙는 일이 없다. 김밥 탭의 날짜 머리글은 예전에 카드 쪽이
//     받아 주던 꼴('2026. 10. 18' · '10/18(토)')도 받는다. 출석부 탭은 그대로다.
//
// v30
//   - **결과 카드의 김밥도 X 를 거른다.** v25 에서 'X 를 신청으로 읽던' 것을
//     고쳤는데 DG_readLunchByDate 만 고쳤다. doGet 안의 kimbapMap(결과 카드
//     한 줄, 조 요약의 🍙 N, 조원 명단의 🍙 가 쓰는 값)은 아직 '값이 있기만
//     하면 O' 였다. 안 한다고 X 를 적은 사람이 대상자로 세어져 김밥을 그만큼
//     더 시킨다. 두 자리가 DG_isLunchApplied 하나를 같이 쓰게 했다.
//
// v29
//   - 메뉴에 '과제 아이디 점검'. 폼에 적은 아이디가 명단과 안 맞으면 그 사람의
//     과제가 조용히 버려지는데, 지금까지는 GitHub 워크플로 로그에만 남았다.
//     저장소가 public 이라 그 로그에 실명을 적을 수 없어 건수만 남기게 됐고,
//     그러면 누구를 고쳐야 할지 알 수 없다. 시트 안에 적으면 둘 다 풀린다 —
//     이름을 봐도 되는 자리이고, 고칠 대상(폼·명단)도 여기 있다.
//     '과제ID점검' 탭에 갈래별로 적는다: 번호가 다름 · 이름 한 글자 차이 ·
//     명단에 없음. 갈래마다 손볼 곳이 다르다.
//
// v28
//   - 아이디를 한 규칙으로 다듬는다 (DG_normalizeId_). 과제·김밥 탭 아이디는
//     손입력과 폼 응답이 섞여 '김도현 5326' · '김도현-5326' · '김도현(5326)' ·
//     '김도현５３２６' 처럼 제각각 들어온다. 기호만 지우면 전각 숫자는 통째로
//     사라져 이름만 남고, 명단과 짝이 안 맞아 조용히 버려졌다.
//     전각을 반각으로 바꾸고 자모를 합친 뒤 한글·영문·숫자만 남긴다.
//     ⚠️ 아이디를 만들고 맞추는 자리 전부(출석부·김밥·과제·저장·밀어넣기)에 넣었다.
//
// v27
//   - 인원마다 pastor(담당교역자)를 담는다. 결석 현황을 교역자별로 갈라 보려는
//     것. 열 이름은 '담당교역자 · 교역자 · pastor · 담당' 을 차례로 찾는다.
//     ⚠️ 이 탭의 다른 개인정보 열(연락처 · 결혼 등)은 여전히 내보내지 않는다.
//
// v26
//   - 인원마다 sheetRow(출석부 시트의 줄 번호)를 담는다. 앱의 명단 차례를
//     시트와 똑같이 맞추려는 것. 예전에는 'No.' 열로 정렬했는데, 그 칸이 비어
//     있거나 조를 다시 짜면서 어긋나 있으면 그 사람만 명단 끝으로 밀렸다.
//
// v25
//   - 김밥 칸을 O/X 로 읽는다. 예전에는 **값이 있기만 하면 신청**으로 봐서
//     X 도 신청으로 세어졌다 (시트 1명 → 화면 3명). 빈칸과 부정 표기(X · - · 0
//     · 취소 …)만 걸러내고 나머지는 그대로 신청으로 둔다.
//   - lunchDates 를 함께 내려준다. 김밥 시트에서 읽은 회차 목록이라,
//     동기화가 '시트에서 지워진 신청' 을 DB 에서 지울 수 있다. 신청자가 하나도
//     없는 회차도 들어간다 — 그래야 전원 취소된 회차도 비울 수 있다.
//
// v24
//   - doPost 가 { action: "sync" } 를 받으면 GitHub Actions 의 동기화 워크플로를
//     실행한다. 관리자가 시트를 고친 직후 GitHub 에 들어가지 않고 앱에서 누른다.
//     토큰은 스크립트 속성에 두고 앱에는 두지 않는다 — 앱 JS 는 누구나 읽는다.
//   - 잠금(LockService)을 잡기 전에 처리한다. 동기화는 시트를 건드리지 않으므로
//     출석 저장이 진행 중이어도 막힐 이유가 없다.
//   - DG_authorizeAndCheck() — 시트·외부요청·GitHub 를 한 번에 점검한다.
//     doGet/doPost 는 URL 로 불려서 승인 창을 띄울 자리가 없다. 사람이 편집기에서
//     한 번 실행해 승인해야 한다. ⚠️ appsscript.json 의 oauthScopes 도 봐야 한다
//     (scripts/gas/appsscript.json 참고). 목록에 없는 권한은 요청조차 하지 않는다.
//
// v23
//   - 인원에 age 를 담는다. 관리자 화면이 쓰는 값이라 명시적으로 하나만 더한다
//     (Tel · 연락처 · 결혼 같은 열은 그대로 내보내지 않는다).
//
// v22
//   - 회차 이름을 sessions[].label 로 내려준다. 날짜 헤더 바로 윗줄에 적힌 값을
//     쓰고, 그 줄이 통째로 비어 있을 때만 순서대로 'N강' 을 매긴다.
//     (라이브 시트에는 '자유교제' 가 끼어 있어 순번으로는 뒤가 밀린다)
//   - sessionNamesFromSheet 로 어느 쪽을 썼는지 알린다.
//
// v21
//   - 김밥을 회차별로 준다 (lunchByDate). 예전에는 오늘 이후 가장 가까운 열
//     하나만 읽어서 결과 카드의 O/X 한 줄밖에 못 만들었다.
//
// v20
//   - '과제제출' 탭을 읽어 homework 로 내려준다.
//   - 헤더 행을 1행으로 못박지 않고 윗 6행에서 찾는다 (다른 탭과 같은 방식).
//   - '2026. 3. 28 오전 8:28:40' 형식의 타임스탬프를 직접 읽는다.
//     new Date() 가 못 읽어서 그냥 두면 제출 시각이 통째로 비고 정렬이 무너진다.
//
// v19
//   - doPost 가 session(YYYY-MM-DD) 을 받는다. 서버 시계로 오늘을 짐작하지 않는다.
//     (10일에 9일 출석을 찍으면 10일 열이 새로 생기던 문제)
//   - 없는 회차에는 쓰지 않는다. 열을 멋대로 만들지 않는다.
//   - batch 로 여러 명을 한 번에. 바뀐 사람만 보낸다.
//   - LockService — 동시 저장에 기록이 사라지지 않게.
//   - 상태값 검증 — 배포 URL 은 인증이 없다. 허용한 값만 통과시킨다.
//   - 시트에 쓴 뒤 Supabase 에 민다. push 가 실패해도 저장은 성공으로 응답한다.
//   - pushToDb() — 10분 트리거용. 시트와 DB 를 비교해 다른 칸만 민다.
//   - 회차 날짜를 GAS 가 YYYY-MM-DD 로 확정해 내려준다. 앱도 동기화도
//     MM/DD 에서 연도를 추측하지 않는다.
//   - 전역 이름에 DG_ 접두어. 같은 프로젝트의 다른 .gs 와 이름이 겹치면
//     나중에 읽힌 쪽이 조용히 이긴다.
//
// ⚠️ 이 파일에 onOpen 을 정의하지 말 것. 한 프로젝트에 onOpen 은 하나만 살고
//    둘이면 하나가 조용히 진다. 메뉴가 필요하면 기존 onOpen 안에서
//    DG_addMenu(ui) 를 부르게 한다.

var DG_VERSION = 39;

var DG_SHEET_ID = "1esF3oBjGq1PPMHae__LZNRgEvlwxVmNW4Ciz-qjM0zE";
var DG_TAB_ROSTER = "출석부(DB)";
var DG_TAB_LINKS = "DG링크";
var DG_TAB_LUNCH = "김밥";
var DG_TAB_HOMEWORK = "과제제출";
var DG_TAB_REQUEST = "DG신청";      // 김밥 신청 원본 (v37 부터 앱이 여기에 적는다)
var DG_TAB_ONSITE = "현장참석";      // 온라인 성도의 현장참석 (v38. 없으면 첫 저장 때 만든다)

// 앱이 쓸 수 있는 상태값. 여기 없는 값은 거부한다.
//
// 시트에는 사람이 직접 넣은 다른 표기(이수 인정 등)가 있을 수 있다.
// 앱이 그런 칸을 O/X 로 덮어쓰지 못하게 막는 것이 이 목록의 목적이다.
var DG_ALLOWED_STATUS = ['O', 'X', ''];

// 한 번에 저장할 수 있는 인원 수. 조 하나를 넘길 이유가 없다.
var DG_MAX_BATCH = 100;

// 시트 → DB 동기화 워크플로. 스크립트 속성으로 덮어쓸 수 있다.
var DG_GH_REPO_DEFAULT = "dev-plc/dg-class-finder";
var DG_GH_WORKFLOW_DEFAULT = "sync-db.yml";   // .github/workflows/ 안의 파일명 (화면 제목 아님)
var DG_SYNC_MIN_INTERVAL_MS = 60 * 1000;

// 스크립트 속성 (파일 → 프로젝트 설정 → 스크립트 속성)
//   DG_SUPABASE_URL         https://xxxx.supabase.co
//   DG_SUPABASE_SERVICE_KEY service_role 키. 절대 코드나 저장소에 두지 말 것.
//   DG_START_YEAR           첫 회차의 연도 (예: 2025). 없으면 올해로 본다.
//   DG_GH_TOKEN             GitHub fine-grained 토큰 (Actions: Read and write 하나면 된다).
//                           역시 코드나 저장소에 두지 말 것.
//   DG_GH_REPO              owner/repo. 없으면 DG_GH_REPO_DEFAULT.
//   DG_GH_WORKFLOW          워크플로 파일명. 없으면 DG_GH_WORKFLOW_DEFAULT.
function DG_prop(key) {
  return PropertiesService.getScriptProperties().getProperty(key) || '';
}

function DG_json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ===========================================================================
// 시트 읽기 도우미
// ===========================================================================

// 헤더 행을 찾는다 ('id' 가 있는 첫 줄).
/**
 * 머리글 줄 — 'id' 라고 적힌 칸이 있는 첫 줄.
 *
 * ⚠️ **위 10줄까지 찾는다.** 예전에는 5줄이었는데, 김밥 탭 위에 안내 줄이 하나
 * 더 붙어 id 머리글이 6행으로 밀리자 김밥 탭 전체를 못 읽게 됐다. 동기화는
 * 김밥을 넣지도 지우지도 못한 채 열흘을 돌았다(2026-10).
 *
 * 넓혀도 안전하다 — 칸 값이 **정확히 'id'** 여야 하므로 데이터 줄(아이디는
 * '김도현5326' 꼴)과 헷갈릴 일이 없다. 출석부·김밥·저장·과제 점검이 함께 쓴다.
 */
var DG_HEADER_SCAN_ROWS = 10;

function DG_findHeaderRow(values) {
  for (var i = 0; i < Math.min(DG_HEADER_SCAN_ROWS, values.length); i++) {
    var lowered = values[i].map(function (h) { return String(h).trim().toLowerCase(); });
    if (lowered.indexOf('id') !== -1) return i;
  }
  return -1;
}

/**
 * 헤더 행을 찾는다 (주어진 낱말 중 하나가 들어 있는 첫 줄).
 * 시트 위에 제목·안내문이 한두 줄 붙는 일이 흔해서 1행으로 못박지 않는다.
 */
function DG_findHeaderRowBy(values, needles) {
  for (var i = 0; i < Math.min(6, values.length); i++) {
    var row = values[i].map(function (h) { return String(h).trim().toLowerCase(); });
    for (var c = 0; c < row.length; c++) {
      for (var n = 0; n < needles.length; n++) {
        if (row[c].indexOf(needles[n]) !== -1) return i;
      }
    }
  }
  return -1;
}

/**
 * 제출 시각을 'yyyy-MM-ddTHH:mm:ss' 로.
 *
 * 폼 응답은 보통 진짜 Date 로 들어오지만, 시트를 복사·붙여넣기 하면 글자가 된다.
 * '2026. 3. 28 오전 8:28:40' 은 new Date() 가 못 읽어서 그냥 두면 시각이
 * 통째로 비고 정렬도 무너진다.
 */
function DG_parseWhen(value, tz) {
  if (value instanceof Date) return Utilities.formatDate(value, tz, "yyyy-MM-dd'T'HH:mm:ss");

  var s = String(value == null ? '' : value).trim();
  if (!s) return '';

  var m = s.match(/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?(?:\s*(오전|오후))?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    var h = parseInt(m[5], 10);
    if (m[4] === '오후' && h < 12) h += 12;
    if (m[4] === '오전' && h === 12) h = 0;
    var d = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10),
                     h, parseInt(m[6], 10), parseInt(m[7] || '0', 10));
    if (!isNaN(d.getTime())) return Utilities.formatDate(d, tz, "yyyy-MM-dd'T'HH:mm:ss");
  }

  var p = new Date(s);
  return isNaN(p.getTime()) ? '' : Utilities.formatDate(p, tz, "yyyy-MM-dd'T'HH:mm:ss");
}

// 날짜 헤더를 'MM/DD' 로 통일한다. '9/6' · '09/06' · 진짜 Date 가 섞여 온다.
function DG_headerToMMDD(value, tz) {
  if (value instanceof Date) return Utilities.formatDate(value, tz, 'MM/dd');
  var m = String(value).trim().match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!m) return '';
  return ('0' + m[1]).slice(-2) + '/' + ('0' + m[2]).slice(-2);
}

/**
 * 회차 목록. 연도를 여기서 확정한다.
 *
 * 헤더 칸이 진짜 날짜 값이면 연도를 이미 알고 있으므로 그대로 쓴다.
 * 알고 있는 것을 버리고 추측할 이유가 없다.
 *
 * 글자로 적힌 'MM/DD' 만 추측이 필요하다. 전부 같은 해로 보면 11월에 시작해
 * 1월에 끝나는 학기가 뒤집히므로(01/25 가 11/02 보다 앞서게 된다),
 * 열 순서를 시간순으로 보고 달이 작아지는 지점에서 해가 바뀐 것으로 판단한다.
 * 기준 연도는 앞선 날짜 칸에서 이어받고, 하나도 없으면 올해로 본다.
 * 스크립트 속성 DG_START_YEAR 로 못박을 수도 있다 (보통은 둘 필요 없다).
 *
 * @returns [{ key:'11/02', date:'2025-11-02', col: 열인덱스(0부터) }, ...]
 */
function DG_buildSessions(headerRow, tz, opts) {
  var forcedYear = parseInt(DG_prop('DG_START_YEAR'), 10) || null;
  // 김밥 탭만 너그럽게 읽는다 (DG_readLunchByDate). 출석부 탭은 예전과 **똑같이**
  // 읽어야 한다 — 거기서 무시되던 머리글이 갑자기 회차로 잡히면 회차 목록이 바뀐다.
  var lenient = !!(opts && opts.lenient);

  var out = [];
  var seen = {};
  var year = forcedYear;   // null 이면 첫 날짜 칸이나 올해에서 받아온다
  var prevMonth = null;

  for (var c = 0; c < headerRow.length; c++) {
    var raw = headerRow[c];
    var key = '';
    var iso = '';

    if (raw instanceof Date) {
      // 연도를 아는 경우. 추측하지 않는다.
      key = Utilities.formatDate(raw, tz, 'MM/dd');
      iso = Utilities.formatDate(raw, tz, 'yyyy-MM-dd');
      if (!forcedYear) year = parseInt(iso.slice(0, 4), 10);
      prevMonth = parseInt(key.slice(0, 2), 10);
    } else {
      var text = String(raw).trim();
      var m = text.match(/^(\d{1,2})\/(\d{1,2})$/);
      var givenYear = null;
      if (!m && lenient) {
        // 결과 카드(예전 kimbapMap)가 따로 받아 주던 꼴을 목록도 받는다 — 같은 탭을
        // 두 함수가 다르게 읽으면 카드는 맞는데 목록·출석부만 얼어붙는다.
        //   '2026. 10. 18'  연도가 적힌 것
        //   '10/18(토)'     뒤에 글자가 붙은 것 (앞은 반드시 날짜로 시작)
        var ymd = text.match(/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/);
        if (ymd) {
          givenYear = parseInt(ymd[1], 10);
          m = [ymd[0], ymd[2], ymd[3]];
        } else {
          m = text.match(/^(\d{1,2})\/(\d{1,2})(?!\d)/);
        }
      }
      if (!m) continue;
      var month = parseInt(m[1], 10);
      var day = parseInt(m[2], 10);

      if (givenYear !== null) {
        // 연도가 적혀 있으면 추측하지 않는다 — Date 칸과 같다.
        if (!forcedYear) year = givenYear;
      } else if (year === null) {
        year = new Date().getFullYear();
      } else if (prevMonth !== null && month < prevMonth) {
        year++;   // 12 → 01
      }
      prevMonth = month;

      key = ('0' + month).slice(-2) + '/' + ('0' + day).slice(-2);
      // 연도가 적힌 칸은 그 연도를 쓴다 — Date 칸이 자기 연도를 쓰는 것과 같다.
      // (DG_START_YEAR 로 연도를 못박았어도 적힌 연도가 이긴다.)
      iso = (givenYear !== null ? givenYear : year) + '-'
          + ('0' + month).slice(-2) + '-' + ('0' + day).slice(-2);
    }

    if (!key || seen[key]) continue;
    seen[key] = true;
    out.push({ key: key, date: iso, col: c });
  }
  return out;
}

function DG_todayISO(tz) {
  return Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
}

/**
 * 회차 이름. 과제의 '몇 강인가요?' 와 견주어 붙이는 데 쓴다.
 *
 * 날짜 헤더 바로 윗줄에 '1강' · '교리1' 처럼 적어 두면 그 값이 우선한다.
 * 없으면 순서대로 'N강' 을 매긴다 (아래 설명 참고).
 *
 * @returns { map: { '2026-08-09': '18강', ... }, fromSheet: true|false }
 */
function DG_readSessionLabels(values, headerRowIdx, sessions) {
  var out = {};
  var fromSheet = false;

  if (headerRowIdx > 0) {
    var above = values[headerRowIdx - 1];
    if (above) {
      for (var i = 0; i < sessions.length; i++) {
        var label = String(above[sessions[i].col] == null ? '' : above[sessions[i].col]).trim();
        if (label) { out[sessions[i].date] = label; fromSheet = true; }
      }
    }
  }

  // 시트에 강의명 줄이 없으면 순서대로 'N강' 을 매긴다.
  //
  // 과제의 '몇 강인가요?' 값이 곧 강의명('1강' · '2강')이고, 날짜 열은 실제로
  // 있었던 회차만 담고 있다. 그래서 N번째 열이 N강이 된다.
  //
  // ⚠️ 강의가 아닌 주(수련회 등)가 날짜 열로 섞여 있으면 번호가 그만큼 밀린다.
  //    그럴 때는 날짜 헤더 윗줄에 강의명을 직접 적으면 그 값이 우선한다.
  if (!fromSheet) {
    for (var j = 0; j < sessions.length; j++) out[sessions[j].date] = (j + 1) + '강';
  }

  return { map: out, fromSheet: fromSheet };
}

/**
 * 김밥 신청 — 전 회차.
 *
 * 예전에는 '오늘 이후 가장 가까운 열' 하나만 읽었다. 결과 카드에 한 줄
 * 띄우는 데는 충분했지만, 회차별 이력을 보여주려면 전부 필요하다.
 *
 * @returns { '이민재6550': { '2026-08-09': 'O' }, ... }
 */
function DG_readLunchByDate(ss, tz) {
  var sheet = ss.getSheetByName(DG_TAB_LUNCH);
  var out = {};
  // dates 는 '이 회차를 시트에서 읽었다' 는 뜻이다. 신청자가 하나도 없는
  // 회차도 들어간다 — 동기화가 그 회차의 옛 신청을 지우는 근거로 쓴다.
  //
  // ⚠️ **못 읽었으면 왜 못 읽었는지 같이 돌려준다 (v31).** 예전에는 빈 값만
  // 돌려줘서, 동기화가 김밥을 통째로 건너뛰는데도 이유를 알 길이 없었다.
  // 실제로 2026-10 에 김밥 탭이 바뀐 뒤 열흘 동안 DB 의 김밥이 얼어 있었다 —
  // 새 신청은 안 들어오고 취소는 안 빠졌다. 로그에는 엉뚱한 안내만 찍혔다.
  var none = function (why) { return { byId: out, dates: [], reason: why }; };
  if (!sheet) return none('no-sheet');

  var values = sheet.getDataRange().getValues();
  // 머리글 줄 = 위 5줄 안에서 'id' 가 적힌 첫 줄 (DG_findHeaderRow).
  // 그래서 '머리글 줄이 없다' 와 'id 열이 없다' 는 같은 일이다.
  var headerIdx = DG_findHeaderRow(values);
  if (headerIdx === -1) return none('no-header');

  var header = values[headerIdx];
  var idIdx = header.map(function (h) {
    return String(h).trim().toLowerCase();
  }).indexOf('id');
  if (idIdx === -1) return none('no-header');

  // 날짜 열은 출석부와 같은 방식으로 읽되, 김밥 탭은 조금 너그럽게 (위 주석).
  var cols = DG_buildSessions(header, tz, { lenient: true });
  if (!cols.length) return none('no-dates');

  for (var r = headerIdx + 1; r < values.length; r++) {
    var id = DG_normalizeId_(values[r][idIdx]);
    if (!id) continue;

    var map = {};
    for (var c = 0; c < cols.length; c++) {
      var cell = values[r][cols[c].col];
      var val = cell instanceof Date
        ? Utilities.formatDate(cell, tz, 'yyyy-MM-dd')
        : String(cell == null ? '' : cell).trim();
      if (DG_isLunchApplied(val)) map[cols[c].date] = 'O';
    }
    out[id] = map;
  }
  return { byId: out, dates: cols.map(function (c) { return c.date; }) };
}

/**
 * 아이디를 한 규칙으로 다듬는다.
 *
 * 아이디는 '이름+전화뒷4' 를 기대하는데, 손입력과 폼 응답이 섞여 들어온다.
 *   '김도현 5326' · '김도현-5326' · '김도현(5326)' · '김도현５３２６'
 * 기호만 지우면 전각 숫자('５３２６')는 통째로 사라져 이름만 남는다. 그러면
 * 명단과 짝이 안 맞아 그 사람의 과제가 조용히 버려진다 — 오류가 안 나서
 * 아무도 알아채지 못한다.
 *
 * ⚠️ **아이디를 만드는 곳과 맞추는 곳 모두**에 써야 한다. 한쪽만 다듬으면
 * 오히려 더 어긋난다.
 */
function DG_normalizeId_(v) {
  var s = String(v == null ? '' : v);
  // 전각 → 반각 ('５３２６' → '5326', 'Ａ' → 'A')
  s = s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) {
    return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
  });
  // 자모가 풀린 채로 오면 한 글자로 합친다 ('ㄱㅣㅁ' → '김')
  if (s.normalize) s = s.normalize('NFC');
  // 한글·영문·숫자만 남긴다. 띄어쓰기·괄호·붙임표는 사람마다 달리 적는다.
  return s.replace(/[^a-zA-Z0-9가-힣]/g, '');
}

/**
 * 김밥 칸이 '신청' 인가.
 *
 * 예전에는 값이 있기만 하면 신청으로 봤다. 그래서 **X 도 신청으로 세어져**
 * 시트에는 한 명인데 화면에는 세 명으로 나왔다. 안 한다고 적은 것을 했다고
 * 읽으면 김밥을 그만큼 더 시킨다.
 *
 * 빈칸과 부정 표기만 걸러낸다. 그 밖의 표기(수량·메모 등)는 사람이 적어 둔
 * 뜻이 있을 수 있으므로 신청으로 남긴다.
 */
function DG_isLunchApplied(val) {
  var v = String(val == null ? '' : val).trim();
  if (!v) return false;
  return !/^(x|×|✕|✗|ｘ|n|no|0|영|-|－|ㅡ|–|—|\.|·|없음|안함|미신청|취소)$/i.test(v);
}

/**
 * 과제 제출 목록.
 *
 * 폼 응답 시트라 헤더 문구가 조금씩 바뀔 수 있어 부분 일치로 찾는다.
 *   타임스탬프 | Team | 아이디 | 연락처 | 성별 | 몇 강인가요? | 어떤 과제인가요? | 과제 및 소감문 제출
 *
 * '몇 강' 은 여기서 날짜로 바꾸지 않고 적힌 그대로 넘긴다.
 * 회차와 견주는 일은 앱이 sessions[].label 과 대조해서 한다 —
 * 그 이름은 시트가 직접 말해주므로 짐작할 필요가 없다.
 *
 * @returns [{ id, lecture, kind, content, submittedAt }, ...]
 */
function DG_readHomework(ss, tz) {
  var sheet = ss.getSheetByName(DG_TAB_HOMEWORK);
  if (!sheet) return [];

  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];

  // 헤더가 1행이라고 못박지 않는다. 위에 제목 줄이 붙는 일이 흔하다.
  var headerIdx = DG_findHeaderRowBy(values, ['아이디', '타임스탬프', 'timestamp']);
  if (headerIdx === -1) return [];

  var header = values[headerIdx].map(function (h) { return String(h).trim().toLowerCase(); });
  var find = function (needles) {
    for (var i = 0; i < header.length; i++) {
      for (var n = 0; n < needles.length; n++) {
        if (header[i].indexOf(needles[n]) !== -1) return i;
      }
    }
    return -1;
  };

  var iTime = find(['타임스탬프', 'timestamp']);
  var iId = find(['아이디']);
  var iPhone = find(['연락처']);
  var iLecture = find(['몇 강', '몇강']);
  var iKind = find(['어떤 과제', '과제 종류']);
  var iContent = find(['제출']);

  if (iId === -1) return [];

  var out = [];
  for (var r = headerIdx + 1; r < values.length; r++) {
    var row = values[r];

    // 아이디는 '이름+전화뒷4' 형태를 기대한다. 공백·전각이 섞여 오므로 정규화한다.
    var id = DG_normalizeId_(row[iId]);
    if (!id) continue;

    // 아이디에 번호가 안 붙어 있으면 연락처 뒷 4자리로 보완한다.
    if (iPhone !== -1 && !/\d{4}$/.test(id)) {
      var tail = String(row[iPhone] == null ? '' : row[iPhone]).replace(/[^0-9]/g, '').slice(-4);
      if (tail) id = id + tail;
    }

    var when = iTime !== -1 ? DG_parseWhen(row[iTime], tz) : '';

    out.push({
      id: id,
      lecture: iLecture !== -1 ? String(row[iLecture] == null ? '' : row[iLecture]).trim() : '',
      kind: iKind !== -1 ? String(row[iKind] == null ? '' : row[iKind]).trim() : '',
      content: iContent !== -1 ? String(row[iContent] == null ? '' : row[iContent]).trim() : '',
      submittedAt: when
    });
  }
  return out;
}

// ===========================================================================
// 출석 저장 (POST)
//
// 받는 형태
//   { session: '2025-11-02', batch: [{ name, phone, status }, ...] }
//   { name, phone, status }                      ← 옛 형태도 받는다 (오늘 회차로 본다)
// ===========================================================================
/**
 * 시트 → DB 동기화 워크플로를 실행한다.
 *
 * 워크플로 실행에는 GitHub 토큰이 필요한데 그 토큰을 앱에 넣을 수 없다.
 * 저장소가 공개면 JS 를 누구나 읽고, 비공개여도 브라우저에 내려간 코드는 열린다.
 * 그래서 앱 → GAS → GitHub 로 한 단계를 둔다. 토큰은 스크립트 속성에만 있다.
 */
function DG_requestSync() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('DG_GH_TOKEN');
  if (!token) {
    return { success: false, message: 'DG_GH_TOKEN 이 없습니다 (프로젝트 설정 → 스크립트 속성).' };
  }

  // 연타 방지. 앱에서도 막지만 주소를 직접 부르는 경우가 남는다.
  // 스크립트 속성은 쓰기가 느려서 캐시를 쓴다.
  var cache = CacheService.getScriptCache();
  if (cache.get('dg_sync_recent')) {
    return { success: false, message: '방금 요청했습니다. 1분 뒤에 다시 눌러 주세요.' };
  }

  var repo = props.getProperty('DG_GH_REPO') || DG_GH_REPO_DEFAULT;
  var wf = props.getProperty('DG_GH_WORKFLOW') || DG_GH_WORKFLOW_DEFAULT;

  var res = UrlFetchApp.fetch(
    'https://api.github.com/repos/' + repo + '/actions/workflows/' + wf + '/dispatches', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      // 입력은 비워서 워크플로의 기본값이 쓰이게 한다. 여기에 값을 실으면
      // dry_run 같은 옵션이 실수로 켜질 수 있다.
      payload: JSON.stringify({ ref: 'main', inputs: {} }),
      muteHttpExceptions: true
    });

  var code = res.getResponseCode();
  if (code === 204) {
    cache.put('dg_sync_recent', '1', Math.ceil(DG_SYNC_MIN_INTERVAL_MS / 1000));
    return { success: true, message: '동기화를 요청했습니다. 보통 1~2분 걸립니다.' };
  }
  // 401·404 를 나눠 보여주는 게 중요하다. 토큰이 틀렸는지, 저장소 이름이
  // 틀렸는지, 워크플로 파일명이 틀렸는지가 한 번에 갈린다.
  if (code === 401 || code === 403) {
    return { success: false, message: '토큰이 거부됐습니다 (' + code + '). 만료됐거나 권한이 없습니다.' };
  }
  if (code === 404) {
    return { success: false, message: '워크플로를 찾지 못했습니다 (' + repo + ' · ' + wf + ').' };
  }
  return { success: false, message: 'GitHub ' + code + ': ' + res.getContentText().slice(0, 200) };
}

/**
 * 권한·설정 점검. **편집기에서 ▶ 실행**해 승인 창을 띄우는 것이 목적이다.
 *
 * doGet/doPost 는 URL 로 불려서 승인 창을 띄울 자리가 없다. 권한 없이 배포되면
 * 조용히 실패한다. 이 함수를 실행해 승인한 **뒤에** 재배포할 것. 순서를 바꾸면
 * 그대로다.
 */
function DG_authorizeAndCheck() {
  var props = PropertiesService.getScriptProperties();
  var repo = props.getProperty('DG_GH_REPO') || DG_GH_REPO_DEFAULT;
  var wf = props.getProperty('DG_GH_WORKFLOW') || DG_GH_WORKFLOW_DEFAULT;
  var token = props.getProperty('DG_GH_TOKEN');
  var url = DG_prop('DG_SUPABASE_URL');
  var key = DG_prop('DG_SUPABASE_SERVICE_KEY');
  var lines = [];

  try {
    lines.push('시트 접근      : ✅ ' + SpreadsheetApp.openById(DG_SHEET_ID).getName());
  } catch (e) {
    lines.push('시트 접근      : ❌ ' + e.message);
  }

  // ⚠️ 외부 요청 확인을 GitHub 의 미인증 주소로 하면 안 된다. Google 서버 IP 는
  //    공용이라 미인증 한도에 걸려 403 이 나고, 권한 문제로 오해하게 된다.
  //    인증되는 곳(여기서는 Supabase)으로 확인한다.
  if (!url || !key) {
    lines.push('외부 요청      : ⚠️ Supabase 속성이 없어 건너뜀');
  } else {
    try {
      var sb = UrlFetchApp.fetch(url + '/rest/v1/dg_members?select=id&limit=1', {
        headers: { apikey: key, Authorization: 'Bearer ' + key },
        muteHttpExceptions: true
      });
      lines.push('외부 요청      : ' + (sb.getResponseCode() === 200 ? '✅' : '❌ ' + sb.getResponseCode()));
    } catch (e) {
      lines.push('외부 요청      : ❌ ' + e.message);
    }
  }

  if (!token) {
    lines.push('GitHub         : ❌ DG_GH_TOKEN 없음');
  } else {
    var gh = {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    var r1 = UrlFetchApp.fetch('https://api.github.com/repos/' + repo,
                               { headers: gh, muteHttpExceptions: true });
    var c1 = r1.getResponseCode();
    if (c1 === 200) {
      lines.push('GitHub 저장소  : ✅ ' + repo);
      var r2 = UrlFetchApp.fetch(
        'https://api.github.com/repos/' + repo + '/actions/workflows/' + wf,
        { headers: gh, muteHttpExceptions: true });
      lines.push('GitHub 워크플로: ' +
        (r2.getResponseCode() === 200 ? '✅ ' + wf : '❌ ' + wf + ' 없음 (' + r2.getResponseCode() + ')'));
    } else if (c1 === 401) {
      lines.push('GitHub 저장소  : ❌ 401 토큰이 잘못됐거나 만료됐습니다');
    } else if (c1 === 404) {
      lines.push('GitHub 저장소  : ❌ 404 ' + repo + ' 없음 또는 토큰 범위에 미포함');
    } else {
      lines.push('GitHub 저장소  : ❌ ' + c1);
    }
  }

  // 읽기 열쇠 (v33). 없으면 doGet 주소만으로 명단이 통째로 나간다.
  lines.push('읽기 열쇠      : ' + (DG_prop('DG_READ_KEY')
    ? '✅ 설정됨 — 열쇠가 맞아야 읽힌다'
    : '⚠️ 없음 — 주소만 알면 누구나 읽을 수 있다 (스크립트 속성 DG_READ_KEY)'));

  var out = lines.join('\n');
  Logger.log(out);
  return out;
}

/**
 * 관리자 로그인 토큰인가 (v34).
 *
 * 앱이 Supabase 로그인으로 받은 토큰을 body.token 으로 보낸다. 여기서 **Supabase 에
 * 물어** 그 토큰이 살아 있고 관리자 표시(app_metadata.dg_admin)가 있는지 본다.
 * 토큰 안을 여기서 직접 풀어 믿지 않는다 — 서명을 확인할 길이 없다.
 *
 * app_metadata 는 사용자가 스스로 못 바꾸는 칸이다 (supabase/dg_admin.sql).
 *
 * 맞다는 답만 5분 캐시한다. 아니라는 답은 캐시하지 않는다 — 방금 로그인한 사람을
 * 5분 동안 막으면 안 된다. 대신 표시를 뗀 계정이 최대 5분 더 통한다.
 */
var DG_ADMIN_CACHE_SEC = 300;

function DG_isAdmin_(token) {
  token = String(token == null ? '' : token).trim();
  if (!token) return false;

  var url = DG_prop('DG_SUPABASE_URL');
  var key = DG_prop('DG_SUPABASE_SERVICE_KEY');
  if (!url || !key) {
    Logger.log('DG_SUPABASE_URL / DG_SUPABASE_SERVICE_KEY 가 없어 관리자 확인을 못 합니다.');
    return false;
  }

  // 캐시 열쇠에 토큰을 그대로 쓰지 않는다 (길이 제한 · 남기지 않으려고). 해시로 줄인다.
  var cacheKey = '';
  var cache = null;
  try {
    cache = CacheService.getScriptCache();
    cacheKey = 'dg_admin_' + Utilities.base64Encode(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
    if (cache.get(cacheKey) === '1') return true;
  } catch (cacheErr) {
    cache = null;   // 캐시가 안 되면 매번 묻는다
  }

  var ok = false;
  try {
    var res = UrlFetchApp.fetch(url + '/auth/v1/user', {
      headers: { apikey: key, Authorization: 'Bearer ' + token },
      muteHttpExceptions: true
    });
    if (res.getResponseCode() === 200) {
      var user = JSON.parse(res.getContentText());
      ok = !!(user && user.app_metadata && user.app_metadata.dg_admin === true);
    }
  } catch (err) {
    Logger.log('관리자 확인 실패: ' + String(err.message || err));
    ok = false;
  }

  if (ok && cache) {
    try { cache.put(cacheKey, '1', DG_ADMIN_CACHE_SEC); } catch (putErr) { /* 무시 */ }
  }
  return ok;
}

/**
 * 조원 명단을 보고 출석을 저장할 수 있는 역할인가 (v35).
 *
 * 앱(script.js 의 isTutor) · DB(dg_is_tutor_role)와 **같은 규칙**이다 — 글자에 조장 ·
 * 서브튜터 · 관리자가 드는가. 한쪽만 바꾸면 화면은 조장으로 보여 주는데 저장은 거절된다.
 */
function DG_isTutorRole_(role) {
  return /조장|서브튜터|관리자/.test(String(role == null ? '' : role));
}

function DG_lowerRow_(row) {
  return row.map(function (h) { return String(h).trim().toLowerCase(); });
}

/**
 * 저장하는 사람(by)이 조장이고 저장하려는 사람(ids)이 전부 그 사람의 조인가 (v35).
 * 괜찮으면 빈 글, 아니면 거절하는 까닭. 출석 저장과 김밥 신청 저장이 같이 쓴다.
 * 명단에 없는 id 는 걸지 않는다 — 부른 쪽이 missing 으로 돌려주고, 어차피 쓰지 않는다.
 */
function DG_denyNotTutor_(values, headIdx, rowOf, by, ids, what) {
  by = by && typeof by === 'object' ? by : {};
  var byId = DG_normalizeId_(by.name) + String(by.phone == null ? '' : by.phone).replace(/[^0-9]/g, '');
  var head = DG_lowerRow_(values[headIdx]);
  var teamIdx = head.indexOf('team'), roleIdx = head.indexOf('role');
  var cell = function (r, c) { return String(values[r][c] == null ? '' : values[r][c]).trim(); };

  if (teamIdx === -1 || roleIdx === -1) {
    return "시트에서 'team' · 'role' 열을 찾지 못해 조장인지 확인할 수 없습니다.";
  }
  if (!DG_normalizeId_(by.name) || rowOf[byId] === undefined) return '저장하는 사람을 명단에서 찾지 못했습니다.';
  if (!DG_isTutorRole_(cell(rowOf[byId], roleIdx))) return '조장 · 서브튜터만 ' + what + ' 저장할 수 있습니다.';
  var team = cell(rowOf[byId], teamIdx);
  if (!team) return '저장하는 사람의 조를 알 수 없습니다.';
  for (var i = 0; i < ids.length; i++) {
    var r = rowOf[ids[i]];
    if (r !== undefined && cell(r, teamIdx) !== team) return '자기 조가 아닌 사람이 섞여 있습니다.';
  }
  return '';
}

function DG_adminRequired_() {
  return DG_json({
    success: false,
    version: DG_VERSION,
    code: 'admin-required',
    message: '관리자 로그인이 필요합니다.'
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('전송된 데이터가 없습니다.');
    }

    var body = JSON.parse(e.postData.contents);

    // 동기화 요청은 시트를 건드리지 않는다. 잠금을 잡기 전에 끝낸다 —
    // 출석 저장이 진행 중이라고 막힐 이유가 없다.
    if (body && body.action === 'sync') {
      // 관리자만 (v34). 버튼은 관리자 화면에만 있다.
      if (!DG_isAdmin_(body.token)) return DG_adminRequired_();
      var sync = DG_requestSync();
      return DG_json({ success: sync.success, version: DG_VERSION, message: sync.message });
    }

    // 기수 마무리 백업 (v36). 시트를 읽기만 한다 — 잠금을 잡지 않는다.
    if (body && body.action === 'archive') {
      if (!DG_isAdmin_(body.token)) return DG_adminRequired_();
      return DG_json(DG_archive_(body));
    }

    // 김밥 신청 (v37). 잠금은 안에서 잡는다.
    if (body && body.action === 'lunch') return DG_json(DG_lunch_(body));

    // 온라인 성도의 현장참석 (v38). 잠금은 안에서 잡는다.
    if (body && body.action === 'onsite') return DG_json(DG_onsite_(body));

    var tz = Session.getScriptTimeZone();

    // ---- 저장할 목록 정리 --------------------------------------------------
    var incoming = [];
    if (Object.prototype.toString.call(body.batch) === '[object Array]') {
      incoming = body.batch;
    } else if (body.name) {
      incoming = [{ name: body.name, phone: body.phone, status: body.status }];
    }
    if (!incoming.length) throw new Error('저장할 대상이 없습니다.');
    if (incoming.length > DG_MAX_BATCH) {
      throw new Error('한 번에 저장할 수 있는 인원을 넘었습니다 (' + DG_MAX_BATCH + '명).');
    }

    // 배포 URL 은 인증이 없다. 값을 반드시 검증한다.
    var entries = [];
    for (var i = 0; i < incoming.length; i++) {
      var name = DG_normalizeId_(incoming[i].name);
      var phone = String(incoming[i].phone || '').replace(/[^0-9]/g, '');
      var status = String(incoming[i].status == null ? '' : incoming[i].status).trim().toUpperCase();

      if (!name) throw new Error('이름이 없는 항목이 있습니다.');
      if (DG_ALLOWED_STATUS.indexOf(status) === -1) {
        throw new Error("허용되지 않는 값입니다: '" + status + "'");
      }
      // seen — 앱 화면에 띄웠던 값 (v32). 없으면(옛 화면) null 로 두고 견주지 않는다.
      var rawSeen = incoming[i].seen;
      var seen = (rawSeen === undefined || rawSeen === null)
        ? null : String(rawSeen).trim().toUpperCase();
      entries.push({ id: name + phone, status: status, seen: seen });
    }

    // **기록을 지우는 저장(빈 값)은 관리자만** (v34). 조장 화면은 O/X 만 보낸다 —
    // 빈 값은 관리자 화면의 '전체 지우기' 와 같은 버튼 다시 누르기에서만 나온다.
    // 하나라도 섞여 있으면 요청 전체를 받지 않는다 (반만 쓰면 화면과 시트가 어긋난다).
    // 관리자인가는 한 번만 묻는다 (지우기 확인 · 아래 조장 확인이 함께 쓴다).
    var isAdmin = body.token ? DG_isAdmin_(body.token) : false;

    var erasing = false;
    for (var ei = 0; ei < entries.length; ei++) {
      if (entries[ei].status === '') { erasing = true; break; }
    }
    if (erasing && !isAdmin) return DG_adminRequired_();

    // ---- 잠금 -------------------------------------------------------------
    // 컬럼을 읽고 쓰는 사이에 다른 사람이 저장하면 그 변경이 조용히 사라진다.
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) {
      throw new Error('다른 저장이 진행 중입니다. 잠시 후 다시 시도해 주세요.');
    }

    try {
      var ss = SpreadsheetApp.openById(DG_SHEET_ID);
      var sheet = ss.getSheetByName(DG_TAB_ROSTER);
      if (!sheet) throw new Error("'" + DG_TAB_ROSTER + "' 시트를 찾을 수 없습니다.");

      var values = sheet.getDataRange().getValues();
      var headerRowIdx = DG_findHeaderRow(values);
      if (headerRowIdx === -1) throw new Error("'id' 열을 찾을 수 없습니다.");

      var headerRow = values[headerRowIdx];
      var idIdx = headerRow.map(function (h) {
        return String(h).trim().toLowerCase();
      }).indexOf('id');

      var sessions = DG_buildSessions(headerRow, tz);

      // ---- 회차 결정 ------------------------------------------------------
      // 앱이 지정한 회차에만 쓴다. 없는 회차면 거부한다.
      // 예전에는 서버 시계로 오늘을 짐작하고 열이 없으면 새로 만들었는데,
      // 그러면 10일에 9일 출석을 찍을 때 10일 열이 생기고, 회차가 아닌 날에
      // 실수로 누른 것도 정식 회차가 돼 버렸다.
      var wanted = String(body.session || '').trim() || DG_todayISO(tz);
      var target = null;
      for (var s = 0; s < sessions.length; s++) {
        if (sessions[s].date === wanted) { target = sessions[s]; break; }
      }
      if (!target) {
        throw new Error('시트에 없는 회차입니다: ' + wanted);
      }
      if (target.date > DG_todayISO(tz)) {
        // 미래 회차에 O/X 가 들어가면 결석 수가 부풀려진다.
        throw new Error('아직 지나지 않은 회차입니다: ' + target.date);
      }

      // ---- id → 행 인덱스 --------------------------------------------------
      var rowOf = {};
      for (var r = headerRowIdx + 1; r < values.length; r++) {
        var rawId = DG_normalizeId_(values[r][idIdx]);
        if (rawId) rowOf[rawId] = r;
      }

      // ---- 조장 확인 (v35) -------------------------------------------------
      // 관리자가 아니면: 저장하는 사람이 시트 명단의 조장 · 서브튜터 · 관리자이고,
      // 저장하려는 사람이 전부 그 사람의 조여야 한다. 하나라도 어긋나면 **아무것도 안 쓴다**
      // (반만 쓰면 화면과 시트가 어긋난다).
      if (!isAdmin) {
        var deny = DG_denyNotTutor_(values, headerRowIdx, rowOf, body.by,
                                    entries.map(function (x) { return x.id; }), '출석을');
        if (deny) {
          return DG_json({ success: false, version: DG_VERSION, code: 'not-tutor', message: deny });
        }
      }

      // ---- 쓰기 (① 원본) ---------------------------------------------------
      //
      // 이미 O/X 가 아닌 값이 들어 있는 칸은 건드리지 않는다.
      // 시트에는 사람이 직접 넣은 '돌봄' · '-' 같은 표기가 있고, 앱은 그 뜻을
      // 모른다. 조장이 무심코 체크하면 그 기록이 O/X 로 덮여 사라진다.
      // 바꿔야 한다면 시트에서 직접 고치는 게 맞다.
      //
      // 앱이 본 값(seen)과 시트의 지금 칸이 다르면 쓰지 않는다 (v32). 앱은 DB 를
      // 읽는데 DB 는 최대 10분 뒤처진다 — 그 사이 시트에 손으로 넣은 값을 앱은 모른다.
      // 모르는 값을 덮지 않고 changed 로 돌려주면 앱이 시트 값으로 다시 그린다.
      var saved = [];
      var missing = [];
      var kept = [];
      var changed = [];
      for (var k = 0; k < entries.length; k++) {
        var row = rowOf[entries[k].id];
        if (row === undefined) { missing.push(entries[k].id); continue; }

        var cell = values[row][target.col];
        var current = cell instanceof Date
          ? Utilities.formatDate(cell, tz, 'yyyy-MM-dd')
          : String(cell == null ? '' : cell).trim();
        var currentUp = current.toUpperCase();

        if (DG_ALLOWED_STATUS.indexOf(currentUp) === -1) {
          kept.push(entries[k].id + '(' + current + ')');
          continue;
        }

        if (entries[k].seen !== null && currentUp !== entries[k].seen
            && currentUp !== entries[k].status) {
          changed.push({ id: entries[k].id, current: currentUp });
          continue;
        }

        sheet.getRange(row + 1, target.col + 1).setValue(entries[k].status);
        saved.push(entries[k]);
      }
      SpreadsheetApp.flush();

      // ---- 밀어넣기 (② 사본) -----------------------------------------------
      // 여기서 실패해도 원본은 이미 안전하다. 저장은 성공으로 응답하고
      // 10분 트리거가 다음 차례에 맞춘다.
      var pushed = false;
      var pushError = '';
      try {
        pushed = DG_pushRows(saved.map(function (x) {
          return { id: x.id, date: target.date, status: x.status };
        }));
      } catch (pushErr) {
        pushError = String(pushErr.message || pushErr);
        Logger.log('DB push 실패(무시): ' + pushError);
      }

      return DG_json({
        // 시트가 먼저 바뀐 칸(changed)은 실패가 아니다 — 지킨 것이다. 앱이 다시 그린다.
        success: saved.length > 0 || changed.length > 0,
        version: DG_VERSION,
        session: target.date,
        saved: saved.length,
        missing: missing,
        // O/X 가 아닌 값이 있어 건드리지 않은 칸
        kept: kept,
        // 시트가 앱이 본 값과 달라 쓰지 않은 칸 [{ id, current }] (v32)
        changed: changed,
        dbPushed: pushed,
        dbError: pushError,
        message: saved.length ? '출석 저장 완료'
               : changed.length ? '시트에서 먼저 바뀌어 두었습니다: ' + changed.map(function (c) { return c.id; }).join(', ')
               : kept.length ? '이미 다른 표기가 있어 두었습니다: ' + kept.join(', ')
               : 'ID 불일치'
      });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return DG_json({ success: false, version: DG_VERSION, message: String(err.message || err) });
  }
}

// ===========================================================================
// 김밥 신청 저장 (v37) — 앱에서 받은 신청을 DG신청 탭에 적고, 이어서 DB 에 넣는다
//
// 적는 꼴은 폼이 적던 것과 같다: 한 달 전체는 '3월', 몇 주만이면 '5강만,6강만'.
// 김밥 탭의 수식이 그것을 읽으므로 시트 쪽 일은 바뀌지 않는다.
//   · 이름이 겹치는 주(자유교제)는 날짜로 적는다: '8/2만' (읽는 수식은 dgArchive.gs v8 이 맞춘다)
//   · 뺄 때는 줄을 지우지 않고 '미신청' 으로 바꾼다
//   · 그 달만 고친다. 한 줄에 다른 달이 같이 적혀 있으면 다른 달은 남긴다
//   · 수식 칸(Team · 담당교역자)은 건드리지 않는다
// ===========================================================================

/** body = { action:'lunch', month:'2027-03', people:[{ name, phone, dates:['2027-03-07', …] }], by, token } */
function DG_lunch_(body) {
  var fail = function (message, code) {
    return { success: false, version: DG_VERSION, code: code || 'lunch', message: message };
  };
  var tz = Session.getScriptTimeZone();
  var month = String(body.month || '');
  var list = body.people;
  if (!/^\d{4}-\d{2}$/.test(month)) return fail('어느 달의 신청인지 알 수 없습니다.');
  if (Object.prototype.toString.call(list) !== '[object Array]' || !list.length) return fail('저장할 대상이 없습니다.');
  if (list.length > DG_MAX_BATCH) return fail('한 번에 저장할 수 있는 인원을 넘었습니다 (' + DG_MAX_BATCH + '명).');

  var want = {};    // id → { name, phone, dates }
  for (var i = 0; i < list.length; i++) {
    var p = list[i] || {};
    var name = DG_normalizeId_(p.name), phone = String(p.phone == null ? '' : p.phone).replace(/[^0-9]/g, '');
    if (!name) return fail('이름이 없는 항목이 있습니다.');
    // dates 가 빠졌으면 '신청 안 함' 으로 여기지 않는다 — 있던 신청이 말없이 지워진다.
    if (Object.prototype.toString.call(p.dates) !== '[object Array]') return fail('받을 날짜가 없는 항목이 있습니다.');
    var dates = p.dates.map(String).sort().filter(function (d, k, all) { return all.indexOf(d) === k; });
    want[name + phone] = { name: name, phone: phone, dates: dates };
  }
  var ids = Object.keys(want);

  if (!DG_prop('DG_SUPABASE_URL') || !DG_prop('DG_SUPABASE_SERVICE_KEY')) {
    return fail('스크립트 속성 DG_SUPABASE_URL / DG_SUPABASE_SERVICE_KEY 가 없습니다.');
  }
  var cohort = DG_currentCohort();
  if (!cohort) return fail("출석부(DB) A1 에 'DG-2026' 같은 기수 표식이 없어 저장하지 않았습니다.", 'no-cohort');

  // 관리자는 마감 뒤에도, 정해 둔 기간 밖의 주도 고칠 수 있다. 조장은 받는 동안 · 정해진 주만.
  var isAdmin = body.token ? DG_isAdmin_(body.token) : false;
  if (!isAdmin) {
    var win = DG_dbCall_('post', 'rpc/dg_lunch_window', { p_cohort: cohort });
    if (!win.open || win.month !== month) return fail('지금은 김밥 신청을 받지 않습니다.', 'lunch-closed');
    var outside = ids.some(function (id) {
      return want[id].dates.some(function (d) { return win.dates.indexOf(d) === -1; });
    });
    if (outside) return fail('신청 기간이 바뀌었습니다. 화면을 새로 고친 뒤 다시 저장해 주세요.', 'lunch-closed');
  }

  // 출석 저장과 같은 잠금이다. 줄을 찾고 쓰는 사이에 다른 저장이 끼면 같은 사람의 줄이 둘 생긴다.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return fail('다른 저장이 진행 중입니다. 잠시 후 다시 시도해 주세요.');
  try {
    var ss = SpreadsheetApp.openById(DG_SHEET_ID);
    var roster = ss.getSheetByName(DG_TAB_ROSTER);
    if (!roster) return fail("'" + DG_TAB_ROSTER + "' 시트를 찾을 수 없습니다.");
    var values = roster.getDataRange().getValues();
    var headIdx = DG_findHeaderRow(values);
    if (headIdx === -1) return fail("'id' 열을 찾을 수 없습니다.");
    var idIdx = DG_lowerRow_(values[headIdx]).indexOf('id');
    var rowOf = {};
    for (var r = headIdx + 1; r < values.length; r++) {
      var rid = DG_normalizeId_(values[r][idIdx]);
      if (rid) rowOf[rid] = r;
    }

    if (!isAdmin) {
      var deny = DG_denyNotTutor_(values, headIdx, rowOf, body.by, ids, '김밥 신청을');
      if (deny) return fail(deny, 'not-tutor');
    }

    var days = DG_lunchDays_(ss, tz, values, headIdx);
    var inMonth = days.filter(function (d) { return d.date.slice(0, 7) === month; }).map(function (d) { return d.date; });
    if (!inMonth.length) return fail('수업이 없는 달입니다.');
    var stray = ids.some(function (id) {
      return want[id].dates.some(function (d) { return inMonth.indexOf(d) === -1; });
    });
    if (stray) return fail('그 달의 수업일이 아닌 날짜가 있습니다.');

    var missing = [], people = [];
    ids.forEach(function (id) {
      if (rowOf[id] === undefined) { missing.push(id); return; }
      // DG신청의 ID 는 명단에 적힌 **그대로** 적는다. 김밥 탭 수식이 글자를 그대로 견준다.
      people.push({ id: String(values[rowOf[id]][idIdx]), dates: want[id].dates });
    });
    if (people.length) DG_writeLunch_(ss, month, people, days);

    // 시트에는 적혔다. DB 가 안 되면 그대로 두고 한 번 더 누르게 한다 — 시트는 이미 같으므로 줄이 안 는다.
    var done;
    try {
      done = people.length ? DG_dbCall_('post', 'rpc/dg_lunch_apply', {
        p_cohort: cohort, p_month: month,
        p_people: ids.filter(function (id) { return rowOf[id] !== undefined; }).map(function (id) { return want[id]; }),
        // 관리자로 로그인한 브라우저에서 조장 화면을 쓴 것은 조장이 넣은 것이다.
        p_by_admin: isAdmin && !body.by
      }) : { saved: 0, missing: [] };
    } catch (dbErr) {
      Logger.log('김밥 신청 DB 저장 실패: ' + String(dbErr.message || dbErr));
      return fail('시트에는 적혔는데 앱 기록에 넣지 못했습니다. 저장을 한 번 더 눌러 주세요.', 'lunch-db');
    }
    return { success: true, version: DG_VERSION, month: month, saved: done.saved, missing: missing.concat(done.missing || []) };
  } finally {
    lock.releaseLock();
  }
}

/** 회차마다 { date, label }. 이름은 김밥 탭에 적힌 것을 먼저 쓴다 — 읽는 수식이 그 줄과 견준다. */
function DG_lunchDays_(ss, tz, values, headIdx) {
  var sessions = DG_buildSessions(values[headIdx], tz);
  var labels = DG_readSessionLabels(values, headIdx, sessions).map;
  var sheet = ss.getSheetByName(DG_TAB_LUNCH);
  if (sheet) {
    var top = sheet.getRange(1, 1, Math.min(DG_HEADER_SCAN_ROWS, sheet.getLastRow()), sheet.getLastColumn()).getValues();
    var h = DG_findHeaderRow(top);
    if (h > 0) {
      DG_buildSessions(top[h], tz, { lenient: true }).forEach(function (s) {
        var t = String(top[h - 1][s.col] == null ? '' : top[h - 1][s.col]).trim();
        if (t) labels[s.date] = t;
      });
    }
  }
  return sessions.map(function (s) { return { date: s.date, label: labels[s.date] || '' }; });
}

var DG_mdText_ = function (iso) { return Number(iso.slice(5, 7)) + '/' + Number(iso.slice(8)); };

/** 시작주차 한 항목이 뜻하는 날짜들. **김밥 탭의 수식과 같은 규칙이다.** 모르는 글이면 빈 배열 */
function DG_lunchItemDates_(item, days) {
  var m = item.match(/^(\d{1,2})월$/);
  if (m) return DG_pickDates_(days, function (d) { return Number(d.date.slice(5, 7)) === Number(m[1]); });
  if (/만$/.test(item)) {
    var only = item.slice(0, -1);
    return DG_pickDates_(days, function (d) { return d.label === only || DG_mdText_(d.date) === only; });
  }
  var from = days.filter(function (d) { return d.label && d.label === item; })[0];     // '5강' = 그 주부터 그 달 끝까지
  if (!from) return [];
  return DG_pickDates_(days, function (d) { return d.date.slice(0, 7) === from.date.slice(0, 7) && d.date >= from.date; });
}
function DG_pickDates_(days, test) {
  return days.filter(test).map(function (d) { return d.date; });
}

/** 날짜들을 시작주차 칸에 적을 글로 */
function DG_lunchText_(month, dates, days) {
  var all = days.filter(function (d) { return d.date.slice(0, 7) === month; });
  if (dates.length === all.length) return Number(month.slice(5)) + '월';
  return all.filter(function (d) { return dates.indexOf(d.date) !== -1; }).map(function (d) {
    var same = days.filter(function (x) { return x.label === d.label; }).length;
    return (d.label && same === 1 && d.label.indexOf(',') === -1 ? d.label : DG_mdText_(d.date)) + '만';
  }).join(',');
}

/**
 * DG신청 탭을 고친다. people = [{ id: 명단에 적힌 그대로, dates }]
 * 이미 그렇게 적혀 있으면 아무것도 안 쓴다. 적은 뒤 다시 읽어, 그대로 남았는지 본다.
 */
function DG_writeLunch_(ss, month, people, days) {
  var sheet = ss.getSheetByName(DG_TAB_REQUEST);
  if (!sheet) throw new Error("'" + DG_TAB_REQUEST + "' 시트를 찾을 수 없습니다.");
  var rows = sheet.getDataRange().getValues();
  var head = DG_findHeaderRow(rows);
  var names = head === -1 ? [] : DG_lowerRow_(rows[head]);
  var col = { id: names.indexOf('id'), on: names.indexOf('김밥'), week: names.indexOf('시작주차'),
              at: names.indexOf('타임스탬프'), mail: names.indexOf('이메일 주소') };
  if (col.id === -1 || col.on === -1 || col.week === -1) {
    throw new Error("'" + DG_TAB_REQUEST + "' 탭에서 'ID' · '김밥' · '시작주차' 열을 찾지 못했습니다.");
  }

  var text = function (r, c) { return String(rows[r][c] == null ? '' : rows[r][c]).trim(); };
  var mine = {}, last = head;
  for (var r = head + 1; r < rows.length; r++) {
    var id = String(rows[r][col.id]);
    if (id) (mine[id] = mine[id] || []).push(r);
    // 아래쪽에 수식 · 고르는 칸만 미리 깔린 빈 줄이 1,500줄쯤 있다. 사람이 적은 칸으로 끝을 찾는다.
    if (id || text(r, col.week) || (col.at !== -1 && text(r, col.at))) last = r;
  }

  var edits = [], added = [];         // edits: [줄, 열, 값]
  people.forEach(function (p) {
    var now = {}, pure = [], idle = [], change = [];
    (mine[p.id] || []).forEach(function (r) {
      var on = text(r, col.on) === '신청';
      var inside = [], keep = [];     // 이 달의 날짜 · 남길 항목
      text(r, col.week).split(',').map(function (x) { return x.trim(); }).filter(String).forEach(function (item) {
        var hit = DG_lunchItemDates_(item, days);
        var here = hit.filter(function (d) { return d.slice(0, 7) === month; });
        if (!here.length) { keep.push(item); return; }
        inside = inside.concat(here);
        // '자유교제만' 처럼 여러 달에 걸린 항목은 다른 달 몫을 날짜로 남긴다.
        hit.filter(function (d) { return d.slice(0, 7) !== month; })
          .forEach(function (d) { keep.push(DG_mdText_(d) + '만'); });
      });
      if (!inside.length) return;
      if (on) inside.forEach(function (d) { now[d] = true; });
      if (keep.length) { if (on) change.push([r, col.week, keep.join(',')]); }
      else (on ? pure : idle).push(r);
    });
    if (Object.keys(now).sort().join() === p.dates.join()) return;      // 이미 그렇게 적혀 있다

    edits = edits.concat(change);
    if (p.dates.length) {
      var use = pure.length ? pure.shift() : idle[0];
      var what = DG_lunchText_(month, p.dates, days);
      if (use === undefined) added.push({ id: p.id, what: what });
      else edits.push([use, col.on, '신청'], [use, col.week, what]);
    }
    pure.forEach(function (r) { edits.push([r, col.on, '미신청']); });
  });
  if (!edits.length && !added.length) return;

  // '3월' · '8/2만' 이 날짜로 바뀌지 않게 글자 칸으로 만든다. 표(Table)의 형식이 정해진 열이면
  // 구글이 거절하는데, 그때는 그 형식을 따른다. 제대로 들어갔는지는 아래에서 다시 읽어 본다.
  var asText = function (range) { try { range.setNumberFormat('@'); } catch (e) { /* 표의 열 */ } return range; };
  edits.forEach(function (e) {
    var cell = sheet.getRange(e[0] + 1, e[1] + 1);
    (e[1] === col.week ? asText(cell) : cell).setValue(e[2]);
  });

  if (added.length) {
    var first = last + 1, n = added.length;                             // 0 부터 센 줄
    var short = first + n - sheet.getMaxRows();
    if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short);
    var put = function (c, pick, plain) {
      if (c === -1) return;
      var range = sheet.getRange(first + 1, c + 1, n, 1);
      (plain ? asText(range) : range).setValues(added.map(function (a) { return [pick(a)]; }));
    };
    var at = new Date();
    put(col.at, function () { return at; });
    put(col.mail, function () { return '앱'; });
    put(col.id, function (a) { return a.id; });
    put(col.on, function () { return '신청'; });
    put(col.week, function (a) { return a.what; }, true);
    DG_copyRowFormulas_(sheet, head, last, first, n);
    added.forEach(function (a, k) {
      edits.push([first + k, col.id, a.id], [first + k, col.on, '신청'], [first + k, col.week, a.what]);
    });
  }
  SpreadsheetApp.flush();

  var lines = edits.map(function (e) { return e[0]; });
  var top = Math.min.apply(null, lines), bottom = Math.max.apply(null, lines);
  var back = sheet.getRange(top + 1, 1, bottom - top + 1, rows[head].length).getValues();
  edits.forEach(function (e) {
    if (String(back[e[0] - top][e[1]]) !== String(e[2])) {
      throw new Error("'" + DG_TAB_REQUEST + "' 탭 " + (e[0] + 1) + '행에 적은 값이 그대로 남지 않았습니다. 관리자에게 알려 주세요.');
    }
  });
}

/** 새 줄에 수식(Team · 담당교역자)이 없으면 바로 윗줄의 것을 옮긴다. 있으면 그대로 둔다. */
function DG_copyRowFormulas_(sheet, head, last, first, n) {
  if (last <= head) return;                                             // 본이 될 줄이 없다
  var width = sheet.getLastColumn();
  var model = sheet.getRange(last + 1, 1, 1, width).getFormulas()[0];
  var have = sheet.getRange(first + 1, 1, n, width).getFormulas();
  model.forEach(function (f, c) {
    if (!f || have.every(function (row) { return row[c]; })) return;
    sheet.getRange(last + 1, c + 1).copyTo(sheet.getRange(first + 1, c + 1, n, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
  });
}

// ===========================================================================
// 온라인 성도의 현장참석 (v38) — 규칙은 docs/RULES.md '온라인 성도의 현장참석'
//
// 적는 곳이 셋이다. 한 번의 저장에서 같이 맞춘다.
//   · '현장참석' 탭 — 원본. 사람마다 한 줄, 날짜마다 'C3'(왔음) · 'C3 예정'(사전 배정)
//   · 출석부(DB) 의 그 사람 출석 칸 — '현장 참석' 이면 O. 과제 · 돌봄 같은 표기는 덮지 않는다
//   · 출석부(DB) A열 메모 — 'O1, C3(현장:26,29강)'. 이 꼴로 적힌 부분만 바꾼다
// Team 칸은 바꾸지 않는다 (예전에는 온 주마다 손으로 바꿨다가 되돌렸다).
// ===========================================================================

var DG_ONSITE_HEAD = ['ID', 'Team', '현장조', '횟수'];
var DG_ONSITE_PREV = '누르기 전 출석: ';       // 칸 메모. 체크를 풀 때 이 값으로 되돌린다
var DG_ONSITE_FRESH = '현장조 새로 정함';      // 칸 메모. 조장이 더하면서 처음 정해진 현장조다

function DG_isOnline_(location) {
  return String(location == null ? '' : location).trim() === '온라인';
}

/** body = { action:'onsite', session, people:[{ name, phone | uuid, state?: 'came'|'planned'|'', onsite? }], by, token } */
function DG_onsite_(body) {
  var fail = function (message, code) {
    return { success: false, version: DG_VERSION, code: code || 'onsite', message: message };
  };
  var tz = Session.getScriptTimeZone(), today = DG_todayISO(tz);
  var list = body.people, wanted = String(body.session || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(wanted)) return fail('어느 주차인지 알 수 없습니다.');
  if (Object.prototype.toString.call(list) !== '[object Array]' || !list.length) return fail('저장할 대상이 없습니다.');
  if (list.length > DG_MAX_BATCH) return fail('한 번에 저장할 수 있는 인원을 넘었습니다 (' + DG_MAX_BATCH + '명).');

  // 안 준 것(null)과 비운 것('')은 다르다: state 를 안 주면 그 주 기록을, onsite 를 안 주면 현장조를 건드리지 않는다.
  var asks = [];
  for (var i = 0; i < list.length; i++) {
    var p = list[i] || {};
    var ask = { i: i, name: String(p.name == null ? '' : p.name), uuid: String(p.uuid || ''),
                id: DG_normalizeId_(p.name) + String(p.phone == null ? '' : p.phone).replace(/[^0-9]/g, ''),
                state: p.state == null ? null : String(p.state), onsite: p.onsite == null ? null : String(p.onsite).trim() };
    if (!DG_normalizeId_(ask.name)) return fail('이름이 없는 항목이 있습니다.');
    if ([null, 'came', 'planned', ''].indexOf(ask.state) === -1) return fail('모르는 상태입니다.');
    asks.push(ask);
  }

  if (!DG_prop('DG_SUPABASE_URL') || !DG_prop('DG_SUPABASE_SERVICE_KEY')) {
    return fail('스크립트 속성 DG_SUPABASE_URL / DG_SUPABASE_SERVICE_KEY 가 없습니다.');
  }
  var cohort = DG_currentCohort();
  if (!cohort) return fail("출석부(DB) A1 에 'DG-2026' 같은 기수 표식이 없어 저장하지 않았습니다.", 'no-cohort');

  // 관리자로 로그인한 브라우저에서 조장 화면을 쓴 것(by 가 있다)은 조장이 적은 것이다 — 조장의 규칙대로 한다.
  var isAdmin = body.token && !body.by ? DG_isAdmin_(body.token) : false;
  if (!isAdmin && asks.some(function (a) { return a.onsite !== null || (a.state !== 'came' && a.state !== ''); })) {
    return fail('현장조와 사전 배정은 관리자만 정할 수 있습니다.');
  }
  var wants = function (state) { return asks.some(function (a) { return a.state === state; }); };
  if (wanted > today && wants('came')) return fail('아직 안 지난 주차에는 현장 참석을 저장할 수 없습니다.');
  if (wanted < today && wants('planned')) return fail('지난 주차에는 사전 배정을 할 수 없습니다.');

  // 출석 저장과 같은 잠금이다 — 같은 출석 칸을 쓴다.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return fail('다른 저장이 진행 중입니다. 잠시 후 다시 시도해 주세요.');
  try {
    var ss = SpreadsheetApp.openById(DG_SHEET_ID);
    var roster = ss.getSheetByName(DG_TAB_ROSTER);
    if (!roster) return fail("'" + DG_TAB_ROSTER + "' 시트를 찾을 수 없습니다.");
    var values = roster.getDataRange().getValues();
    var headIdx = DG_findHeaderRow(values);
    if (headIdx === -1) return fail("'id' 열을 찾을 수 없습니다.");
    var head = DG_lowerRow_(values[headIdx]);
    var col = { id: head.indexOf('id'), team: head.indexOf('team'), loc: head.indexOf('location'), note: head.indexOf('.note') };
    if (col.team === -1 || col.loc === -1) return fail("시트에서 'team' · 'location' 열을 찾지 못했습니다.");
    var text = function (r, c) { return String(values[r][c] == null ? '' : values[r][c]).trim(); };
    var rowOf = {}, twice = {}, places = {};              // places: 갈 수 있는 현장조 (온라인이 아닌 조)
    for (var r = headIdx + 1; r < values.length; r++) {
      var rid = DG_normalizeId_(values[r][col.id]);
      if (!rid) continue;
      if (rowOf[rid] !== undefined) twice[rid] = true;
      rowOf[rid] = r;
      if (text(r, col.team) && !DG_isOnline_(text(r, col.loc))) places[text(r, col.team)] = true;
    }

    var sessions = DG_buildSessions(values[headIdx], tz);
    var target = sessions.filter(function (s) { return s.date === wanted; })[0];
    if (!target) return fail('시트에 없는 회차입니다: ' + wanted);

    var myTeam = '';
    if (!isAdmin) {
      var deny = DG_denyNotTutor_(values, headIdx, rowOf, body.by, [], '현장참석을');
      if (deny) return fail(deny, 'not-tutor');
      var mine = rowOf[DG_normalizeId_(body.by.name) + String(body.by.phone).replace(/[^0-9]/g, '')];
      if (DG_isOnline_(text(mine, col.loc))) return fail('현장참석은 현장조의 조장이 저장합니다.', 'not-tutor');
      myTeam = text(mine, col.team);
    }

    // ---- 누구인가 — DB 의 고유 번호와 시트의 줄을 잇는다. 어느 한쪽에라도 없으면 쓰지 않고 알린다.
    var uuids = DG_memberUuidMap(DG_prop('DG_SUPABASE_URL'), DG_prop('DG_SUPABASE_SERVICE_KEY'), cohort);
    var uuidOf = {}, idOf = {};
    Object.keys(uuids).forEach(function (k) { var id = DG_normalizeId_(k); uuidOf[id] = uuids[k]; idOf[uuids[k]] = id; });
    var missing = [], jobs = [], seen = {};
    for (var a = 0; a < asks.length; a++) {
      var id = asks[a].uuid ? idOf[asks[a].uuid] : asks[a].id;
      if (!id || rowOf[id] === undefined || !uuidOf[id]) { missing.push(asks[a].name); continue; }
      if (twice[id]) return fail('출석부(DB) 에 같은 ID 가 두 줄 있어 저장하지 않았습니다. 관리자에게 알려 주세요.');
      if (seen[id]) return fail('같은 분이 두 번 들어 있습니다.');
      seen[id] = true;
      if (asks[a].onsite && !places[asks[a].onsite]) return fail('명단에 없는 현장조입니다: ' + asks[a].onsite);
      jobs.push({ ask: asks[a], id: id, uuid: uuidOf[id], row: rowOf[id] });
    }

    var tab = DG_openOnsite_(ss, tz, places);
    if (tab && tab.reason) return fail("'" + DG_TAB_ONSITE + "' 탭의 머리글(ID · 현장조 · 날짜)을 읽지 못했습니다. 관리자에게 알려 주세요.");
    var homeOf = function (id) { return tab && tab.people[id] ? tab.people[id].home : ''; };
    for (var j = 0; j < jobs.length; j++) {
      if (!isAdmin && !DG_isOnline_(text(jobs[j].row, col.loc)) && homeOf(jobs[j].id) !== myTeam) return fail('온라인 조의 분만 더할 수 있습니다.');
      if (isAdmin && jobs[j].ask.state && !(jobs[j].ask.onsite === null ? homeOf(jobs[j].id) : jobs[j].ask.onsite)) return fail('현장조를 먼저 정해 주세요.');
    }
    if (!jobs.length) return { success: true, version: DG_VERSION, session: wanted, saved: 0, missing: missing, people: [] };

    // ---- 여기부터 쓴다 --------------------------------------------------------
    if (!tab) {
      DG_makeOnsiteTab_(ss, roster, headIdx, sessions);
      tab = DG_openOnsite_(ss, tz, places);
    }
    if (!tab.colOf[wanted]) {
      DG_addOnsiteDate_(tab.sheet, roster, headIdx, target.col);          // 기수 중간에 날짜가 바뀌었거나 늘었다
      tab = DG_openOnsite_(ss, tz, places);
      if (!tab.colOf[wanted]) return fail("'" + DG_TAB_ONSITE + "' 탭에 " + DG_mdText_(wanted) + " 열이 없습니다. 출석부(DB) 와 날짜를 맞춰 주세요.");
    }
    var labels = DG_readSessionLabels(values, headIdx, sessions).map;

    var people = [], push = [];
    jobs.forEach(function (job) {
      var done = DG_onsiteOne_(tab, roster, job, { values: values, col: col, target: target, wanted: wanted, today: today,
                                                   myTeam: myTeam, labels: labels, team: text(job.row, col.team) });
      if (done.push) push.push(done.push);
      people.push(done.reply);
    });
    SpreadsheetApp.flush();

    // 시트에는 적혔다. DB 가 안 되면 한 번 더 누르게 한다 — 시트는 이미 같으므로 두 번 적히지 않는다.
    try {
      if (push.length) DG_dbCall_('post', 'rpc/dg_onsite_apply', { p_cohort: cohort, p_session: wanted, p_people: push });
    } catch (dbErr) {
      var why = String(dbErr.message || dbErr);
      Logger.log('현장참석 DB 저장 실패: ' + why);
      return fail(/\.sql/.test(why) ? why : '시트에는 적혔는데 앱 기록에 넣지 못했습니다. 저장을 한 번 더 눌러 주세요.', 'onsite-db');
    }
    return { success: true, version: DG_VERSION, session: wanted, saved: push.length, missing: missing, people: people };
  } finally {
    lock.releaseLock();
  }
}

/** 한 사람. 탭의 줄 · 출석 칸 · A열 메모를 맞추고, 앱에 줄 답(reply)과 DB 에 보낼 것(push)을 돌려준다. */
function DG_onsiteOne_(tab, roster, job, x) {
  var ask = job.ask, me = tab.people[job.id] || { row: -1, home: '', records: {}, notes: {}, raw: {} };
  var rec = {}, before = me.records, home = me.home;
  Object.keys(before).forEach(function (d) { rec[d] = { team: before[d].team, state: before[d].state }; });
  var was = rec[x.wanted];

  // 조장: 그 주에 다른 조에서 이미 체크한 분은 건드리지 않는다.
  if (x.myTeam && was && was.team !== x.myTeam && (was.state === 'came' || ask.state === '')) {
    return { reply: { i: ask.i, taken: was.team } };
  }

  if (ask.onsite !== null) {
    // 안 지난 주의 기록은 새 현장조를 따라간다. 지난 주의 기록은 그때 간 조로 남는다.
    if (ask.onsite) Object.keys(rec).forEach(function (d) { if (d >= x.today && rec[d].team === home) rec[d].team = ask.onsite; });
    home = ask.onsite;
  }

  var raw = x.values[job.row][x.target.col];
  var status = raw instanceof Date ? Utilities.formatDate(raw, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(raw == null ? '' : raw).trim();
  var first = status, kept = false, note = me.notes[x.wanted] || '';
  if (ask.state !== null) {
    var m = note.match(/누르기 전 출석: (빈칸|O|X)/), prev = m ? (m[1] === '빈칸' ? '' : m[1]) : null;
    var fresh = note.indexOf(DG_ONSITE_FRESH) !== -1;
    if (ask.state === 'came') {
      if (DG_ALLOWED_STATUS.indexOf(status.toUpperCase()) !== -1) {
        if (!was || was.state !== 'came') prev = status.toUpperCase();
        status = 'O';
      } else kept = true;
      if (!home) { home = x.myTeam; fresh = true; }
    } else {
      // 누르기 전 값으로. 그새 누가 다른 값으로 고쳤으면 건드리지 않는다.
      if (was && was.state === 'came' && prev !== null && status.toUpperCase() === 'O') status = prev;
      var others = Object.keys(rec).some(function (d) { return d !== x.wanted; });
      if (!ask.state && fresh && ask.onsite === null && !others) home = '';
      prev = null; fresh = false;
    }
    if (ask.state) rec[x.wanted] = { team: x.myTeam || home, state: ask.state };
    else delete rec[x.wanted];
    note = [prev === null ? '' : DG_ONSITE_PREV + (prev || '빈칸'), fresh ? DG_ONSITE_FRESH : ''].filter(String).join('\n');
  }

  // ---- 탭 -----------------------------------------------------------------
  var sheet = tab.sheet, row = me.row;
  if (row === -1 && (home || Object.keys(rec).length)) {
    row = ++tab.last;                                     // 0 부터 센 줄
    if (row >= sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
    var n = row + 1, from = DG_columnName_(tab.firstDate + 1);
    // ID 는 명단에 적힌 그대로 적는다
    sheet.getRange(n, tab.col.id + 1).setValue(String(x.values[job.row][x.col.id]));
    if (tab.col.count !== -1) {
      sheet.getRange(n, tab.col.count + 1).setFormula('=IF($A' + n + '="","",COUNTA(' + from + n + ':' + n + ')-COUNTIF(' + from + n + ':' + n + ',"*예정"))');
    }
  }
  if (row !== -1) {
    if (tab.col.team !== -1 && me.team !== x.team) sheet.getRange(row + 1, tab.col.team + 1).setValue(x.team);
    if (home !== me.home) sheet.getRange(row + 1, tab.col.home + 1).setValue(home);
    Object.keys(tab.colOf).forEach(function (d) {
      var had = before[d], now = rec[d];
      if ((had ? had.team + had.state : '') !== (now ? now.team + now.state : '')) {
        sheet.getRange(row + 1, tab.colOf[d]).setValue(now ? now.team + (now.state === 'planned' ? ' 예정' : '') : '');
      }
    });
    if (note !== (me.notes[x.wanted] || '')) sheet.getRange(row + 1, tab.colOf[x.wanted]).setNote(note);
  }

  // ---- 출석부(DB) -----------------------------------------------------------
  if (status !== first) roster.getRange(job.row + 1, x.target.col + 1).setValue(status);
  if (x.col.note !== -1) {
    var old = String(x.values[job.row][x.col.note] == null ? '' : x.values[job.row][x.col.note]);
    var memo = DG_onsiteMemo_(old, x.team, before, rec, x.labels);
    var cell = memo === old ? null : roster.getRange(job.row + 1, x.col.note + 1);
    if (cell && !cell.getFormula()) cell.setValue(memo);
  }

  var now = rec[x.wanted];
  return {
    reply: { i: ask.i, phone: (job.id.match(/\d{4}$/) || [''])[0], onsite: home, state: now ? now.state : '', team: now ? now.team : '', status: status, kept: kept },
    push: { id: job.uuid, onsite_team: home, status: ask.state === null ? null : status,
            records: Object.keys(rec).sort().map(function (d) { return { session_date: d, onsite_team: rec[d].team, state: rec[d].state }; }) }
  };
}

/**
 * A열 메모. 'O1, C3(현장:26,29강)' 꼴로 적힌 부분만 바꾸고 다른 글은 그대로 둔다.
 * 탭에 없는 강의가 손으로 적혀 있으면(예전 방식) 그 번호도 남긴다. 강의명이 'N강' 이 아닌 주는 날짜로 적는다.
 */
function DG_onsiteMemo_(old, team, before, after, labels) {
  var word = function (d) { return (String(labels[d] || '').match(/^(\d+(?:-\d+)?)강$/) || [])[1] || DG_mdText_(d); };
  var came = function (rec) {
    return Object.keys(rec).filter(function (d) { return rec[d].state === 'came'; }).sort()
      .map(function (d) { return { team: rec[d].team, word: word(d) }; });
  };
  var gone = {}, by = {}, order = [];
  came(before).forEach(function (v) { gone[v.team + '|' + v.word] = true; });
  var put = function (t, w) {
    if (!by[t]) { by[t] = []; order.push(t); }
    if (by[t].indexOf(w) === -1) by[t].push(w);
  };

  var one = '[^\\s,()]+\\(\\s*현장\\s*:[^()]*\\)';            // '(현장 : 26, 29강)' 처럼 띄어 쓴 것도
  var hit = old.match(new RegExp('(?:' + String(team).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*,\\s*)?' + one + '(?:\\s*,\\s*' + one + ')*'));
  if (hit) {
    (hit[0].match(new RegExp(one, 'g')) || []).forEach(function (g) {
      var t = g.slice(0, g.indexOf('('));
      g.slice(g.indexOf(':') + 1, -1).split(/[,\s]+/).forEach(function (w) {
        w = w.replace(/강$/, '');
        if (w && !gone[t + '|' + w]) put(t, w);
      });
    });
  }
  came(after).forEach(function (v) { put(v.team, v.word); });

  var line = order.map(function (t) {
    var num = by[t].filter(function (w) { return w.indexOf('/') === -1; }).sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); });
    var day = by[t].filter(function (w) { return w.indexOf('/') !== -1; });
    return t + '(현장:' + (num.length ? [num.join(',') + '강'] : []).concat(day).join(',') + ')';
  }).join(', ');
  if (line) line = (team ? team + ', ' : '') + line;

  if (!hit) return !line ? old : old.trim() ? old + '\n' + line : line;
  var head = old.slice(0, hit.index), tail = old.slice(hit.index + hit[0].length);
  if (!line) {                                            // 다 풀었다 — 비는 줄도 같이 없앤다
    if (/\n$/.test(head)) head = head.slice(0, -1);
    else if (!head) tail = tail.replace(/^\n/, '');
  }
  return head + line + tail;
}

/**
 * '현장참석' 탭을 읽는다. 탭이 없으면 null, 머리글을 못 읽으면 { reason }.
 * places 에 없는 조 이름은 버리지 않고 unknown 에 센다 (손으로 잘못 적은 것 — 동기화가 알린다).
 * people[id] = { row(0부터), team, home, records:{ 날짜:{ team, state } }, notes:{ 날짜: 글 } } · colOf[날짜] = 열(1부터)
 */
function DG_openOnsite_(ss, tz, places) {
  var sheet = ss.getSheetByName(DG_TAB_ONSITE);
  if (!sheet) return null;
  var range = sheet.getDataRange(), rows = range.getValues(), head = DG_findHeaderRow(rows);
  var names = head === -1 ? [] : DG_lowerRow_(rows[head]);
  var col = { id: names.indexOf('id'), team: names.indexOf('team'), home: names.indexOf('현장조'), count: names.indexOf('횟수') };
  if (col.id === -1 || col.home === -1) return { sheet: sheet, reason: 'no-header' };
  var days = DG_buildSessions(rows[head], tz, { lenient: true });
  if (!days.length) return { sheet: sheet, reason: 'no-dates' };

  var notes = range.getNotes(), colOf = {}, people = {}, last = head, unknown = 0;
  days.forEach(function (d) { colOf[d.date] = d.col + 1; });
  var squash = function (t) { return String(t).replace(/\s/g, '').toUpperCase(); };
  var real = {};
  Object.keys(places).forEach(function (t) { real[squash(t)] = t; });
  for (var r = head + 1; r < rows.length; r++) {
    var id = DG_normalizeId_(rows[r][col.id]);
    if (!id) continue;
    last = r;
    var home = String(rows[r][col.home] == null ? '' : rows[r][col.home]).trim(), one = { row: r, home: real[squash(home)] || '', records: {}, notes: {} };
    if (home && !one.home) unknown++;
    one.team = col.team === -1 ? '' : String(rows[r][col.team]).trim();
    days.forEach(function (d) {
      var v = String(rows[r][d.col] == null ? '' : rows[r][d.col]).trim(), planned = /예정$/.test(v), t = real[squash(v.replace(/예정$/, ''))];
      if (notes[r][d.col]) one.notes[d.date] = String(notes[r][d.col]);
      if (v && !t) unknown++;
      if (t) one.records[d.date] = { team: t, state: planned ? 'planned' : 'came' };
    });
    people[id] = one;
  }
  return { sheet: sheet, col: col, firstDate: days[0].col, colOf: colOf, people: people, last: last, unknown: unknown,
           dates: days.map(function (d) { return d.date; }) };
}

/**
 * 탭을 만든다: 1행 강의명 · 2행 머리글과 날짜 (출석부(DB) 의 두 줄을 그대로).
 * ⚠️ dgArchive.gs 의 dgaMakeOnsite_ 와 **같은 모양**이어야 한다 (새 기수 시작이 거기서 만든다. verify-gas-archive 가 견준다).
 */
function DG_makeOnsiteTab_(ss, roster, headIdx, sessions) {
  var sheet = ss.insertSheet(DG_TAB_ONSITE, ss.getSheets().length);
  var k = DG_ONSITE_HEAD.length, first = sessions[0].col, n = sessions[sessions.length - 1].col - first + 1;
  var short = k + n - sheet.getMaxColumns();
  if (short > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), short);
  sheet.getRange(1, 1, sheet.getMaxRows(), k + n).setNumberFormat('@');   // '1-2' 같은 조 이름이 날짜로 바뀌지 않게
  sheet.getRange(1, k, sheet.getMaxRows(), 1).setNumberFormat('0');       // 횟수는 수식이다 (글자 칸이면 수식이 글로 남는다)
  DG_copyOnsiteDates_(sheet, roster, headIdx, first, n, k + 1);
  sheet.getRange(2, 1, 1, k).setValues([DG_ONSITE_HEAD]).setFontWeight('bold');
  sheet.setFrozenRows(2);
  sheet.setFrozenColumns(k);
}

function DG_addOnsiteDate_(sheet, roster, headIdx, col) {
  var at = sheet.getLastColumn() + 1;
  if (at > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), 1);
  DG_copyOnsiteDates_(sheet, roster, headIdx, col, 1, at);
  sheet.getRange(3, at, sheet.getMaxRows() - 2, 1).setNumberFormat('@');
}

// 강의명 · 날짜 두 줄. 서식까지 옮긴 뒤(날짜 칸이 숫자로 보이지 않게) 값으로 굳힌다 (수식이면 딴 칸을 가리킨다).
function DG_copyOnsiteDates_(sheet, roster, headIdx, first, n, at) {
  var rows = headIdx ? 2 : 1;                             // 강의명 줄이 없는 시트면 날짜 줄만
  var from = roster.getRange(headIdx + 2 - rows, first + 1, rows, n), to = sheet.getRange(3 - rows, at, rows, n);
  from.copyTo(to, SpreadsheetApp.CopyPasteType.PASTE_NORMAL, false);
  from.copyTo(to, SpreadsheetApp.CopyPasteType.PASTE_VALUES, false);
}

function DG_columnName_(n) {
  var s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
  return s;
}

/** 동기화에 줄 것. 탭이 없으면 reason 만 — 동기화는 그때 DB 를 건드리지 않는다. */
function DG_readOnsite_(ss, tz, places) {
  var tab = DG_openOnsite_(ss, tz, places);
  if (!tab) return { reason: 'no-sheet' };
  if (tab.reason) return { reason: tab.reason };
  var byId = {};
  Object.keys(tab.people).forEach(function (id) { byId[id] = { team: tab.people[id].home, records: tab.people[id].records }; });
  return { byId: byId, dates: tab.dates, unknown: tab.unknown };
}

// ===========================================================================
// 기수 마무리 백업 (v36 · 보기용은 v39) — 시트의 탭을 줄 그대로 DB 에 담는다
//
// 새 기수에도 같은 시트를 쓰므로 이번 기수의 내용을 비워야 한다. 비우기 전에 여기로 담는다.
// 담은 뒤 **다시 읽어 견준다** — 200 이 왔다는 것만으로 다 들어갔다고 여기지 않는다.
// ===========================================================================

// 담을 탭. 시트에 붙은 dgArchive.gs 의 DGA_KEEP_TABS · DGA_WEEK_TAB 과 **같아야 한다**
// (그쪽이 보관용에 넣는 탭과 여기서 담는 탭이 어긋나면 비우기가 멈춘다. verify-gas-archive 가 견준다).
var DG_ARCHIVE_TABS = ['출석부(DB)', 'DG신청', '과제제출', '김밥', '하차', '돌봄일정', '일정', 'DG링크', '현장참석'];
var DG_ARCHIVE_OPTIONAL = ['현장참석'];           // 없어도 되는 탭 (한 번도 안 썼으면 아직 없다)
var DG_ARCHIVE_WEEK_TAB = /^(?:출석부|결석자)\((\d+(?:-\d+)?강)\)$/;
var DG_ARCHIVE_VIEW_TAB = /\d\s*강/;               // 보기용에서 담을 탭. 손으로 복사한 '1강 출석부_260329' 도 든다
var DG_ARCHIVE_STAMP_KEY = 'dg_archive_stamp';   // 문서 메타데이터 열쇠. dgArchive.gs 의 DGA_STAMP_KEY 와 같다
var DG_ARCHIVE_VIEW_KEY = 'dg_archive_view';     // 〃 { id, cohort } 보기용 시트. dgArchive.gs 의 DGA_VIEW_KEY 와 같다
var DG_ARCHIVE_CHUNK = 500;                      // 한 번에 보내는 줄 수

function DG_archive_(body) {
  var fail = function (message, code) {
    return { success: false, version: DG_VERSION, code: code || 'archive', message: message };
  };
  if (!DG_prop('DG_SUPABASE_URL') || !DG_prop('DG_SUPABASE_SERVICE_KEY')) {
    return fail('스크립트 속성 DG_SUPABASE_URL / DG_SUPABASE_SERVICE_KEY 가 없습니다.');
  }
  // 표식이 없으면 어느 기수의 것인지 알 수 없다. 이미 비우기 시작한 시트일 수도 있다.
  var cohort = DG_currentCohort();
  if (!cohort) return fail("출석부(DB) A1 에 'DG-2026' 같은 기수 표식이 없어 백업하지 않았습니다.", 'no-cohort');

  var ss = SpreadsheetApp.openById(DG_SHEET_ID);
  var names = function (book) { return book.getSheets().map(function (sh) { return sh.getName(); }); };
  var all = names(ss);
  var tabs = all.filter(function (n) { return DG_ARCHIVE_TABS.indexOf(n) !== -1 || DG_ARCHIVE_WEEK_TAB.test(n); });
  // 보기용의 주차 탭. 같은 이름이면 작업 시트 것을 담는다 (그쪽이 원본이고, 보기용은 그 사본이다).
  var inView = function (n) { return DG_ARCHIVE_VIEW_TAB.test(n) && tabs.indexOf(n) === -1; };

  if (body.step === 'start') {
    var absent = DG_ARCHIVE_TABS.filter(function (n) { return all.indexOf(n) === -1 && DG_ARCHIVE_OPTIONAL.indexOf(n) === -1; });
    if (absent.length) return fail("시트에 '" + absent.join("' · '") + "' 탭이 없습니다. 탭 이름을 확인하세요.");
    var others = names(DG_archiveView_(ss, cohort));       // 못 열면 던진다 — 백업 번호도 만들지 않는다
    var made = DG_dbCall_('post', 'dg_archive_runs', { cohort_id: cohort }, 'return=representation');
    return { success: true, version: DG_VERSION, run: made[0].id, cohort: cohort, tabs: tabs.concat(others.filter(inView)),
             skipped: all.filter(function (n) { return tabs.indexOf(n) === -1; }) };
  }

  var run = String(body.run || '');
  if (!/^[0-9a-f-]{36}$/i.test(run)) return fail('백업 번호가 없습니다. 처음부터 다시 누르세요.');
  var found = DG_dbCall_('get', 'dg_archive_runs?select=cohort_id,finished_at,tabs&id=eq.' + run);
  if (!found.length || found[0].finished_at || found[0].cohort_id !== cohort) {
    return fail('이어서 할 수 있는 백업이 아닙니다. 처음부터 다시 누르세요.');
  }
  var kept = found[0].tabs || {};

  if (body.step === 'tab') {
    var name = String(body.tab || '');
    var past = inView(name), book = past ? DG_archiveView_(ss, cohort) : ss;
    var sheet = past || tabs.indexOf(name) !== -1 ? book.getSheetByName(name) : null;
    if (!sheet) return fail("백업할 탭이 아닙니다: '" + name + "'");
    var res = DG_archiveTab_(run, sheet, book.getSpreadsheetTimeZone());
    if (past) res.view = true;
    kept[name] = res;
    DG_dbCall_('patch', 'dg_archive_runs?id=eq.' + run, { tabs: kept }, 'return=minimal');
    return { success: true, version: DG_VERSION, tab: name, rows: res.rows, notes: res.notes };
  }

  if (body.step === 'finish') {
    var weeks = names(DG_archiveView_(ss, cohort)).filter(inView);
    var left = tabs.concat(weeks).filter(function (n) { return !kept[n]; });
    if (left.length) return fail('아직 담지 않은 탭이 있습니다: ' + left.join(', '));
    var at = new Date().toISOString();
    DG_dbCall_('patch', 'dg_archive_runs?id=eq.' + run, { finished_at: at }, 'return=minimal');
    var digests = {}, rows = 0;
    for (var t in kept) {
      if (!kept.hasOwnProperty(t)) continue;
      rows += kept[t].rows;
      if (!kept[t].view) digests[t] = kept[t].digest;   // 비우기가 볼 것은 작업 시트의 탭뿐이다
    }
    DG_archiveStamp_(ss, JSON.stringify({ run: run, cohort: cohort, at: at, tabs: digests }));
    return { success: true, version: DG_VERSION, cohort: cohort, finishedAt: at,
             tabs: tabs.length + weeks.length, view: weeks.length, rows: rows };
  }
  return fail('모르는 단계입니다: ' + body.step);
}

// 보기용 스프레드시트를 연다. 어느 것인지는 시트 메뉴 '보기용 시트 지정' 이 문서 메타데이터에 남긴다.
// 조용히 건너뛰지 않는다 — 지난 주차의 결석 사유가 빠진 백업을 '마쳤다' 고 하면 안 된다.
function DG_archiveView_(ss, cohort) {
  var meta = ss.getDeveloperMetadata().filter(function (m) { return m.getKey() === DG_ARCHIVE_VIEW_KEY; })[0];
  var view = meta ? JSON.parse(meta.getValue()) : {};
  var again = "출석부(DB) 시트의 메뉴 '출석부 보관 → 보기용 시트 지정' 을 한 번 더 하세요.";
  if (!view.id) throw new Error('지난 주차 탭이 있는 보기용 시트가 어느 것인지 모릅니다. ' + again);
  if (view.cohort !== cohort) throw new Error('보기용 시트가 ' + (view.cohort || '다른 기수') + ' 때 지정한 것입니다. ' + again);
  try { return SpreadsheetApp.openById(view.id); }
  catch (e) { throw new Error("보기용 시트를 열지 못했습니다. 보기용의 공유에 dev 계정이 '뷰어' 로 있는지 확인하세요. (" + e.message + ')'); }
}

// 탭 하나를 담고 다시 읽어 견준다. 다르면 던진다 (끝 표시가 안 찍힌다).
function DG_archiveTab_(run, sheet, tz) {
  // getDataRange 는 값이 있는 데까지만이라 그 밖의 셀 노트를 놓친다. 탭 전체를 읽는다.
  var range = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns());
  var values = range.getValues(), notes = range.getNotes();
  var name = sheet.getName();
  var rows = [], noteCount = 0;

  for (var r = 0; r < values.length; r++) {
    var cells = values[r].map(function (v) { return DG_archiveCell_(v, tz); });
    while (cells.length && cells[cells.length - 1] === '') cells.pop();
    var ns = [];
    notes[r].forEach(function (n, c) { if (n) ns.push([c + 1, String(n)]); });
    noteCount += ns.length;
    if (cells.length || ns.length) {
      rows.push({ run_id: run, tab: name, row_no: r + 1, cells: cells, notes: ns.length ? ns : null });
    }
  }

  var where = 'run_id=eq.' + run + '&tab=eq.' + encodeURIComponent(name);
  DG_dbCall_('delete', 'dg_archive?' + where, null, 'return=minimal');   // 같은 탭을 다시 담을 때 옛 줄이 안 섞이게
  for (var i = 0; i < rows.length; i += DG_ARCHIVE_CHUNK) {
    DG_dbCall_('post', 'dg_archive', rows.slice(i, i + DG_ARCHIVE_CHUNK), 'return=minimal');
  }

  var line = function (x) { return JSON.stringify([x.row_no, x.cells, x.notes]); };
  var at = 0;
  while (true) {
    var page = DG_dbCall_('get', 'dg_archive?select=row_no,cells,notes&' + where + '&order=row_no&limit=1000&offset=' + at);
    for (var k = 0; k < page.length; k++, at++) {
      if (!rows[at] || line(page[k]) !== line(rows[at])) {
        throw new Error("'" + name + "' " + page[k].row_no + '행이 DB 에 다르게 들어갔습니다. 다시 누르세요.');
      }
    }
    if (!page.length) break;
  }
  if (at !== rows.length) {
    throw new Error("'" + name + "' 이 " + rows.length + '줄 가운데 ' + at + '줄만 들어갔습니다. 다시 누르세요.');
  }
  return { rows: rows.length, notes: noteCount, digest: DG_typedDigest_(values, range.getFormulas(), notes) };
}

// 칸 값을 DB 에 담을 꼴로. 날짜는 시트의 시간대로 적는다 (스크립트 시간대면 하루가 밀릴 수 있다).
function DG_archiveCell_(v, tz) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm:ss').replace(/ 00:00:00$/, '');
  }
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  return String(v == null ? '' : v).replace(/\u0000/g, '');   // Postgres 의 jsonb 는 이 글자를 못 담는다
}

// **손으로 적은 칸**(수식이 아닌 칸)과 셀 노트의 지문. 비우기가 '백업한 뒤 바뀐 것이 없는가' 를 본다.
// 수식 칸은 뺀다 — 나이처럼 날마다 저절로 바뀌고, 비우지도 않는다. 안 켠 체크박스(false)는 빈칸으로 본다.
// ⚠️ dgArchive.gs 의 dgaTypedDigest_ 와 **글자까지 같은 내용**이어야 한다. 한쪽만 고치면 비우기가 늘 멈춘다.
function DG_typedDigest_(values, formulas, notes) {
  var parts = [];
  for (var r = 0; r < values.length; r++) {
    for (var c = 0; c < values[r].length; c++) {
      var v = values[r][c];
      if (formulas[r][c] === '' && v !== '' && v !== false) {
        parts.push(r + ',' + c + '=' + (v instanceof Date ? 'D' + v.getTime() : typeof v + ':' + v));
      }
      if (notes[r][c]) parts.push(r + ',' + c + '#' + notes[r][c]);
    }
  }
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, parts.join('\n'), Utilities.Charset.UTF_8));
}

// 끝 표시를 문서 메타데이터에. 칸에 적지 않아 시트에 안 보이고, 시트에 붙은 스크립트도 읽을 수 있다.
function DG_archiveStamp_(ss, value) {
  var old = ss.getDeveloperMetadata().filter(function (m) { return m.getKey() === DG_ARCHIVE_STAMP_KEY; });
  if (old.length) old[0].setValue(value);
  else ss.addDeveloperMetadata(DG_ARCHIVE_STAMP_KEY, value, SpreadsheetApp.DeveloperMetadataVisibility.DOCUMENT);
}

// DB 에 묻고 답을 받는다. 200 대가 아니면 던진다. 백업(v36) · 김밥 신청(v37) · 현장참석(v38)이 쓴다.
function DG_dbCall_(method, path, payload, prefer) {
  var key = DG_prop('DG_SUPABASE_SERVICE_KEY');
  var headers = { apikey: key, Authorization: 'Bearer ' + key };
  if (prefer) headers.Prefer = prefer;
  var opts = { method: method, headers: headers, muteHttpExceptions: true };
  if (payload) { opts.contentType = 'application/json'; opts.payload = JSON.stringify(payload); }
  var res = UrlFetchApp.fetch(DG_prop('DG_SUPABASE_URL') + '/rest/v1/' + path, opts);
  var code = res.getResponseCode(), text = res.getContentText();
  if (code === 404) {
    var sql = /dg_lunch/.test(path) ? ['김밥 신청 표가', 'dg_lunch_request.sql']
            : /dg_onsite/.test(path) ? ['현장참석 표가', 'dg_onsite.sql'] : ['백업 표가', 'dg_archive.sql'];
    throw new Error(sql[0] + ' 없습니다. supabase/' + sql[1] + ' 을 Supabase SQL Editor 에서 한 번 실행하세요.');
  }
  if (code < 200 || code >= 300) throw new Error('Supabase ' + code + ': ' + text.slice(0, 200));
  return text ? JSON.parse(text) : [];
}

// ===========================================================================
// Supabase 밀어넣기
// ===========================================================================

/**
 * dg_attendance 에 upsert 한다.
 * @param rows [{ id:'이민재6550', date:'2025-11-02', status:'O' }, ...]
 * @returns 성공했으면 true
 */
function DG_pushRows(rows) {
  if (!rows || !rows.length) return true;

  var url = DG_prop('DG_SUPABASE_URL');
  var key = DG_prop('DG_SUPABASE_SERVICE_KEY');
  if (!url || !key) {
    Logger.log('스크립트 속성 DG_SUPABASE_URL / DG_SUPABASE_SERVICE_KEY 가 없습니다.');
    return false;
  }

  // 앱과 같은 대상만 건드린다.
  var cohort = DG_currentCohort();
  if (!cohort) {
    Logger.log('대상 표식(cohortHint) 이 없어 DB 밀어넣기를 건너뜁니다.');
    return false;
  }

  // id(이름+전화) → dg_members.id(uuid) 로 바꾼다.
  var uuidOf = DG_memberUuidMap(url, key, cohort);
  var payload = [];
  var unknown = [];
  for (var i = 0; i < rows.length; i++) {
    var uuid = uuidOf[rows[i].id];
    if (!uuid) { unknown.push(rows[i].id); continue; }
    payload.push({ member_id: uuid, session_date: rows[i].date, status: rows[i].status });
  }
  if (unknown.length) Logger.log('DB 명단에 없어 건너뜀: ' + unknown.join(', '));
  if (!payload.length) return false;

  var res = UrlFetchApp.fetch(url + '/rest/v1/dg_attendance?on_conflict=member_id,session_date', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      Prefer: 'resolution=merge-duplicates'
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('Supabase ' + code + ': ' + res.getContentText().slice(0, 200));
  }
  return true;
}

// 시트 상단의 대상 표식 (DG-2026 · 3기).
function DG_currentCohort() {
  var ss = SpreadsheetApp.openById(DG_SHEET_ID);
  var sheet = ss.getSheetByName(DG_TAB_ROSTER);
  if (!sheet) return '';
  var top = sheet.getRange(1, 1, Math.min(6, sheet.getLastRow()),
                           Math.min(12, sheet.getLastColumn())).getValues();
  for (var r = 0; r < top.length; r++) {
    for (var c = 0; c < top[r].length; c++) {
      var v = String(top[r][c] || '').trim();
      if (/^DG[-\s]?\d{4}$/i.test(v) || /^\d+\s*기$/.test(v)) {
        return v.replace(/\s+/g, '').toUpperCase();
      }
    }
  }
  return '';
}

// dg_members 에서 '이름+전화' → uuid 사전을 만든다.
//
// PostgREST 는 한 번에 1000행만 준다. 조용히 잘리므로 나눠 받는다.
// order 가 없으면 페이지마다 순서가 흔들려 빠지거나 겹친다.
function DG_memberUuidMap(url, key, cohort) {
  var out = {};
  var page = 0;
  var size = 1000;
  while (true) {
    var from = page * size;
    var res = UrlFetchApp.fetch(
      url + '/rest/v1/dg_members?select=id,name,phone&cohort_id=eq.'
        + encodeURIComponent(cohort) + '&order=id&limit=' + size + '&offset=' + from,
      {
        method: 'get',
        headers: { apikey: key, Authorization: 'Bearer ' + key },
        muteHttpExceptions: true
      });
    if (res.getResponseCode() !== 200) {
      throw new Error('dg_members 조회 실패: ' + res.getContentText().slice(0, 200));
    }
    var rows = JSON.parse(res.getContentText());
    for (var i = 0; i < rows.length; i++) {
      out[String(rows[i].name) + String(rows[i].phone || '')] = rows[i].id;
    }
    if (rows.length < size) break;
    page++;
  }
  return out;
}

/**
 * 자가 치유 — 시트와 DB 를 비교해 다른 칸만 민다.
 *
 * 시트에 사람이 직접 친 값과, doPost 의 밀어넣기가 실패한 건을 메운다.
  * 10분마다 돌게 등록한다:
 *   ScriptApp.newTrigger('DG_pushToDb').timeBased().everyMinutes(10).create()
 * (아래 DG_installTrigger 를 한 번 실행하면 된다)
 */
function DG_pushToDb() {
  var url = DG_prop('DG_SUPABASE_URL');
  var key = DG_prop('DG_SUPABASE_SERVICE_KEY');
  if (!url || !key) {
    Logger.log('스크립트 속성이 없어 중단합니다.');
    return;
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    Logger.log('다른 작업이 진행 중이라 이번 차례는 건너뜁니다.');
    return;
  }

  try {
    var tz = Session.getScriptTimeZone();
    var cohort = DG_currentCohort();
    if (!cohort) {
      Logger.log('대상 표식이 없어 중단합니다.');
      return;
    }

    var ss = SpreadsheetApp.openById(DG_SHEET_ID);
    var sheet = ss.getSheetByName(DG_TAB_ROSTER);
    var values = sheet.getDataRange().getValues();
    var headerRowIdx = DG_findHeaderRow(values);
    if (headerRowIdx === -1) { Logger.log("'id' 열이 없습니다."); return; }

    var headerRow = values[headerRowIdx];
    var idIdx = headerRow.map(function (h) {
      return String(h).trim().toLowerCase();
    }).indexOf('id');

    var todayISO = DG_todayISO(tz);
    var sessions = DG_buildSessions(headerRow, tz).filter(function (s) {
      return s.date <= todayISO;   // 아직 지나지 않은 회차는 건드리지 않는다
    });

    // 시트의 현재 값
    var sheetRows = [];
    for (var r = headerRowIdx + 1; r < values.length; r++) {
      var id = DG_normalizeId_(values[r][idIdx]);
      if (!id) continue;
      for (var s = 0; s < sessions.length; s++) {
        var cell = values[r][sessions[s].col];
        var status = cell instanceof Date
          ? Utilities.formatDate(cell, tz, 'yyyy-MM-dd')
          : String(cell).trim();
        if (!status) continue;   // 빈칸은 '모르는 것' 이다. 결석으로 만들지 않는다.
        sheetRows.push({ id: id, date: sessions[s].date, status: status });
      }
    }

    // DB 의 현재 값
    var uuidOf = DG_memberUuidMap(url, key, cohort);
    var idOfUuid = {};
    for (var name in uuidOf) {
      if (uuidOf.hasOwnProperty(name)) idOfUuid[uuidOf[name]] = name;
    }
    var dbValue = {};
    var page = 0, size = 1000;
    while (true) {
      var res = UrlFetchApp.fetch(
        url + '/rest/v1/dg_attendance?select=member_id,session_date,status'
          + '&order=member_id,session_date&limit=' + size + '&offset=' + (page * size),
        { method: 'get', headers: { apikey: key, Authorization: 'Bearer ' + key },
          muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) {
        Logger.log('dg_attendance 조회 실패: ' + res.getContentText().slice(0, 200));
        return;
      }
      var rows = JSON.parse(res.getContentText());
      for (var i = 0; i < rows.length; i++) {
        var sid = idOfUuid[rows[i].member_id];
        if (sid) dbValue[sid + '|' + rows[i].session_date] = rows[i].status || '';
      }
      if (rows.length < size) break;
      page++;
    }

    // 다른 칸만 민다
    var diff = [];
    for (var j = 0; j < sheetRows.length; j++) {
      var k = sheetRows[j].id + '|' + sheetRows[j].date;
      if (dbValue[k] !== sheetRows[j].status) diff.push(sheetRows[j]);
    }

    if (!diff.length) {
      Logger.log('맞출 것이 없습니다 (시트 ' + sheetRows.length + '칸 확인).');
      return;
    }

    // 한 번에 너무 많이 보내지 않는다
    for (var off = 0; off < diff.length; off += 500) {
      DG_pushRows(diff.slice(off, off + 500));
    }
    Logger.log('DB 를 시트에 맞췄습니다: ' + diff.length + '칸');
  } finally {
    lock.releaseLock();
  }
}

/**
 * 10분 트리거 등록. 한 번만 실행하면 된다 (중복 등록은 알아서 지운다).
 */
function DG_installTrigger() {
  var existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === 'DG_pushToDb') ScriptApp.deleteTrigger(existing[i]);
  }
  ScriptApp.newTrigger('DG_pushToDb').timeBased().everyMinutes(10).create();
  Logger.log('pushToDb 트리거를 10분마다 돌도록 등록했습니다.');
}

/**
 * 과제 아이디 점검 — 폼에 적은 아이디가 명단과 안 맞는 건을 시트에 적는다.
 *
 * 아이디가 안 맞으면 그 사람의 과제가 **조용히** 버려진다. 오류가 안 나서
 * 아무도 모르고, 본인은 냈다고 알고 있다.
 *
 * 이 목록이 왜 시트에 있어야 하는가: 지금까지는 GitHub 워크플로 로그에만
 * 남았는데, 저장소가 public 이라 그 로그에 실명을 적을 수 없다. 건수만 남기면
 * 누구를 고쳐야 할지 알 수 없다. 시트는 이름을 봐도 되는 자리이고, 고칠
 * 대상(폼 응답·명단)도 바로 여기 있다.
 *
 * 갈래를 나누는 이유는 손볼 곳이 다르기 때문이다.
 *   번호가 다름       이름은 명단에 있는데 뒤 4자리가 다르다 → 폼 응답을 고친다
 *   이름 한 글자 차이  뒤 4자리는 맞는다 ('조헤진' vs '조혜진') → 오타다
 *   명단에 없음       둘 다 안 맞는다 → 다른 기수이거나 아직 명단에 없다
 */
function DG_checkHomeworkIds() {
  var ss = SpreadsheetApp.openById(DG_SHEET_ID);
  var tz = Session.getScriptTimeZone();

  // --- 명단 ---------------------------------------------------------------
  var roster = ss.getSheetByName(DG_TAB_ROSTER);
  if (!roster) throw new Error("'" + DG_TAB_ROSTER + "' 탭이 없습니다.");
  var rv = roster.getDataRange().getValues();
  var rHead = DG_findHeaderRow(rv);
  if (rHead === -1) throw new Error("명단에 'id' 열이 없습니다.");
  var rIdIdx = rv[rHead].map(function (h) {
    return String(h).trim().toLowerCase();
  }).indexOf('id');

  var known = {};       // 정규화한 아이디 → true
  var byName = {};      // 이름 → [뒤 4자리]
  var byPhone = {};     // 뒤 4자리 → [이름]
  for (var r = rHead + 1; r < rv.length; r++) {
    var rid = DG_normalizeId_(rv[r][rIdIdx]);
    if (!rid) continue;
    known[rid] = true;
    var m = rid.match(/^(.*?)(\d{4})$/);
    if (!m) continue;
    if (!byName[m[1]]) byName[m[1]] = [];
    byName[m[1]].push(m[2]);
    if (!byPhone[m[2]]) byPhone[m[2]] = [];
    byPhone[m[2]].push(m[1]);
  }

  // --- 과제 탭 ------------------------------------------------------------
  //
  // DG_readHomework 를 쓰지 않는 이유: 그쪽은 앱에 넘길 값만 만든다.
  // 여기서는 **시트 몇 줄인지**를 알려줘야 사람이 찾아가서 고칠 수 있다.
  var hw = ss.getSheetByName(DG_TAB_HOMEWORK);
  if (!hw) throw new Error("'" + DG_TAB_HOMEWORK + "' 탭이 없습니다.");
  var hv = hw.getDataRange().getValues();
  var hHead = DG_findHeaderRowBy(hv, ['아이디', '타임스탬프', 'timestamp']);
  if (hHead === -1) throw new Error('과제 탭에서 헤더를 찾지 못했습니다.');

  var header = hv[hHead].map(function (h) { return String(h).trim().toLowerCase(); });
  var find = function (needles) {
    for (var i = 0; i < header.length; i++) {
      for (var n = 0; n < needles.length; n++) {
        if (header[i].indexOf(needles[n]) !== -1) return i;
      }
    }
    return -1;
  };
  var iId = find(['아이디']);
  var iPhone = find(['연락처']);
  var iLecture = find(['몇 강', '몇강']);
  var iTime = find(['타임스탬프', 'timestamp']);
  if (iId === -1) throw new Error('과제 탭에 아이디 열이 없습니다.');

  // 한 글자만 다른가 (바뀜·빠짐·더해짐 한 번까지)
  var oneApart = function (a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, diff = 0;
    while (i < a.length && j < b.length) {
      if (a.charAt(i) === b.charAt(j)) { i++; j++; continue; }
      if (++diff > 1) return false;
      if (a.length > b.length) i++;
      else if (a.length < b.length) j++;
      else { i++; j++; }
    }
    return diff + (a.length - i) + (b.length - j) <= 1;
  };

  var rows = [];
  var okCount = 0;
  for (var h = hHead + 1; h < hv.length; h++) {
    var raw = String(hv[h][iId] == null ? '' : hv[h][iId]).trim();
    var id = DG_normalizeId_(raw);
    if (!id) continue;

    // 앱과 같은 보완: 아이디에 번호가 없으면 연락처 뒷 4자리를 붙인다.
    // 여기서 안 맞추면 화면과 이 목록이 다른 말을 한다.
    if (iPhone !== -1 && !/\d{4}$/.test(id)) {
      var tail = String(hv[h][iPhone] == null ? '' : hv[h][iPhone]).replace(/[^0-9]/g, '').slice(-4);
      if (tail) id = id + tail;
    }

    if (known[id]) { okCount++; continue; }

    var mm = id.match(/^(.*?)(\d{4})$/);
    var name = mm ? mm[1] : id;
    var phone = mm ? mm[2] : '';
    var kind, hint;

    if (mm && byName[name]) {
      kind = '번호가 다름';
      hint = '명단은 ' + name + byName[name].join(' / ' + name);
    } else {
      var near = [];
      var cand = (mm && byPhone[phone]) || [];
      for (var c = 0; c < cand.length; c++) {
        if (oneApart(cand[c], name)) near.push(cand[c] + phone);
      }
      if (near.length) {
        kind = '이름 한 글자 차이';
        hint = '명단은 ' + near.join(' / ');
      } else {
        kind = '명단에 없음';
        hint = mm ? '' : '아이디 꼴이 아닙니다 (이름+전화 뒷 4자리)';
      }
    }

    rows.push([
      kind,
      h + 1,                       // 사람이 보는 줄 번호는 1부터
      raw,
      hint,
      iLecture !== -1 ? String(hv[h][iLecture] == null ? '' : hv[h][iLecture]).trim() : '',
      iTime !== -1 ? DG_parseWhen(hv[h][iTime], tz) : ''
    ]);
  }

  // 갈래로 묶어서 보여준다. 섞여 있으면 무엇부터 볼지 알 수 없다.
  var order = { '번호가 다름': 0, '이름 한 글자 차이': 1, '명단에 없음': 2 };
  rows.sort(function (a, b) {
    return (order[a[0]] - order[b[0]]) || (a[1] - b[1]);
  });

  DG_writeIdReport_(ss, tz, rows, okCount);
}

/**
 * 점검 결과를 '과제ID점검' 탭에 적는다. 있으면 지우고 다시 쓴다 —
 * 지난 결과가 남아 있으면 이미 고친 건까지 다시 고치려 들게 된다.
 */
function DG_writeIdReport_(ss, tz, rows, okCount) {
  var NAME = '과제ID점검';
  var sheet = ss.getSheetByName(NAME);
  if (!sheet) sheet = ss.insertSheet(NAME);
  sheet.clear();

  var when = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm');
  var summary = {};
  for (var i = 0; i < rows.length; i++) {
    summary[rows[i][0]] = (summary[rows[i][0]] || 0) + 1;
  }
  var parts = [];
  for (var k in summary) {
    if (summary.hasOwnProperty(k)) parts.push(k + ' ' + summary[k] + '건');
  }

  var out = [
    [when + ' 점검 · 명단과 맞은 제출 ' + okCount + '건 · 안 맞은 제출 ' + rows.length + '건', '', '', '', '', ''],
    [parts.length ? parts.join(' · ') : '안 맞는 것이 없습니다.', '', '', '', '', ''],
    ['아이디가 안 맞으면 그 사람의 과제가 조용히 버려집니다 (오류가 안 나서 안 보입니다).',
      '', '', '', '', ''],
    ['', '', '', '', '', ''],
    ['갈래', '과제 탭 줄', '적힌 아이디', '명단 후보', '몇 강', '제출 시각']
  ];
  var body = rows.length ? rows : [['', '', '(없음)', '', '', '']];
  sheet.getRange(1, 1, out.length, 6).setValues(out);
  sheet.getRange(out.length + 1, 1, body.length, 6).setValues(body);

  sheet.getRange(1, 1).setFontWeight('bold');
  sheet.getRange(out.length, 1, 1, 6).setFontWeight('bold');
  sheet.setFrozenRows(out.length);
  sheet.autoResizeColumns(1, 6);

  Logger.log('과제 아이디 점검: 맞음 ' + okCount + '건 · 안 맞음 ' + rows.length +
             '건 → ' + NAME + ' 탭');
  try {
    SpreadsheetApp.getUi().alert(
      '과제 아이디 점검\n\n' +
      '맞음 ' + okCount + '건 · 안 맞음 ' + rows.length + '건\n' +
      (parts.length ? parts.join('\n') : '') +
      '\n\n자세한 내용은 \'' + NAME + '\' 탭에 적었습니다.');
  } catch (e) {
    // 메뉴가 아니라 편집기에서 실행하면 UI 가 없다. 로그로 충분하다.
  }
}

/**
 * 시트 메뉴. onOpen 은 여기서 정의하지 않는다 —
 * 한 프로젝트에 onOpen 은 하나만 살기 때문이다.
 * 기존 onOpen 안에서 DG_addMenu(SpreadsheetApp.getUi()) 를 부르면 된다.
 *
 * ⚠️ 이 파일은 dev 계정 **독립** 프로젝트에 있어서(맨 위 상자), 시트에 붙은 onOpen 이
 * 이 함수를 부를 수 없다 — 지금은 메뉴가 안 뜬다. 아래 함수들은 이 프로젝트
 * 편집기에서 골라 ▶ 실행한다.
 */
function DG_addMenu(ui) {
  ui.createMenu('DGfinder')
    .addItem('지금 DB 에 맞추기', 'DG_pushToDb')
    .addItem('과제 아이디 점검', 'DG_checkHomeworkIds')
    .addItem('10분 트리거 등록', 'DG_installTrigger')
    .addItem('권한·설정 점검', 'DG_authorizeAndCheck')
    .addToUi();
}

// ===========================================================================
// 명단·링크·배치도·출결 읽기 (GET)
// ===========================================================================
/**
 * 읽어 줘도 되는 요청인가 (v33).
 *
 * 스크립트 속성 DG_READ_KEY 가 **없으면 연다** — 예전 동작 그대로다. 있으면
 * ?key= 가 같을 때만 연다. GAS 웹앱은 요청 헤더를 못 읽어서 주소에 싣는다.
 *
 * ⚠️ 열쇠를 응답 · 로그 어디에도 되돌려 적지 않는다. 저장소도 Actions 로그도 공개다.
 */
function DG_readAllowed_(e) {
  var want = DG_prop('DG_READ_KEY');
  if (!want) return true;
  var got = (e && e.parameter && e.parameter.key != null) ? String(e.parameter.key) : '';
  return got === want;
}

function doGet(e) {
  // 시트를 열기 **전에** 본다. 안 맞으면 아무것도 읽지 않고 돌려보낸다.
  if (!DG_readAllowed_(e)) {
    return DG_json({
      success: false,
      version: DG_VERSION,
      code: 'read-key',
      message: '읽기 열쇠가 맞지 않습니다.'
    });
  }

  try {
    var ss = SpreadsheetApp.openById(DG_SHEET_ID);
    var tz = Session.getScriptTimeZone();

    // ---------------------------------------------------------------------
    // [김밥 탭] — 결과 카드 한 줄: 오늘 이후(오늘 포함) 가장 가까운 회차
    // ---------------------------------------------------------------------
    //
    // ⚠️ **회차별 김밥(DG_readLunchByDate)에서 고른다 — 같은 탭을 따로 읽지 않는다.**
    // 예전에는 이 자리가 날짜 머리글을 30줄짜리 제 해석으로 따로 읽었다. 두 함수가
    // 같은 탭을 다르게 읽으니 한쪽만 고장 나는 일이 생겼다 — 결과 카드·조 요약은
    // 맞아 보이는데 목록·출석부만 얼어붙는 식이다. 연도 추론도 달랐다(여기는 늘
    // 올해를 붙였다). 이제 둘은 **같은 것을 읽고, 고장 나도 같이 고장 난다.**
    var lunchInfo = DG_readLunchByDate(ss, tz);
    var kimbapMap = {};
    var kbTodayISO = DG_todayISO(tz);
    var kbNext = '';
    for (var ki = 0; ki < lunchInfo.dates.length; ki++) {
      var kd = lunchInfo.dates[ki];
      if (kd >= kbTodayISO && (!kbNext || kd < kbNext)) kbNext = kd;
    }
    if (kbNext) {
      // 판정은 이미 DG_isLunchApplied 를 거쳤다 — byId 에는 신청한 회차만 'O' 로 든다.
      for (var kbId in lunchInfo.byId) {
        kimbapMap[kbId] = lunchInfo.byId[kbId][kbNext] ? 'O' : 'X';
      }
    }

    // ---------------------------------------------------------------------
    // [DG링크 탭] — 조·그룹 안내방과 배치도 이미지
    // ---------------------------------------------------------------------
    var telegramSheet = ss.getSheetByName(DG_TAB_LINKS);
    var telegramMap = {};
    var locationMap = {};
    if (telegramSheet) {
      var telValues = telegramSheet.getDataRange().getValues();
      var telHeaderIdx = -1, tTeamIdx = -1, tLinkIdx = -1, tLocIdx = -1, tMapIdx = -1;
      for (var ti = 0; ti < Math.min(5, telValues.length); ti++) {
        var th = telValues[ti].map(function (h) { return String(h).trim().toLowerCase(); });
        tTeamIdx = th.indexOf('team');
        tLinkIdx = th.indexOf('link');
        tLocIdx = th.indexOf('location');
        tMapIdx = th.indexOf('map');
        if (tTeamIdx !== -1 || tLinkIdx !== -1 || tLocIdx !== -1 || tMapIdx !== -1) {
          telHeaderIdx = ti; break;
        }
      }

      if (telHeaderIdx !== -1) {
        for (var tr = telHeaderIdx + 1; tr < telValues.length; tr++) {
          if (tTeamIdx !== -1 && tLinkIdx !== -1) {
            var tName = String(telValues[tr][tTeamIdx]).trim();
            if (tName) telegramMap[tName] = String(telValues[tr][tLinkIdx]).trim();
          }
          if (tLocIdx !== -1 && tMapIdx !== -1) {
            var locName = String(telValues[tr][tLocIdx]).trim();
            if (locName) locationMap[locName] = String(telValues[tr][tMapIdx]).trim();
          }
        }
      }
    }

    // ---------------------------------------------------------------------
    // [출석부(DB) 탭] — 명단 본체
    // ---------------------------------------------------------------------
    var sheet = ss.getSheetByName(DG_TAB_ROSTER);
    var data = sheet.getDataRange().getValues();
    var headerRowIdx = DG_findHeaderRow(data);
    if (headerRowIdx === -1) throw new Error("'id' 열을 찾을 수 없습니다.");

    var originalHeadersRaw = data[headerRowIdx];
    var headers = originalHeadersRaw.map(function (h) {
      return (h instanceof Date ? Utilities.formatDate(h, tz, 'M/d') : String(h)).trim().toLowerCase();
    });
    var idIdx = headers.indexOf('id');

    var todayISO = DG_todayISO(tz);
    var sessions = DG_buildSessions(originalHeadersRaw, tz);

    // 회차 이름. 시트에 적혀 있으면 그것을, 없으면 순서대로 'N강' 을 쓴다.
    var labelInfo = DG_readSessionLabels(data, headerRowIdx, sessions);
    var sessionLabels = labelInfo.map;

    // 김밥 — 회차별. 결과 카드의 한 줄(kimbapMap) 은 그대로 두고 이력을 더한다.
    // lunchInfo 는 위 [김밥 탭] 에서 이미 읽었다 — 결과 카드와 같은 것을 쓴다.
    var lunchByDate = lunchInfo.byId;

    // 대상 표식
    var cohortHint = '';
    for (var cr = 0; cr < Math.min(6, data.length) && !cohortHint; cr++) {
      for (var cc = 0; cc < Math.min(12, data[cr].length); cc++) {
        var cv = String(data[cr][cc] || '').trim();
        if (/^DG[-\s]?\d{4}$/i.test(cv) || /^\d+\s*기$/.test(cv)) {
          cohortHint = cv.replace(/\s+/g, '').toUpperCase();
          break;
        }
      }
    }

    // 가장 최근 지난 회차. 앱이 기본으로 고를 값이다.
    var currentSession = '';
    for (var si = 0; si < sessions.length; si++) {
      if (sessions[si].date <= todayISO) currentSession = sessions[si].date;
    }

    var jsonData = [];
    for (var i = headerRowIdx + 1; i < data.length; i++) {
      var rawId = DG_normalizeId_(data[i][idIdx]);
      if (!rawId) continue;

      var obj = {};
      if (rawId.length > 4) {
        obj['name'] = rawId.slice(0, -4);
        obj['phone'] = rawId.slice(-4);
      } else {
        obj['name'] = rawId;
        obj['phone'] = '';
      }
      obj['id'] = rawId;

      // 화면이 쓰는 값만 담는다.
      //
      // 예전에는 headers.forEach 로 전 컬럼을 담았는데, 그러면 시트에 개인정보
      // 컬럼이 생기는 순간 인증 없는 URL 로 그대로 공개된다.
      // 담을 열을 하나씩 적는다. 시트에는 Tel · 연락처 · 결혼 · 담당교역자 같은
      // 열이 더 있는데, 그건 여기로 내보내지 않는다.
      var teamIdx = headers.indexOf('team');
      var locIdx = headers.indexOf('location');
      var roleIdx = headers.indexOf('role');
      var noIdx = headers.indexOf('no.');
      var ageIdx = headers.indexOf('age');
      // 담당교역자. 시트마다 열 이름이 조금씩 달라 몇 가지를 순서대로 본다.
      var pastorIdx = -1;
      var pastorNames = ['담당교역자', '교역자', 'pastor', '담당'];
      for (var pn = 0; pn < pastorNames.length && pastorIdx === -1; pn++) {
        pastorIdx = headers.indexOf(pastorNames[pn]);
      }
      obj['team'] = teamIdx !== -1 ? String(data[i][teamIdx]).trim() : '';
      obj['location'] = locIdx !== -1 ? String(data[i][locIdx]).trim() : '';
      obj['role'] = roleIdx !== -1 ? String(data[i][roleIdx]).trim() : '';
      obj['team_no'] = noIdx !== -1 ? String(data[i][noIdx]).trim() : '';
      // 시트에서 몇 번째 줄인가. 화면의 명단 차례를 시트와 똑같이 맞추는 데 쓴다.
      // 'No.' 열로는 안 된다 — 비어 있거나 조를 다시 짜면서 어긋난 칸이 있고,
      // 그러면 그 사람만 명단 끝으로 밀려 시트와 순서가 달라진다.
      obj['sheetRow'] = i;
      obj['age'] = ageIdx !== -1 ? String(data[i][ageIdx]).trim() : '';
      // 하차·상담을 교역자별로 나눠 보려면 이 값이 있어야 한다.
      // (연락처·결혼 같은 열은 여전히 내보내지 않는다 — 화면이 쓰는 것만 담는다)
      obj['pastor'] = pastorIdx !== -1 ? String(data[i][pastorIdx]).trim() : '';

      obj['telegramLink'] = telegramMap[obj['team']] || '';
      obj['lunch'] = kimbapMap[obj['id']] || 'X';

      // 회차별 출결. 키는 YYYY-MM-DD 다 — 받는 쪽이 연도를 추측하지 않게.
      var att = {};
      for (var sj = 0; sj < sessions.length; sj++) {
        var cell = data[i][sessions[sj].col];
        var val = cell instanceof Date
          ? Utilities.formatDate(cell, tz, 'yyyy-MM-dd')
          : String(cell).trim();
        if (val) att[sessions[sj].date] = val;
      }
      obj['attendanceByDate'] = att;
      obj['attendance'] = att[currentSession] || '';
      obj['lunchByDate'] = lunchByDate[obj['id']] || {};

      jsonData.push(obj);
    }

    // 갈 수 있는 현장조 = 온라인이 아닌 조. '현장참석' 탭에 손으로 적은 조 이름을 이것과 견준다.
    var places = {};
    jsonData.forEach(function (m) { if (m.team && !DG_isOnline_(m.location)) places[m.team] = true; });

    return DG_json({
      success: true,
      version: DG_VERSION,
      data: jsonData,
      locationMap: locationMap,
      teamLinkMap: telegramMap,
      cohortHint: cohortHint,
      // true 면 시트에 적힌 강의명, false 면 순서로 매긴 'N강'
      sessionNamesFromSheet: labelInfo.fromSheet,
      today: todayISO,
      currentSession: currentSession,
      // [{ key:'11/02', date:'2025-11-02', label:'18강' }, ...]
      // 연도와 회차 이름을 GAS 가 확정한다. 받는 쪽은 추측하지 않는다.
      sessions: sessions.map(function (s) {
        return { key: s.key, date: s.date, label: sessionLabels[s.date] || '' };
      }),
      // 김밥 시트에서 읽은 회차 날짜. 동기화가 '시트에서 지워진 신청' 을
      // 가려내는 데 쓴다 — 신청자가 없는 회차도 들어 있어야 한다.
      lunchDates: lunchInfo.dates,
      // 김밥을 못 읽었으면 왜인지 — 'no-sheet' · 'no-header' · 'no-dates' (v31).
      // 동기화가 이것을 그대로 로그와 관리자 화면에 옮긴다.
      lunchReason: lunchInfo.reason || '',
      // 온라인 성도의 현장참석 (v38). { byId:{ id:{ team, records:{ 날짜:{ team, state } } } }, dates, unknown } 또는 { reason }
      onsite: DG_readOnsite_(ss, tz, places),
      // 과제 제출 목록. 인원마다 넣지 않고 따로 둔다 (대부분 몇 건 없다).
      homework: DG_readHomework(ss, tz),
      // 옛 동기화 스크립트 호환
      sessionDates: sessions.map(function (s) { return s.key; })
    });
  } catch (err) {
    return DG_json({ success: false, version: DG_VERSION, message: String(err.message || err) });
  }
}
