// 관리자 화면.
//
// 데이터는 index 와 같은 계층(members-data.js)에서 온다. 예전에는 '웹에 게시'
// 된 구글시트 CSV 를 직접 읽었는데, 그 URL 은 인증 없이 누구나 열 수 있어
// 명단 전체가 공개돼 있었다. 게다가 index 와 원본이 달라 두 화면이 서로 다른
// 값을 보여줄 수 있었다.
//
// ⚠️ 아래 로그인 확인은 화면 전환일 뿐 보호 장치가 아니다. 콘솔에서
//    sessionStorage 한 줄이면 통과한다. 이 화면이 보여주는 값은 모두 anon 키로
//    읽히는 것이라, 진짜로 가리려면 Supabase Auth 로 경로를 나눠야 한다.
//
// ⚠️ 이 화면은 이제 출결을 **쓴다**. 위 로그인 확인이 보호 장치가 아니라는 것이
//    한층 더 문제가 된다 — URL 을 아는 사람은 누구나 전 인원 출결을 한 번에
//    바꿀 수 있다. 진짜로 막으려면 Supabase Auth 가 필요하다.
//
// 쓰기는 DB 로 곧장 가지 않는다. 출결의 원본은 시트이고, 바뀐 사람만 모아
// GAS 로 보내면 GAS 가 시트에 쓴 뒤 DB 에 밀어넣는다 (members-data.js 참고).
import {
    addPrintMemos,
    adminExtrasStatus,
    setDataMode,
    knowsCohort,
    compareMemberOrder,
    editPrintMemo,
    ensureLoaded,
    getAttendanceHistory,
    getMembers,
    getMyAttendance,
    getMyHomework,
    getOnsiteAdmin,
    getPrintMemos,
    getSessions,
    getLastSync,
    getTeamExtras,
    getUpcomingLunches,
    getHomeworkChecker,
    getSessionExtras,
    getToday,
    homeworkKindLabel,
    isAbsent,
    isClassSession,
    isEditableStatus,
    isMakeup,
    isMissing,
    isPastSession,
    isPresent,
    loadAttendanceForSession,
    refresh,
    backupCourse, getLastBackup, requestSheetSync,
    saveAttendance,
    splitSubmissionLinks,
    subscribe,
    startAutoRefresh,
} from './scripts/members-data.js?v=158';

import { classifyStatus, renderTeamMatrixHTML } from './scripts/matrix-renderer.js?v=158';
// 검색칸은 초성으로도 찾는다 ('ㅇㅎㅇ' → 이희옥 · 'ㄴ' → 남1조).
// 조회 화면의 이름 찾기(findMember)도 이것을 쓴다 — 규칙을 한 곳에 둔다.
import { matches as hangulMatches } from './scripts/hangul.js?v=158';
import { hasAdminSession, verifyAdmin, adminSignOut } from './scripts/admin-auth.js?v=158';
import { openLunchTab, setupLunchTab } from './scripts/admin-lunch.js?v=158';
import { openOnsite, setupOnsite } from './scripts/admin-onsite.js?v=158';

// 관리자 화면은 표를 **관리자 토큰으로** 읽는다 (표는 관리자만 읽게 잠겨 있다 — v135).
// 데이터를 부르기 전에 맨 먼저 정한다. 조회 화면은 이것을 부르지 않는다.
setDataMode('admin');

// 로그인 확인
//
// 세션이 아예 없으면 바로 내보낸다. 있으면 화면을 그리면서 **서버에 물어** 확인한다.
//
// ⚠️ 이 줄이 막는 것은 없다 — 브라우저 코드는 누구나 고쳐 쓸 수 있다. 실제로 막는 것은
// DB(나이 · 담당교역자)와 GAS(동기화 실행 · 기록 지우기)다 (docs/HANDOVER.md).
// 예전에는 `sessionStorage.adminLoggedIn` 이 **있기만 하면** 들여보냈다 — 그 뒷문은 없앴다.
if (!hasAdminSession()) {
    window.location.replace('index.html');
} else {
    verifyAdmin().then((state) => {
        // 'unknown'(연결 실패)이면 내보내지 않는다. 잠깐 끊긴 것으로 쫓아내면 하던 일을 잃는다.
        if (state === 'denied') window.location.replace('index.html');
    });
}

// 데이터 저장 변수
let memberData = [];

// DOM 요소
const themeToggle = document.getElementById('themeToggle');
const logoutBtn = document.getElementById('logoutBtn');
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

// 검색 모드 요소

// 조별/개인별 보기 요소
const teamsGrid = document.getElementById('teamsGrid');
const membersGrid = document.getElementById('membersGrid');
const teamModal = document.getElementById('teamModal');
const teamModalClose = document.getElementById('teamModalClose');
const teamModalTitle = document.getElementById('teamModalTitle');
const teamMembersList = document.getElementById('teamMembersList');
const teamFilter = document.getElementById('teamFilter');
const memberFilter = document.getElementById('memberFilter');

async function loadData() {
    try {
        // 전 명단을 받는다 (관리자 토큰으로). 명단을 브라우저에 저장해 두지 않으므로 늘 새로 받는다.
        await ensureLoaded();

        memberData = getMembers();
        console.log('✅ 데이터 로드 완료:', memberData.length, '명');

        renderTeamsView();
        renderMembersView();
        warnAdminExtras();
    } catch (error) {
        console.log('❌ 데이터 로드 실패:', error);
        alert('데이터를 불러오는 중 오류가 발생했습니다. 인터넷 연결을 확인해주세요.');
    }
}

/**
 * 나이 · 담당교역자를 못 받아 왔으면 말한다.
 *
 * 이 둘은 로그인한 관리자에게만 DB 가 준다. 못 받으면 카드의 나이 줄과 조 카드의 교역자가
 * **그냥 빈다** — 오류가 안 나서, 값이 원래 없는 것으로 읽힌다. 그래서 알린다.
 */
function warnAdminExtras() {
    if (adminExtrasStatus() !== 'failed') return;
    setSyncInfo('나이 · 담당교역자를 불러오지 못했습니다. 로그아웃한 뒤 다시 로그인해 보세요.', 'fail');
}

// 캐시로 먼저 그렸다면 갱신이 끝났을 때 다시 그려야 한다.
// 안 그리면 화면에는 옛 값이 남고, 보는 사람은 그것이 옛것인 줄 모른다.
subscribe((event) => {
    if (event.type !== 'refresh' && event.type !== 'cohort-changed') return;
    memberData = getMembers();
    renderTeamsView(teamFilter ? teamFilter.value : '');
    renderMembersView(memberFilter ? memberFilter.value : '');
    warnAdminExtras();

    // 결석 현황도 받아 둔 값이다. 새로 가져왔으면 다시 센다.
    if (abHistory) { abHistory = null; loadAbsence(); }

    // 마지막 동기화 줄도 새로 읽는다 — 방금 돈 것이 반영돼야 한다.
    renderLastSync();

    // 김밥 신청도 열어 두었으면 새로 읽는다 (고치는 중이면 그쪽이 알아서 건너뛴다).
    if (document.getElementById('lunchTab')?.classList.contains('active')) openLunchTab({ quiet: true });
    if (attOnsiteOpen()) openOnsite({ quiet: true });

    // 출석부 출력도 스냅숏이다. 시트에서 새로 가져왔으면 **주차 목록부터**
    // 다시 세우고 김밥·과제를 다시 읽는다 — 이번 주 회차가 새로 생겼을 수도,
    // 옛 체크가 그대로 남아 있을 수도 있다.
    if (prSessionDate) {
        prSyncSessions();
        loadPrintData();
    }

    // 출석 관리 탭만 값을 스냅숏으로 떠 놓는다. 목록 화면은 그릴 때마다 최신을
    // 읽지만 여기는 로드 시점 값을 붙들고 있어, 새 데이터가 와도 모른다.
    //
    // 옛 값을 붙들고 있으면 사고가 난다 — DB 에는 ◎ 가 있는데 화면에는 빈칸으로
    // 보이고, 그 상태로 '빈칸 → 결석' 을 누르면 이수자가 결석으로 저장된다.
    // 그렇다고 편집 중에 덮으면 입력하던 것이 날아간다. **덮지 말고 알린다.**
    if (!attReady) return;
    if (attChanges().length === 0) {
        attSnapshot();
        renderAttList();
    } else {
        attStale = true;
        updateAttSummary();
    }
});
// 테마 토글
themeToggle.addEventListener('click', () => {
    document.body.classList.toggle('dark-mode');
});

// 로그아웃
if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
        if (confirm("로그아웃 하시겠습니까?")) {
            // 세션을 지우고(서버에도 알린다) 로그인 페이지로. 서버가 답이 없어도 나간다.
            adminSignOut().finally(() => { window.location.href = 'index.html'; });
        }
    });
}

setupLunchTab(document.getElementById('lunchTab'), { compareTeamName });

// 출석 관리 — '조별 출석' 과 '온라인 → 현장'. 고르던 것은 옮겨 다녀도 그대로 남는다.
const attModeBtns = [...document.querySelectorAll('[data-att-mode]')];
setupOnsite(document.getElementById('onsitePanel'), { compareTeamName, nearestSessionDate });
function attOnsiteOpen() {
    return document.getElementById('attendanceTab')?.classList.contains('active')
        && !document.getElementById('onsitePanel')?.hidden;
}
for (const btn of attModeBtns) {
    btn.addEventListener('click', () => {
        const onsite = btn.dataset.attMode === 'onsite';
        for (const b of attModeBtns) b.setAttribute('aria-pressed', String(b === btn));
        document.getElementById('onsitePanel').hidden = !onsite;
        document.getElementById('attTeamPanel').hidden = onsite;
        if (onsite) openOnsite();
        else loadAttendance();
    });
}

// 탭 전환
tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        const tabName = btn.dataset.tab;
        
        // 모든 탭 버튼과 콘텐츠 비활성화
        tabBtns.forEach(b => b.classList.remove('active'));
        tabContents.forEach(c => c.classList.remove('active'));
        
        // 선택된 탭 활성화
        btn.classList.add('active');
        document.getElementById(`${tabName}Tab`).classList.add('active');

        // 출결·출석부 자료는 탭을 열 때 한 번만 받는다.
        if (tabName === 'attendance') { loadAttendance(); if (attOnsiteOpen()) openOnsite({ quiet: true }); }
        if (tabName === 'absence') openAbsenceTab();
        if (tabName === 'lunch') openLunchTab();
        if (tabName === 'print') openPrintTab();
    });
});

// ==================== 시트 동기화 ====================
//
// 두 단계인 이유: 동기화가 끝나도 앱은 캐시를 들고 있다. 누군가는 다시 읽어야
// 하는데, 워크플로가 언제 끝나는지 앱은 모른다. 그래서 버튼을 나눠 둔다.

const syncBtn = document.getElementById('syncBtn');
const syncReloadBtn = document.getElementById('syncReloadBtn');
const syncInfo = document.getElementById('syncInfo');

function setSyncInfo(msg, kind = '') {
    if (!syncInfo) return;
    syncInfo.textContent = msg;
    syncInfo.className = 'sync-info' + (kind ? ' ' + kind : '');
}

/**
 * 다음 자동 동기화 시각. 워크플로의 cron 과 같은 규칙이다 (2시간마다 :20 UTC).
 *
 * 언제 저절로 도는지 안 보이면 기다릴 수가 없어서 버튼부터 누르게 된다 —
 * 실제로 자동 실행 8분 전에 손으로 돌린 적이 있다.
 *
 * ⚠️ 워크플로의 cron 을 고치면 여기도 같이 고칠 것. 두 곳에 적힌 값이
 * 어긋나면 화면이 거짓말을 한다.
 *
 * ⚠️ **cron 대로 오지 않는다.** GitHub 이 예약 실행을 흘려서 실측은 하루
 * 네 번쯤이다(2026-08~09, 218회/51일 · 간격 3~8시간). 그래서 아래 문구도
 * '2시간마다' 가 아니라 '두세 시간마다' 이고 '무렵' 이다.
 */
function nextAutoSync(now = new Date()) {
    const t = new Date(now.getTime());
    t.setUTCMinutes(20, 0, 0);
    // 짝수 시 :20 이 지나갔으면 다음 짝수 시로
    if (t <= now || t.getUTCHours() % 2 !== 0) {
        t.setUTCHours(t.getUTCHours() + (t.getUTCHours() % 2 === 0 ? 2 : 1));
    }
    return t;
}

function syncIdleMessage(now = new Date()) {
    const next = nextAutoSync(now);
    const hhmm = next.toLocaleTimeString('ko-KR',
        { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' });
    // '무렵' 인 이유: GitHub 의 예약 실행은 30~45분씩 밀린다. 정확한 시각을
    // 적어 두면 그 시각에 안 돌았을 때 고장으로 읽힌다.
    return `두세 시간마다 저절로 가져옵니다 (다음 ${hhmm} 무렵). ` +
           `급하면 여기서 바로. 보통 1~4분 걸립니다.`;
}

setSyncInfo(syncIdleMessage());

// ---- 가져오는 동안 ----
//
// 버튼은 GitHub 에 실행을 '요청' 만 하고 바로 돌아온다. 끝날 때까지 화면에 움직이는 것이
// 없으면 눌린 줄 몰라 또 누른다. 5초마다 지난 시간을 고쳐 적고, 끝나면 걸린 시간을 적는다.
//
// 끝난 것은 여기서 따로 묻지 않는다. 자동 새로고침(startAutoRefresh)이 dg_sync_log 의 끝 표시를
// 보고 자료를 다시 읽으면, 그 뒤에 불리는 renderLastSync 가 알아챈다.
const SYNC_TICK_MS = 5000;
// 워크플로가 20분에서 잘린다 (sync-db.yml timeout-minutes). 1분은 시작을 기다리는 몫이다.
const SYNC_WAIT_MS = 21 * 60 * 1000;
// 이보다 오래 걸리면 시트가 늦게 열리는 날이다. 멈춘 것이 아니라 다시 해 보는 중이라고 말한다.
const SYNC_LONG_MS = 5 * 60 * 1000;

/** 진행 중인 가져오기. { started: 누른 때, before: 누르기 전의 끝 표시, timer } */
let syncWatch = null;

const secondsText = (sec) => sec < 60 ? `${sec}초`
    : `${Math.floor(sec / 60)}분${sec % 60 ? ` ${sec % 60}초` : ''}`;

/** '방금' · '3분 전' · '2시간 전' · '4일 전' */
function agoText(iso, now = Date.now()) {
    const min = Math.floor((now - Date.parse(iso)) / 60000);
    if (min < 1) return '방금';
    if (min < 60) return `${min}분 전`;
    const hr = Math.floor(min / 60);
    return hr < 24 ? `${hr}시간 전` : `${Math.floor(hr / 24)}일 전`;
}

function watchSync(started, before) {
    stopSyncWatch();
    const watch = syncWatch = { started, before, timer: null };
    startAutoRefresh({ intervalMs: SYNC_TICK_MS, burstMs: SYNC_WAIT_MS, since: before });

    const tick = () => {
        const passed = Date.now() - started;
        // 다른 창을 보고 있으면 자동 새로고침도 쉰다. 그동안 끝났을 수 있으니 여기서 포기하지 않는다.
        if (passed > SYNC_WAIT_MS && !document.hidden) { giveUpSync(watch); return; }
        const sec = Math.floor(passed / SYNC_TICK_MS) * SYNC_TICK_MS / 1000;
        setSyncInfo(`가져오는 중입니다 · ${secondsText(sec)} 지남. ` +
                    (passed < SYNC_LONG_MS ? '보통 1~4분 걸립니다.'
                        : '시트가 늦게 열려 오래 걸리고 있습니다. 길면 20분까지 다시 해 봅니다.') +
                    ' 끝나면 저절로 새로 읽습니다.', 'ok');
        // 누른 때부터 5 · 10 · 15초에 맞춘다
        watch.timer = setTimeout(tick, SYNC_TICK_MS - passed % SYNC_TICK_MS);
    };
    tick();
}

function stopSyncWatch() {
    if (!syncWatch) return;
    clearTimeout(syncWatch.timer);
    syncWatch = null;
    startAutoRefresh();                 // 촘촘히 보던 것을 평상시(2분)로
}

/** 끝 표시가 안 온다. 한 번 더 읽어 보고, 그래도 아니면 사실대로 말한다. */
async function giveUpSync(watch) {
    try { await refresh(); await renderLastSync(); } catch { /* 아래에서 말한다 */ }
    if (syncWatch !== watch) return;    // 방금 읽은 것에 끝 표시가 있었다
    stopSyncWatch();
    unlockSyncBtn();
    setSyncInfo(`${secondsText(SYNC_WAIT_MS / 1000)}이 지나도 끝나지 않았습니다. ` +
                '이번 동기화는 실패한 것 같습니다. 다시 눌러 주세요.', 'fail');
}

// 연타 방지. GAS 쪽에서도 1분을 막지만, 주소를 직접 부르는 경우가 남으므로 양쪽에서 막는다.
// 가져오는 중이면 1분이 지나도 잠가 둔다. 또 누르면 같은 일을 한 번 더 줄 세울 뿐이다.
const SYNC_LOCK_MS = 60000;
let syncLockUntil = 0;
function unlockSyncBtn() {
    if (!syncBtn || syncWatch) return;
    const left = syncLockUntil - Date.now();
    if (left > 0) setTimeout(unlockSyncBtn, left);
    else syncBtn.disabled = false;
}

/**
 * **마지막 동기화를 화면에 적는다.**
 *
 * 이 값을 안 띄웠더니 dg_sync_log 에 줄이 하나도 안 쌓이는 채로 51일이 지나도
 * 아무도 몰랐다 — 시퀀스 권한이 빠져 insert 가 막혔는데 Actions 로그에만
 * 218번 찍혔다. 사람이 보는 자리에 있어야 다음엔 바로 드러난다.
 */
let lastSync = null;

async function renderLastSync() {
    const el = document.getElementById('syncLast');
    if (!el) return;
    // 대상(기수)을 아직 모르면 아무 말도 하지 않는다. 명단이 오면(refresh) 다시 불린다.
    // 여기서 '기록이 없습니다' 라고 하면, 처음 여는 브라우저에서 빨간 경고가 떴다 사라진다.
    if (!knowsCohort()) return;
    let last = null;
    try { last = await getLastSync(); } catch { /* 아래에서 '기록 없음' 으로 */ }

    lastSync = last;
    paintLastSync();

    // 누르기 전과 다른 끝 표시다 = 방금 가져온 것이 끝났고, 자료도 이미 다시 읽었다.
    if (syncWatch && last?.finishedAt && last.finishedAt !== syncWatch.before) {
        stopSyncWatch();
        unlockSyncBtn();
        setSyncInfo('✅ 동기화가 끝나 화면을 새로 읽었습니다' +
                    (last.seconds > 0 ? ` · ${secondsText(last.seconds)} 걸림` : ''), 'ok');
        warnAdminExtras();              // 다시 읽다 나이 · 교역자를 놓쳤으면 그 말이 먼저다
    }
}

function paintLastSync() {
    const el = document.getElementById('syncLast');
    const last = lastSync;
    if (!last || !last.finishedAt) {
        el.className = 'sync-last warn';
        el.textContent = '⚠️ 동기화 기록이 없습니다 — supabase/dg_sync_log.sql 을 다시 실행하세요.';
        return;
    }
    const when = new Date(last.finishedAt).toLocaleString('ko-KR',
        { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
          timeZone: 'Asia/Seoul' });

    // **김밥을 못 읽었으면 빨갛게.** 동기화는 그때 김밥을 넣지도 지우지도 않고
    // lunch 를 null 로 남긴다('신청 0건' 은 0 이다). 예전에는 이 줄이 '김밥 0' 을
    // 그냥 숫자로 보여줘서, 김밥 탭 머리글이 6행으로 밀린 채 열흘 동안 새 신청이
    // 안 들어오고 취소가 안 빠져도 아무도 몰랐다(2026-10).
    if (last.lunch === null) {
        el.className = 'sync-last warn';
        el.textContent = `⚠️ ${when} 동기화에서 김밥을 못 읽었습니다 — 김밥 탭의 탭 이름 · ` +
                         `위 10줄 안의 id 머리글 · 날짜 머리글(10/18 꼴)을 확인하세요. ` +
                         `그때까지 앱의 김밥은 지난번 그대로입니다.`;
        return;
    }

    const counts = [
        last.attendance != null ? `출석 ${last.attendance}` : '',
        last.homework != null ? `과제 ${last.homework}` : '',
        last.lunch != null ? `김밥 ${last.lunch}` : '',
    ].filter(Boolean).join(' · ');
    el.className = 'sync-last';
    el.replaceChildren('마지막 동기화 ', Object.assign(document.createElement('b'), { textContent: when }),
        ` (${agoText(last.finishedAt)})`,
        ...(last.seconds > 0
            ? [' · ', Object.assign(document.createElement('b'), { textContent: `${secondsText(last.seconds)} 걸림` })]
            : []),
        counts ? ' · ' + counts : '');
}

// 'N분 전' 은 가만히 두면 거짓말이 된다. 다시 묻지는 않고 글자만 고친다.
setInterval(() => { if (lastSync) paintLastSync(); }, 60000);

// 화면을 열면 바로 한 번. 명단이 아직 안 왔어도 이 줄은 따로 읽는다.
renderLastSync();

syncBtn?.addEventListener('click', async () => {
    syncBtn.disabled = true;
    const started = Date.now();
    syncLockUntil = started + SYNC_LOCK_MS;
    stopSyncWatch();
    setSyncInfo('요청하는 중...');
    try {
        // 누르기 전의 끝 표시를 새로 읽어 둔다. 화면이 들고 있는 것은 옛것일 수 있고, 그러면
        // 조금 전에 끝난 다른 동기화를 방금 누른 것으로 안다.
        const [before, res] = await Promise.all([getLastSync().catch(() => null), requestSheetSync()]);
        if (res.success) watchSync(started, (before || lastSync)?.finishedAt ?? null);
        else setSyncInfo(res.message, 'fail');
    } catch (err) {
        console.log('동기화 요청 실패:', err);
        setSyncInfo('요청 실패: ' + err.message, 'fail');
    } finally {
        unlockSyncBtn();
    }
});

syncReloadBtn?.addEventListener('click', async () => {
    syncReloadBtn.disabled = true;
    setSyncInfo('다시 읽는 중...');
    try {
        await refresh();
        if (attReady) await loadSessionAttendance();
        setSyncInfo('새 데이터를 읽었습니다.', 'ok');
    } catch (err) {
        console.log('화면 새로 고침 실패:', err);
        setSyncInfo('다시 읽지 못했습니다: ' + err.message, 'fail');
    } finally {
        syncReloadBtn.disabled = false;
    }
});

// ==================== 기수 마무리 · DB 백업 ====================
//
// 시트를 비우기(출석부(DB) 시트의 '새 기수 준비' 메뉴) 전에 한 번. 여기서 끝까지 가야
// 시트에 백업 표시가 남고, 그 표시가 있어야 비우기가 열린다.

const backupBtn = document.getElementById('backupBtn');
const backupTabs = document.getElementById('backupTabs');
let backingUp = false;

function setBackupInfo(msg, kind = '') {
    const el = document.getElementById('backupInfo');
    el.textContent = msg;
    el.className = 'sync-info' + (kind ? ' ' + kind : '');
}

function showBackupTabs(list) {
    backupTabs.replaceChildren(...list.map(([tab, rows]) => {
        const li = document.createElement('li');
        li.textContent = `${tab} ${rows}줄`;
        return li;
    }));
}

const backupWhen = (iso) => new Date(iso).toLocaleString('ko-KR',
    { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' });

// 펼칠 때 읽는다 — 평소에는 안 쓰는 기능이라 화면을 열 때마다 물을 까닭이 없다.
document.getElementById('courseEnd')?.addEventListener('toggle', async (e) => {
    if (!e.target.open || backingUp) return;
    try {
        const last = await getLastBackup();
        if (backingUp) return;
        setBackupInfo(last ? `마지막 백업 ${backupWhen(last.finishedAt)} · ${last.cohort}` : '아직 백업한 적이 없습니다.');
        showBackupTabs(Object.entries(last?.tabs || {}).map(([tab, t]) => [tab, t.rows]));
    } catch (err) {
        console.log('백업 기록 조회 실패:', err);
        if (!backingUp) setBackupInfo('백업 기록을 읽지 못했습니다 — supabase/dg_archive.sql 을 실행했는지 확인하세요.', 'fail');
    }
});

backupBtn?.addEventListener('click', async () => {
    backupBtn.disabled = true;
    backingUp = true;
    const done = [];
    showBackupTabs(done);
    setBackupInfo('준비하는 중...');
    try {
        const res = await backupCourse(({ tab, rows, index, total }) => {
            if (rows === undefined) return setBackupInfo(`${index + 1}/${total} ${tab} 담는 중... 창을 닫지 마세요.`);
            done.push([tab, rows]);
            showBackupTabs(done);
        });
        setBackupInfo(`${res.cohort} 백업을 마쳤습니다 (${backupWhen(res.finishedAt)}) · 탭 ${res.tabs}개(보기용 ${res.view}개 포함) · ${res.rows}줄. ` +
                      `이제 시트의 '새 기수 준비' 메뉴로 이어 가세요.` +
                      (res.skipped.length ? ` (담지 않은 탭 ${res.skipped.length}개는 비우기도 건드리지 않습니다)` : ''), 'ok');
    } catch (err) {
        console.log('백업 실패:', err);
        setBackupInfo('백업이 끝나지 않았습니다: ' + err.message, 'fail');
    } finally {
        backingUp = false;
        backupBtn.disabled = false;
    }
});

// 중간에 닫으면 끝 표시가 안 남는다. 다시 누르면 되지만, 모르고 닫지는 않게 한다.
window.addEventListener('beforeunload', (e) => { if (backingUp) e.preventDefault(); });

// ==================== 조별 보기 ====================

let allTeams = []; // 전체 조 데이터 저장

// 조 이름 자연 정렬. 출석 관리 탭도 같은 순서를 써야 두 화면이 어긋나지 않는다.
//
// 앞의 넷(Y 청년부 · C 청년부부 · 남 남장년부 · 여 여장년부)이 부서 차례다.
// 뒤의 것들은 여기 없는 접두어를 위한 자리로, 나오면 이 순서로 따라붙는다.
//
// 청년부가 YF · YM 으로 갈렸다. 접두어를 통째로 견주기 때문에 'YF' 를
// 여기 적어 두지 않으면 'Y' 로 읽히지 않고 **모르는 접두어**가 되어
// C · 남 · 여 뒤로 밀린다. 예전 Y 자리를 그대로 쓰게 둘 것.
// 'Y' 는 지난 기수 데이터에 남아 있어 자리를 비우지 않는다.
const TEAM_PREFERRED_ORDER = ['YF', 'YM', 'Y', 'C', '남', '여', 'O', '새', 'DG', 'V', 'M', 'W'];

function compareTeamName(a, b) {
    const getPrefix = (str) => (String(str).match(/^[가-힣A-Za-z]+/)?.[0] || '');
    const getNum = (str) => {
        const match = String(str).match(/\d+/);
        return match ? parseInt(match[0], 10) : 0;
    };

    const prefA = getPrefix(a);
    const prefB = getPrefix(b);

    if (prefA !== prefB) {
        const idxA = TEAM_PREFERRED_ORDER.indexOf(prefA);
        const idxB = TEAM_PREFERRED_ORDER.indexOf(prefB);

        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;

        return prefA.localeCompare(prefB, 'ko');
    }

    const numA = getNum(a);
    const numB = getNum(b);
    if (numA !== numB) return numA - numB;

    return String(a).localeCompare(String(b), 'ko', { numeric: true });
}

/**
 * 조의 담당교역자 — **조장 것 우선, 없으면 그 조 최빈값**.
 *
 * 조원마다 다르게 적혀 있는 조가 있어서 하나를 골라야 한다. 마지막으로 만난 값을
 * 쓰면 명단 차례가 바뀔 때마다 카드의 교역자가 바뀐다.
 */
function teamPastor(members) {
    const lead = members.find(m => (m.role || '').includes('조장') && (m.pastor || '').trim());
    if (lead) return lead.pastor.trim();

    const n = new Map();
    for (const m of members) {
        const p = (m.pastor || '').trim();
        if (p) n.set(p, (n.get(p) || 0) + 1);
    }
    // 같은 수면 가나다순 — 새로 그릴 때마다 이름이 바뀌면 안 된다
    return [...n.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))[0]?.[0] || '';
}

function renderTeamsView(filterText = '') {
    // 조별로 그룹화
    const teamGroups = {};
    memberData.forEach(member => {
        if (!teamGroups[member.team]) {
            teamGroups[member.team] = {
                name: member.team,
                location: member.location,
                pastor: '',
                members: []
            };
        }

        teamGroups[member.team].members.push(member);
    });
    
    // 조 이름 차례 (YF1, YF2, ..., YM1, ..., C1, ..., 남1, ..., 여1, ...)
    // 담당교역자는 조원이 다 모인 뒤에 정한다 (루프 안에서 정하면 마지막 값이 이긴다).
    for (const t of Object.values(teamGroups)) t.pastor = teamPastor(t.members);

    const sortedTeams = Object.values(teamGroups).sort((a, b) => compareTeamName(a.name, b.name));

    allTeams = sortedTeams;
    
    // 필터링 — 조 이름 · 위치 · 담당교역자. 초성만 치면 초성으로 견준다 (hangul.js).
    // 예전에는 글자 그대로만 견줘서 'ㅇㅁㅅ' 로는 이목사 조가 안 나왔다.
    const filteredTeams = filterText
        ? sortedTeams.filter(team =>
            hangulMatches(team.name, filterText) ||
            hangulMatches(team.location, filterText) ||
            hangulMatches(team.pastor, filterText)
          )
        : sortedTeams;
    
    // 카드 렌더링
    teamsGrid.innerHTML = '';
    if (filteredTeams.length === 0) {
        teamsGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-light); font-size: 16px;">검색 결과가 없습니다.</div>';
        return;
    }
    
    filteredTeams.forEach(team => {
        const card = document.createElement('div');
        card.className = 'team-card';
        const lunchCount = team.members.filter(m => (m.lunch && String(m.lunch).trim().toUpperCase() === 'O')).length;
        const pastorHtml = team.pastor ? `<span class="team-card-pastor" style="font-size: 13px; color: var(--text-light);"><span class="md-hw-link" style="text-decoration:none;cursor:default;">👤</span> ${escapeHtml(team.pastor)}</span>` : '';
        
        card.innerHTML = `
            <div class="team-card-header">
                <div class="team-card-name">${escapeHtml(team.name)}</div>
                <div class="team-card-count">${team.members.length}명</div>
            </div>
            <div class="team-card-location" style="display: flex; justify-content: space-between; align-items: center;">
                <span>${escapeHtml(team.location)}</span>
                ${pastorHtml}
            </div>
            <div class="team-card-actions-row" style="display: flex; justify-content: space-between; align-items: center; margin-top: 12px;">
                <div class="team-card-lunch">
                    🍱 김밥 ${lunchCount}개 <span style="font-size:0.9em; opacity:0.8;">(${team.members.length}명 중)</span>
                </div>
                <button type="button" class="team-members-btn" style="padding: 6px 12px; font-size: 13px; border-radius: 4px; background: var(--milk-beige); border: 1px solid rgba(0,0,0,0.1); cursor: pointer; color: var(--text-dark); font-weight: 600;">👥 명단</button>
            </div>
        `;
        
        card.addEventListener('click', (e) => {
            if (e.target.closest('.team-members-btn')) {
                showTeamMembers(team);
            } else {
                openAdminMatrixModal(team);
            }
        });
        teamsGrid.appendChild(card);
    });
}

// 조별 보기 필터
teamFilter.addEventListener('input', (e) => {
    renderTeamsView(e.target.value.trim());
});

/**
 * 전체 출석표 접기 버튼 배선.
 *
 * 버튼은 머리줄(모달)에 있고 표는 스크롤 영역에 있어 형제가 아니다. 그래서
 * **모달 안에서** 표를 찾는다 — 전역으로 찾으면 표가 둘일 때 첫 것을 집는다.
 */
function wireMatrixFold(modalEl) {
    modalEl?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-matrix-fold]');
        if (!btn) return;
        const table = modalEl.querySelector('.matrix-table');
        if (!table) return;
        const folded = table.classList.toggle('folded');
        btn.setAttribute('aria-expanded', folded ? 'false' : 'true');
        const total = table.querySelectorAll('thead th').length - 1;
        btn.textContent = folded ? `전체 ${total}회차 보기` : '최근 10회차만';
    });
}

let matrixToken = 0;
wireMatrixFold(document.getElementById('matrixModal'));

/**
 * 관리자용 전체 출석표.
 *
 * ⚠️ **`getStatus` 를 반드시 넘긴다.** 렌더러의 기본값은 `m.attendanceByDate` 인데,
 * 그 객체에는 `loadAttendanceForSession()` 이 읽은 회차 — 여기서는 **지금 고른
 * 출석관리 주차 한 회차** — 밖에 없다. 안 넘기면 나머지 열이 전부 `·` 로 나오는데
 * 오류가 안 나서 조용히 틀린다. (같은 브라우저로 조장 화면을 먼저 열었으면
 * localStorage 캐시 때문에 맞아 보인다 — 확인은 시크릿 창에서.)
 */
async function openAdminMatrixModal(team) {
    const modal = document.getElementById('matrixModal');
    const scrollEl = document.getElementById('matrixScroll');
    const titleEl = document.getElementById('matrixTitle');
    if (!modal || !scrollEl) return;

    // 결석 현황이 이미 읽어 둔 것이 있으면 그것을 쓴다 (요청을 아낀다)
    if (!abHistory) {
        try {
            abHistory = await getAttendanceHistory();
        } catch (err) {
            console.log('출결 이력 조회 실패:', err);
        }
    }
    const getStatus = (m, date) => abHistory?.get(m._uuid)?.get(date) ?? '';

    const draw = (extras) => {
        const res = renderTeamMatrixHTML(team.name, team.members, extras, { getStatus });
        if (titleEl) titleEl.innerHTML = res.titleText + (res.foldBtnHtml || '');
        scrollEl.innerHTML = res.tableHTML;
    };

    draw(null);          // 표부터 띄운다 — 김밥·과제는 도착하는 대로 다시 그린다

    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    const token = ++matrixToken;
    getTeamExtras(team.members)
        .then(extras => {
            if (token !== matrixToken || !modal.classList.contains('active')) return;
            draw(extras);
        })
        .catch(err => console.log('조 김밥·과제 조회 실패:', err));
}

// 매트릭스 모달 닫기
const matrixCloseBtn = document.getElementById('matrixCloseBtn');
if (matrixCloseBtn) {
    matrixCloseBtn.addEventListener('click', closeMatrixModal);
}

function closeMatrixModal() {
    const modal = document.getElementById('matrixModal');
    if (!modal) return;
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
}

// ESC 키 연동 (기존 ESC 핸들러에 추가)
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const matrixModal = document.getElementById('matrixModal');
        if (matrixModal && matrixModal.classList.contains('active')) {
            closeMatrixModal();
        }
    }
});

// 조원 목록 모달 표시
function showTeamMembers(team) {
    const lunchTotal = team.members.filter(m => (m.lunch && String(m.lunch).trim().toUpperCase() === 'O')).length;
    teamModalTitle.textContent = `${team.name} (${team.members.length}명 / 🍱 김밥 ${lunchTotal}개) · ${team.location}`;
    
    teamMembersList.innerHTML = '';
    team.members.forEach(member => {
        const card = document.createElement('div');
        card.className = 'team-member-card';
        const phoneDisplay = member.phone ? ` (${member.phone})` : '';
        const ageDisplay = member.age ? `${member.age}세` : '';
        const isLunchO = member.lunch && String(member.lunch).trim().toUpperCase() === 'O';
        const lunchBadge = isLunchO
            ? '<span class="badge-lunch-yes">🍱 김밥 O</span>'
            : '<span class="badge-lunch-no">김밥 X</span>';
        card.innerHTML = `
            <div class="team-member-id">${member.name}${phoneDisplay}${lunchBadge}</div>
            <div class="team-member-age">${ageDisplay}</div>
        `;
        teamMembersList.appendChild(card);
    });
    
    teamModal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

// 조원 목록 모달 닫기
function closeTeamModal() {
    teamModal.classList.remove('active');
    document.body.style.overflow = 'auto';
}

teamModalClose.addEventListener('click', closeTeamModal);
teamModal.addEventListener('click', (e) => {
    if (e.target === teamModal) {
        closeTeamModal();
    }
});

// ==================== 개인별 보기 ====================

function renderMembersView(filterText = '') {
    // 이름순 정렬
    const sortedMembers = [...memberData].sort((a, b) => {
        return a.name.localeCompare(b.name, 'ko');
    });
    
    // 필터링 — 이름 · 이름+번호 · 조 · 위치. 초성만 치면 초성으로 견준다 (hangul.js).
    const filteredMembers = filterText
        ? sortedMembers.filter(member =>
            hangulMatches(member.name, filterText) ||
            hangulMatches(member.name + (member.phone || ''), filterText) ||
            hangulMatches(member.team, filterText) ||
            hangulMatches(member.location, filterText)
          )
        : sortedMembers;
    
    membersGrid.innerHTML = '';
    if (filteredMembers.length === 0) {
        membersGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-light); font-size: 16px;">검색 결과가 없습니다.</div>';
        return;
    }
    
    filteredMembers.forEach(member => {
        const card = document.createElement('div');
        card.className = 'member-card';
        card.style.cursor = 'pointer';
        const phoneDisplay = member.phone ? ` (${member.phone})` : '';
        card.innerHTML = `
            <div class="member-card-id">${member.name}${phoneDisplay}</div>
            <div class="member-card-info">
                <div class="member-card-row">
                    <span class="member-card-label">조</span>
                    <span class="member-card-value team">${member.team}</span>
                </div>
                ${member.age ? `
                <div class="member-card-row">
                    <span class="member-card-label">나이</span>
                    <span class="member-card-value">${member.age}세</span>
                </div>` : ''}
                <div class="member-card-row">
                    <span class="member-card-label">위치</span>
                    <span class="member-card-value">${member.location}</span>
                </div>
            </div>
        `;
        card.addEventListener('click', () => showMemberDetail(member));
        membersGrid.appendChild(card);
    });
}

// ==================== 멤버 상세 모달 (출석/과제/김밥) ====================

const memberDetailModal = document.getElementById('memberDetailModal');
const memberDetailTitle = document.getElementById('memberDetailTitle');
const memberDetailBody = document.getElementById('memberDetailBody');
const memberDetailClose = document.getElementById('memberDetailClose');

function escapeHtml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function showMemberDetail(member) {
    const phoneDisplay = member.phone ? ` (${member.phone})` : '';
    memberDetailTitle.textContent = `${member.name}${phoneDisplay} · ${member.team} · ${member.location}`;
    memberDetailBody.innerHTML = '<div class="member-detail-loading">불러오는 중...</div>';
    memberDetailModal.classList.add('active');
    document.body.style.overflow = 'hidden';

    try {
        const [attRows, hwRows, upcomingLunch] = await Promise.all([
            getMyAttendance(member),
            getMyHomework(member),
            // 김밥은 다가오는 회차가 본론이다 — 지난 이력만 보면 이번에 합류한
            // 사람이 늘 '신청 내역 없음' 이 된다 (조회 화면과 같은 규칙).
            getUpcomingLunches(member).catch(() => []),
        ]);

        let html = '';

        // ── 출석 현황 ──
        // ⚠️ **세는 것은 지나간 회차뿐이다.** attRows 에는 다가오는 회차 한 칸이
        // 함께 들어온다(매트릭스와 같은 규칙) — 그리는 것은 맞고 세는 것은 아니다.
        const pastRows = attRows.filter(r => !r.upcoming);

        // 시트가 '과제' 로 바꿔 둔 칸은 출석으로 센다 (docs/RULES.md).
        const present = pastRows.filter(r => isPresent(r.status)).length;
        const absent = pastRows.filter(r => isAbsent(r.status)).length;
        const other = pastRows.length - present - absent;
        const lunchCount = pastRows.filter(r => r.lunch).length;

        const attSummary = [
            `총 ${pastRows.length}회차`,
            `출석 ${present}`,
            `결석 ${absent}`,
            other ? `그 외 ${other}` : '',
        ].filter(Boolean).join(' · ');

        html += `<div class="md-section">`;
        html += `<div class="md-section-head"><h3>📋 출석</h3><span class="md-summary">${attSummary}</span></div>`;
        if (attRows.length) {
            const upcomingCount = attRows.length - pastRows.length;
            html += `<div class="md-att-grid">`;
            html += [...attRows].reverse().map((r, idx) => {
                const st = classifyStatus(r.status);
                // 결석인데 과제+소감문을 냈으면 전체 출석표·조원 화면과 같은 모양으로.
                // 시트가 이미 '과제' 로 바꾼 칸은 classifyStatus 가 makeup 으로 주고,
                // 아직 X 인 칸은 여기서 칠한다. 둘은 모양이 같다 (docs/RULES.md).
                const isReplaced = st.cls === 'absent' && r.homework;
                const cls = isReplaced ? 'makeup' : st.cls;
                const label = isReplaced ? '과제' : st.label;
                const makeupCell = cls === 'makeup';
                // '과제+소감문' 이 아닌 제출(예습과제 등)도 낸 사실은 보여준다.
                // ⚠️ 흐리게 그리는 것은 **결석한 칸에만** 뜻이 있다 — 소감문은
                // 결석을 메우는 것이지 나온 주에 요구할 것이 아니다.
                const partKinds = r.homework ? [] : (r.homeworkKinds || []);
                const lacking = st.cls === 'absent' && partKinds.length > 0;
                // 노란 칸에는 언제나 📝 — 조원 화면·전체 출석표와 같다. 시트의 '과제' 는
                // 제출 기록을 기다리지 않는다 (docs/RULES.md '노란 칸의 📝').
                const hwIcon = makeupCell ? '<span class="hw-badge">📝</span>'
                             : lacking ? '<span class="hw-partial">📝</span>'
                             : (r.homework || partKinds.length) ? '📝' : '';
                const badges = (r.lunch ? '🍙' : '') + hwIcon;
                // 역순이라 다가오는 회차가 맨 앞이다. 그 칸은 접지 않고, 접는
                // 셈에서도 빼야 지난 회차가 예전처럼 열 칸 보인다.
                const rank = r.upcoming ? -1 : idx - upcomingCount;
                const hiddenClass = rank >= 10 ? ' md-hidden md-att-hidden' : '';
                const tip = r.upcoming ? '아직 안 온 회차'
                          : isReplaced ? '결석 — 과제와 소감문으로 메움'
                          : makeupCell && !r.homework ? `${st.title} — 시트에 과제로 처리됨 (제출 기록은 아직 앱에 없음)`
                          : lacking ? `${st.title} — ${homeworkKindLabel(partKinds)} 제출 (메우려면 과제와 소감문)`
                          : partKinds.length ? `${st.title} — ${homeworkKindLabel(partKinds)} 제출`
                          : st.title;
                return `<div class="att-chip ${r.upcoming ? 'upcoming' : cls}${hiddenClass}" title="${escapeHtml(r.key)} ${escapeHtml(r.name)} ${escapeHtml(tip)}">
                    <span class="att-date">${escapeHtml(r.key)}</span>
                    ${r.name ? `<span class="att-name">${escapeHtml(r.name)}</span>` : ''}
                    <span class="att-mark">${r.upcoming ? '예정' : escapeHtml(label)}</span>
                    <span class="att-badges">${badges}</span>
                </div>`;
            }).join('');
            html += `</div>`;
            if (pastRows.length > 10) {
                html += `<button class="md-more-btn" onclick="this.style.display='none'; document.querySelectorAll('.md-att-hidden').forEach(el => el.classList.remove('md-hidden'))">더보기 (${pastRows.length - 10}개)</button>`;
            }
        } else {
            html += `<div class="md-empty">출석 기록이 없습니다.</div>`;
        }
        html += `</div>`;

        // ── 김밥 현황 ──
        //
        // 지난 이력과 **다가오는 신청**을 함께 본다. 지난 것만 보면 이번에 명단에
        // 올라온 사람은 늘 '신청 내역 없음' 이 된다 — 결과 카드의 '김밥 O' 는
        // 시트에서 다가오는 회차를 읽은 값이라 서로 어긋난다 (docs/RULES.md).
        const lunchApplied = pastRows.filter(r => r.lunch);
        const upWhen = upcomingLunch.slice(0, 3).map(u => u.key).join(' · ')
                     + (upcomingLunch.length > 3 ? ` 외 ${upcomingLunch.length - 3}건` : '');
        const lunchSummary = [
            upcomingLunch.length ? `다가오는 ${upWhen} 신청` : '',
            lunchApplied.length ? `총 ${lunchApplied.length}회 신청` : '',
        ].filter(Boolean).join(' · ') || '신청 내역 없음';

        html += `<div class="md-section">`;
        html += `<div class="md-section-head"><h3>🍱 김밥</h3><span class="md-summary">${escapeHtml(lunchSummary)}</span></div>`;
        if (upcomingLunch.length || lunchApplied.length) {
            html += `<div class="md-lunch-list">`;
            // 다가오는 회차를 맨 앞에. 접지 않는다 — 지금 가장 궁금한 것이다.
            html += upcomingLunch.map(u =>
                `<span class="md-lunch-chip next"><b>예정</b> ${escapeHtml(u.key)}</span>`).join('');
            html += [...lunchApplied].reverse().map((r, idx) => {
                const hiddenClass = idx >= 10 ? ' md-hidden md-lunch-hidden' : '';
                return `<span class="md-lunch-chip${hiddenClass}">${r.name ? `<b>${escapeHtml(r.name)}</b> ` : ''}${escapeHtml(r.key)}</span>`;
            }).join('');
            html += `</div>`;
            if (lunchApplied.length > 10) {
                html += `<button class="md-more-btn" onclick="this.style.display='none'; document.querySelectorAll('.md-lunch-hidden').forEach(el => el.classList.remove('md-hidden'))">더보기 (${lunchApplied.length - 10}개)</button>`;
            }
        }
        html += `</div>`;

        // ── 과제 현황 ──
        html += `<div class="md-section">`;
        html += `<div class="md-section-head"><h3>📝 과제+소감문</h3><span class="md-summary">${hwRows.length ? `총 ${hwRows.length}건 제출` : '제출 내역 없음'}</span></div>`;
        if (hwRows.length) {
            html += `<div class="md-hw-list">`;
            // 차례는 데이터 계층이 정한다 (강 번호 내림차순). 여기서 제출일로 다시
            // 정렬하면 조원 화면과 순서가 달라지고, 제출 시각이 비어 있는 건이
            // 섞이면 그 사이에서 차례가 흔들린다.
            html += hwRows.map((r, idx) => {
                const when = r.submittedAt ? String(r.submittedAt).slice(0, 10) : '';
                const hiddenClass = idx >= 10 ? ' md-hidden md-hw-hidden' : '';
                // 파일을 두 개 이상 올리면 한 칸에 쉼표로 이어 붙어 온다.
                // 통째로 href 에 넣으면 아무것도 안 열린다 — 낱개로 갈라 준다.
                const { links, text } = splitSubmissionLinks(r.content);
                const many = links.length > 1;
                const linkHtml = links.length
                    ? links.map((url, n) => {
                        const label = many ? `제출물 ${n + 1} 열기` : '제출물 열기';
                        return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener" class="md-hw-link${many ? ' multi' : ''}" title="${label}" aria-label="${label}">🔗${many ? `<b>${n + 1}</b>` : ''}</a>`;
                      }).join('')
                    : (text ? `<span class="md-hw-link" title="${escapeHtml(text)}">📄</span>` : '');
                return `<div class="md-hw-row${hiddenClass}">
                    <span class="md-hw-lecture">${escapeHtml(r.lecture || '(미기재)')}</span>
                    <span class="md-hw-kind">${escapeHtml(r.kind || '')}</span>
                    <span class="md-hw-when">${escapeHtml(when)}</span>
                    <span class="md-hw-links${many ? ' many' : ''}">${linkHtml}</span>
                </div>`;
            }).join('');
            html += `</div>`;
            if (hwRows.length > 10) {
                html += `<button class="md-more-btn" onclick="this.style.display='none'; document.querySelectorAll('.md-hw-hidden').forEach(el => el.classList.remove('md-hidden'))">더보기 (${hwRows.length - 10}개)</button>`;
            }
        }
        html += `</div>`;

        memberDetailBody.innerHTML = html;
    } catch (err) {
        console.error('멤버 상세 조회 실패:', err);
        memberDetailBody.innerHTML = '<div class="md-empty">데이터를 불러오지 못했습니다.</div>';
    }
}

function closeMemberDetail() {
    memberDetailModal.classList.remove('active');
    document.body.style.overflow = 'auto';
}

memberDetailClose.addEventListener('click', closeMemberDetail);
memberDetailModal.addEventListener('click', (e) => {
    if (e.target === memberDetailModal) closeMemberDetail();
});

// 개인별 보기 필터
memberFilter.addEventListener('input', (e) => {
    renderMembersView(e.target.value.trim());
});

// ==================== 출석 관리 ====================
//
// 화면은 두 개의 Map 으로 돌아간다.
//
//   attBaseline : 시트에 저장돼 있는 값
//   attDraft    : 화면에서 고른 값
//
// 저장할 때 둘을 비교해 **다른 사람만** 보낸다. 전원을 보내면 사람이 시트에
// 직접 넣은 표기가 한 번에 지워진다.
//
// 앱이 쓰는 값은 O · X · 빈칸 뿐이다. '◎'(지난 기수 이수) · '−'(집계 제외) ·
// '돌봄' 같은 표기는 앱이 만든 것이 아니고 뜻도 모른다. 그런 칸은 baseline/draft
// 에 아예 넣지 않는다 — 넣으면 일괄 버튼 한 번에 지난 기수 기록이 날아간다.
// GAS 도 같은 규칙으로 그런 칸을 거부한다(kept). 한쪽만 바꾸면 어긋난다.

const ATT_PREFS_KEY = 'dg_admin_att_v1';
const ATT_STATES = [
    { value: 'O', label: 'O', title: '출석' },
    { value: 'X', label: 'X', title: '결석' },
];

const attSessionPicker = document.getElementById('attSessionPicker');
const attTeamPicker = document.getElementById('attTeamPicker');
const attSessionInfo = document.getElementById('attSessionInfo');
const attStaleNotice = document.getElementById('attStaleNotice');
const attReloadBtn = document.getElementById('attReloadBtn');
const attSummary = document.getElementById('attSummary');
const attList = document.getElementById('attList');
const attSaveInfo = document.getElementById('attSaveInfo');
const attSaveBtn = document.getElementById('attSaveBtn');

let attSessionDate = null;
let attTeam = '';                 // '' = 전체
let attBaseline = new Map();      // uuid → 시트 값 (O · X · '')
let attDraft = new Map();         // uuid → 화면에서 고른 값
let attLocked = new Map();        // uuid → 시트 표기 (앱이 못 건드리는 값)
let attSaving = false;
let attStale = false;             // 편집 중에 새 데이터가 도착했다
let attReady = false;             // 이 회차의 출결을 받아왔는가
let attLoading = false;
let attLoadedAtMs = 0;            // 마지막으로 읽은 시각

function attEsc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * 오늘과 가장 가까운 회차. 출석 관리·출석부 출력 둘 다 여기서 기본값을 잡는다.
 *
 * 거리가 같으면 이미 지난 쪽을 고른다 — 찍거나 정정할 것이 있는 쪽이다.
 */
function nearestSessionDate(sessions, today) {
    const day = (iso) => Date.parse(String(iso) + 'T00:00:00Z');
    const t = day(today);
    let best = null, bestDiff = Infinity, bestPast = 1;

    for (const s of sessions) {
        const diff = Math.abs(day(s.date) - t);
        const past = s.date <= today ? 0 : 1;
        if (diff < bestDiff || (diff === bestDiff && past < bestPast)) {
            best = s; bestDiff = diff; bestPast = past;
        }
    }
    return best ? best.date : null;
}

function attChanges() {
    const out = [];
    for (const [uuid, status] of attDraft) {
        if (attBaseline.get(uuid) !== status) out.push({ uuid, status });
    }
    return out;
}

/**
 * 손대지 않은 빈칸 = 결석.
 *
 * 출석부에 안 찍힌 사람은 결석이다. 예전에는 O 만 나가고 빈칸은 빈칸으로
 * 남아서, 결석자가 '기록 없음' 으로 쌓였다 — 수료 판정에서 출석도 결석도
 * 아닌 칸이 되어 나중에 한 명씩 되짚어야 했다.
 *
 * **사람이 일부러 지운 칸은 여기 들어오지 않는다.** 시트에 O 가 있던 것을
 * 화면에서 지웠다면 그건 '기록을 없애라' 는 뜻이므로 attChanges 쪽으로
 * 빈 값이 나간다 ('전체 지우기' 가 그 용도다).
 */
function attBlanks() {
    // ⚠️ 조를 안 골랐으면(=전체) 빈칸을 건드리지 않는다.
    //
    // attRoster() 가 전체일 때 **기수 전원**을 범위로 잡는다. 그 상태에서 한
    // 명을 고치면 전원에게 X 가 나갔다 — 명단에 갓 올라온 사람들이 지난
    // 회차 결석으로 찍힌 것이 그 경로다. 빈칸을 채우려면 조를 고른다.
    if (!attTeam) return [];

    // 기록이 하나도 없는 사람도 빼지 않는다. 명단에 있으면 결석으로 찍혀야
    // 결석자 명단에 떠서 교역자가 원인을 확인하고 조치할 수 있다.
    // (그때 명단에 없었을 위험은 '지난 회차 확인' 으로 따로 막는다 — attSave)
    const out = [];
    for (const [uuid, status] of attDraft) {
        if (status !== '' || (attBaseline.get(uuid) ?? '') !== '') continue;
        out.push({ uuid, status: 'X' });
    }
    return out;
}

function attReadOnly() {
    return !!attSessionDate && attSessionDate > getToday();
}

function attNamesOf(uuids) {
    const byUuid = new Map(memberData.map(m => [m._uuid, m]));
    const names = uuids.map(u => byUuid.get(u)?.name).filter(Boolean);
    return names.length > 12
        ? names.slice(0, 12).join(', ') + ` 외 ${names.length - 12}명`
        : names.join(', ');
}

function attRoster() {
    const rows = attTeam ? memberData.filter(m => m.team === attTeam) : memberData.slice();
    return rows.filter(m => m._uuid);
}

// 고른 주차·조를 기억한다. 매번 처음부터 고르게 하면 안 된다.
function attSavePrefs() {
    try {
        localStorage.setItem(ATT_PREFS_KEY, JSON.stringify({ session: attSessionDate, team: attTeam }));
    } catch { /* 무시 */ }
}

function attLoadPrefs() {
    try {
        return JSON.parse(localStorage.getItem(ATT_PREFS_KEY) || '{}') || {};
    } catch { return {}; }
}

// 시트 값을 baseline/draft 로 떠 놓는다. 여기서부터는 스냅숏이다.
function attSnapshot() {
    attBaseline = new Map();
    attDraft = new Map();
    attLocked = new Map();
    if (!attSessionDate) return;

    for (const m of attRoster()) {
        const raw = (m.attendanceByDate || {})[attSessionDate] ?? '';
        if (!isEditableStatus(raw)) {
            attLocked.set(m._uuid, String(raw).trim());
            continue;
        }
        const v = String(raw).trim().toUpperCase();
        attBaseline.set(m._uuid, v);
        attDraft.set(m._uuid, v);
    }
    attStale = false;
}

function renderAttSessionPicker() {
    if (!attSessionPicker) return;
    // 관리자는 전 주차를 본다 — 지난 주차 정정이 주 업무다.
    // (조회 화면은 지난 주차만 본다. 미리 찍히면 결석 수가 부풀려진다.)
    const sessions = getSessions({ all: true });
    const today = getToday();
    // 시트에 적힌 차례대로(오름차순) 보여준다. 목록을 훑는 사람이 회차 번호와
    // 같은 순서로 읽게 된다.
    attSessionPicker.innerHTML = sessions.map(s => {
        const future = s.date > today ? ' (예정)' : '';
        const label = `${s.key}${s.name ? ' · ' + s.name : ''}${future}`;
        return `<option value="${attEsc(s.date)}"${s.date === attSessionDate ? ' selected' : ''}>${attEsc(label)}</option>`;
    }).join('');
}

function renderAttTeamPicker() {
    if (!attTeamPicker) return;
    const teams = [...new Set(memberData.map(m => m.team).filter(Boolean))].sort(compareTeamName);
    const opts = [`<option value=""${attTeam === '' ? ' selected' : ''}>전체 (${memberData.length}명)</option>`];
    for (const t of teams) {
        const n = memberData.filter(m => m.team === t).length;
        opts.push(`<option value="${attEsc(t)}"${t === attTeam ? ' selected' : ''}>${attEsc(t)} (${n}명)</option>`);
    }
    attTeamPicker.innerHTML = opts.join('');
}

function updateAttSummary() {
    if (!attSummary) return;

    let present = 0, absent = 0, unmarked = 0;
    for (const v of attDraft.values()) {
        if (v === 'O') present++;
        else if (v === 'X') absent++;
        else unmarked++;
    }

    // 미기록은 결석이 아니다. 수업 전에 열면 결석이 인원수만큼 나온다.
    const parts = [
        `<span class="att-stat present">출석 ${present}</span>`,
        `<span class="att-stat absent">결석 ${absent}</span>`,
        `<span class="att-stat unmarked">미기록 ${unmarked}</span>`,
    ];

    if (attLocked.size) {
        const byMark = new Map();
        for (const v of attLocked.values()) byMark.set(v || '(빈)', (byMark.get(v || '(빈)') || 0) + 1);
        const marks = [...byMark].map(([k, n]) => `${attEsc(k)} ${n}`).join(' · ');
        parts.push(`<span class="att-stat locked" title="시트에서 직접 수정해야 하는 값">🔒 ${marks}</span>`);
    }

    attSummary.innerHTML = parts.join('');
    if (attStaleNotice) attStaleNotice.style.display = attStale ? 'flex' : 'none';
    renderAttLoadedAt();
}

function refreshAttSaveBar() {
    if (!attSaveBtn || !attSaveInfo) return;
    const n = attChanges().length;
    const blanks = attBlanks().length;
    const readOnly = attReadOnly();

    // 빈칸도 함께 나가므로 버튼의 수가 실제로 쓰는 수여야 한다.
    // 버튼에 3 이라 적고 12명을 쓰면, 나중에 왜 결석이 늘었는지 알 수 없다.
    attSaveBtn.disabled = attSaving || n === 0 || readOnly;
    attSaveBtn.textContent = attSaving ? '저장 중...' : n ? `${n + blanks}명 저장` : '저장';
    attSaveInfo.textContent = readOnly
        ? '아직 지나지 않은 회차라 저장할 수 없습니다'
        : !n ? '변경 사항 없음'
        : blanks ? `${n}명 변경 · 빈칸 ${blanks}명은 결석(X)으로 함께 저장`
        : !attTeam ? `${n}명 변경됨 · 전체 보기에서는 빈칸을 건드리지 않습니다 (조를 고르면 함께 저장)`
        : `${n}명 변경됨`;
}

function renderAttList() {
    if (!attList) return;

    if (!attReady) {
        attList.innerHTML = `<div class="att-empty">${attLoading ? '시트에서 출결을 불러오는 중...' : '출결을 불러오지 못했습니다.'}</div>`;
        updateAttSummary();
        refreshAttSaveBar();
        return;
    }

    const roster = attRoster();
    if (!roster.length) {
        attList.innerHTML = '<div class="att-empty">해당하는 조원이 없습니다.</div>';
        updateAttSummary();
        refreshAttSaveBar();
        return;
    }

    const readOnly = attReadOnly();

    // 조를 '전체' 로 두면 조별로 묶는다. 조를 옮겨 다니지 않고 한 번에 찍는 게
    // 이 화면의 존재 이유다.
    const groups = new Map();
    for (const m of roster) {
        const key = m.team || '(조 없음)';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(m);
    }

    const html = [...groups.keys()].sort(compareTeamName).map(team => {
        // 명단 차례는 시트의 출석부 순서와 같게 (compareMemberOrder 주석 참고)
        const rows = groups.get(team).slice().sort(compareMemberOrder)
            .map(m => {
                const locked = attLocked.has(m._uuid);
                const cur = attDraft.get(m._uuid) ?? '';
                const changed = !locked && attBaseline.get(m._uuid) !== cur;
                const cls = ['att-row',
                             locked ? 'locked' : '',
                             !locked && cur === '' ? 'unmarked' : '',
                             changed ? 'changed' : ''].filter(Boolean).join(' ');

                const controls = locked
                    ? `<span class="att-lock" title="앱이 고칠 수 없는 표기입니다. 시트에서 직접 수정하세요.">🔒 ${attEsc(attLocked.get(m._uuid) || '')}</span>`
                    : ATT_STATES.map(s => `
                        <button type="button"
                                class="att-state ${cur === s.value ? 'on' : ''}"
                                data-uuid="${attEsc(m._uuid)}" data-status="${attEsc(s.value)}"
                                title="${attEsc(s.title)}"${readOnly ? ' disabled' : ''}>${attEsc(s.label)}</button>`).join('');

                return `
                    <div class="${cls}">
                        <div class="att-who">
                            <span class="att-name">${attEsc(m.name)}</span>
                            <span class="att-meta">${attEsc(m.phone || '')}${m.role ? ' · ' + attEsc(m.role) : ''}</span>
                        </div>
                        <div class="att-states">${controls}</div>
                    </div>`;
            }).join('');

        return `
            <div class="att-group">
                <div class="att-group-head">${attEsc(team)} <span class="att-group-count">${groups.get(team).length}명</span></div>
                ${rows}
            </div>`;
    }).join('');

    attList.innerHTML = html;
    updateAttSummary();
    refreshAttSaveBar();
}

// 같은 버튼을 다시 누르면 미기록(빈칸)으로 돌아간다. 잘못 찍은 것을 되돌릴
// 방법이 없으면 안 된다.
if (attList) {
    attList.addEventListener('click', (e) => {
        const btn = e.target.closest('.att-state');
        if (!btn || attSaving || attReadOnly()) return;
        const uuid = btn.dataset.uuid;
        if (!attDraft.has(uuid)) return;
        attDraft.set(uuid, attDraft.get(uuid) === btn.dataset.status ? '' : btn.dataset.status);
        renderAttList();
    });
}

// ---- 일괄 버튼 ------------------------------------------------------------
// 무엇이 몇 개 바뀌는지 보여주고 묻는다. 조용히 바꾸면 되돌릴 수 없다.

function attGuard() {
    if (attSaving) return false;
    if (attReadOnly()) { alert('아직 지나지 않은 회차입니다.'); return false; }
    return true;
}

document.getElementById('attAllPresentBtn')?.addEventListener('click', () => {
    if (!attGuard()) return;
    const targets = [...attDraft].filter(([, v]) => v !== 'O').map(([u]) => u);
    if (!targets.length) return alert('이미 전원 출석입니다.');
    if (!confirm(`${targets.length}명을 출석(O)으로 바꿉니다.\n\n${attNamesOf(targets)}`)) return;
    for (const u of targets) attDraft.set(u, 'O');
    renderAttList();
});

document.getElementById('attBlankAbsentBtn')?.addEventListener('click', () => {
    if (!attGuard()) return;
    const blanks = [...attDraft].filter(([, v]) => v === '').map(([u]) => u);
    if (!blanks.length) return alert('미기록인 사람이 없습니다.');
    // '모르는 것' 을 '결석' 으로 바꾸는 동작이다. 안 나와도 되는 사람이 섞인다.
    if (!confirm(
        `미기록 ${blanks.length}명을 결석(X)으로 처리합니다.\n\n${attNamesOf(blanks)}\n\n` +
        `안 나와도 되는 분이 섞여 있으면 취소하고,\n시트에서 ◎ 나 − 로 먼저 표시하세요.`)) return;
    for (const u of blanks) attDraft.set(u, 'X');
    renderAttList();
});

document.getElementById('attClearBtn')?.addEventListener('click', () => {
    if (!attGuard()) return;
    const marked = [...attDraft].filter(([, v]) => v !== '').map(([u]) => u);
    if (!marked.length) return alert('지울 기록이 없습니다.');
    if (!confirm(
        `${marked.length}명의 출결 기록을 지웁니다 (미기록으로).\n\n${attNamesOf(marked)}\n\n` +
        `저장하면 시트의 값도 지워집니다.`)) return;
    for (const u of marked) attDraft.set(u, '');
    renderAttList();
});

// '되돌리기' 가 아니라 '마지막 저장 상태로' 다. 저장한 뒤에는 baseline 이
// 새 값으로 바뀌므로 저장 전으로는 못 돌아간다.
document.getElementById('attRevertBtn')?.addEventListener('click', () => {
    if (attSaving) return;
    if (!attChanges().length) return alert('되돌릴 변경이 없습니다.');
    if (!confirm('저장하지 않은 변경을 버리고 마지막 저장 상태로 되돌립니다.')) return;
    for (const [u, v] of attBaseline) attDraft.set(u, v);
    renderAttList();
});

function attReload() {
    if (attChanges().length &&
        !confirm('저장하지 않은 변경이 있습니다. 버리고 새로 불러올까요?')) return;
    loadSessionAttendance();
}
attReloadBtn?.addEventListener('click', attReload);
document.getElementById('attReloadBtn2')?.addEventListener('click', attReload);

// '몇 분 전 읽음' 이 멈춰 있으면 방금 읽은 값으로 착각한다.
setInterval(() => { if (attReady) renderAttLoadedAt(); }, 30000);

// ---- 저장 ----------------------------------------------------------------

async function saveAttChanges() {
    if (attSaving || attReadOnly()) return;
    const changes = attChanges();
    if (!changes.length) return;

    const byUuid = new Map(memberData.map(m => [m._uuid, m]));

    // ◎ 는 baseline 에 들어오지 않으므로 여기서 나올 수 없지만, 규칙이 바뀌어
    // 들어오게 되면 조용히 지나가지 않도록 남겨 둔다.
    const demoted = changes.filter(c => attBaseline.get(c.uuid) === '◎' && c.status === 'X');
    if (demoted.length && !confirm(
        `지난 기수 이수(◎) ${demoted.length}명을 결석으로 바꿉니다. 계속할까요?`)) return;

    const blanks = attBlanks();

    // **지난 회차**에 빈칸→X 를 쓰려 하면 한 번 묻는다.
    //
    // 명단은 늘 오늘의 것이다. 그것으로 지난 회차를 채우면 그때 명단에 없던
    // 사람에게까지 X 가 나간다 — 이번에 처음 합류한 사람들이 18·19강 결석으로
    // 찍힌 것이 이 경로다. 막지는 않는다. 지난 주차 정정이 이 탭의 주 업무다.
    if (blanks.length && isPastSession(attSessionDate) && !confirm(
        `${attSessionDate} 은 지난 회차입니다.\n\n`
        + `지금 명단을 기준으로 비어 있는 ${blanks.length}명이 결석으로 저장됩니다.\n`
        + `그때 명단에 없던 사람도 함께 저장됩니다.\n\n계속할까요?`)) return;

    // seen = 화면이 읽어 온 값(attBaseline). DB 는 시트보다 최대 10분 뒤처져서 그 사이
    // 시트에 손으로 넣은 O 를 여기서는 빈칸으로 본다. GAS(v32~)가 시트의 지금 칸과
    // 견주어 다르면 쓰지 않고 changed 로 돌려준다 — 빈칸→X 가 시트의 O 를 덮던 구멍.
    const payload = [];
    for (const c of [...changes, ...blanks]) {
        const m = byUuid.get(c.uuid);
        if (!m) continue;
        payload.push({ name: m.name, phone: m.phone, status: c.status,
                       seen: attBaseline.get(c.uuid) ?? '' });
    }
    if (!payload.length) return;

    attSaving = true;
    refreshAttSaveBar();

    try {
        const result = await saveAttendance(attSessionDate, payload);

        // 저장된 것만 반영된다. kept(다른 표기가 있어 두고 온 칸)·missing(시트에
        // 행이 없는 사람)은 실제로 안 바뀌었으므로, 화면을 시트 기준으로 다시 뜬다.
        // changed(시트가 먼저 바뀐 칸)는 saveAttendance 가 시트 값으로 넣어 두었다.
        attSnapshot();
        renderAttList();

        const notes = [];
        if (result.changed?.length) {
            notes.push(`시트에서 먼저 바뀐 ${result.changed.length}명은 그대로 두었습니다: `
                + result.changed.map(c => `${c.name}(${c.current || '빈칸'})`).join(', '));
        }
        if (result.kept?.length) notes.push(`시트에 다른 표기가 있어 두었습니다: ${result.kept.join(', ')}`);
        if (result.missing?.length) notes.push(`시트에서 찾지 못했습니다: ${result.missing.join(', ')}`);
        if (attSaveInfo) attSaveInfo.textContent = `✅ ${result.saved}건 저장 완료`;
        if (notes.length) alert(notes.join('\n'));
    } catch (err) {
        console.log('출결 저장 실패:', err);
        alert('출결 저장에 실패했습니다: ' + err.message);
    } finally {
        attSaving = false;
        refreshAttSaveBar();
    }
}

attSaveBtn?.addEventListener('click', saveAttChanges);

// ---- 주차·조 전환 ---------------------------------------------------------

function attConfirmDiscard() {
    const n = attChanges().length;
    if (!n) return true;
    return confirm(`저장하지 않은 변경이 ${n}명 있습니다. 버리고 이동할까요?`);
}

attSessionPicker?.addEventListener('change', (e) => {
    if (!attConfirmDiscard()) { e.target.value = attSessionDate; return; }
    attSessionDate = e.target.value;
    attSavePrefs();
    renderAttSessionInfo();
    // 회차마다 값이 다르므로 그 회차만 다시 읽는다.
    loadSessionAttendance();
});

attTeamPicker?.addEventListener('change', (e) => {
    if (!attConfirmDiscard()) { e.target.value = attTeam; return; }
    attTeam = e.target.value;
    attSavePrefs();
    attSnapshot();
    renderAttList();
});

function renderAttSessionInfo() {
    if (!attSessionInfo) return;
    const s = getSessions({ all: true }).find(x => x.date === attSessionDate);
    if (!s) { attSessionInfo.textContent = ''; return; }
    const future = s.date > getToday();
    attSessionInfo.innerHTML = `<b>${attEsc(s.key)}</b>${s.name ? ' · ' + attEsc(s.name) : ''}` +
        (future ? ' <span class="att-future">아직 지나지 않은 회차 — 저장할 수 없습니다</span>' : '');
}

// ---- 초기화 ---------------------------------------------------------------

// 고른 회차 하나만 DB 에서 읽는다.
//
// 예전에는 GAS 로 시트 전체를 읽었다. 화면을 열 때도 주차를 바꿀 때도 몇 초씩
// 걸렸는데, 정작 쓰는 건 한 회차뿐이다. 회차 하나면 인원수만큼의 행이라 빠르다.
async function loadSessionAttendance() {
    if (!attSessionDate) return;
    attLoading = true;
    renderAttList();
    try {
        await loadAttendanceForSession(attSessionDate);
        memberData = getMembers();
        attReady = true;
        attLoadedAtMs = Date.now();
        attSnapshot();
    } catch (err) {
        console.log('출결 불러오기 실패:', err);
        attReady = false;
    } finally {
        attLoading = false;
        renderAttList();
    }
}

// 화면이 스스로 다시 읽지 않으므로, 언제 읽은 값인지는 보여 줘야 한다.
// 안 보여주면 몇 시간 전 값을 지금 값으로 알고 저장한다.
function renderAttLoadedAt() {
    const el = document.getElementById('attLoadedAt');
    if (!el) return;
    if (!attLoadedAtMs) { el.textContent = ''; return; }
    const mins = Math.floor((Date.now() - attLoadedAtMs) / 60000);
    const when = mins < 1 ? '방금' : `${mins}분 전`;
    el.textContent = `${when} 읽음`;
    el.classList.toggle('stale', mins >= 10);
}

async function loadAttendance({ force = false } = {}) {
    if (attLoading) return;
    if (attReady && !force) return;
    initAttendanceTab();
    await loadSessionAttendance();
}

// 회차 목록·조 목록은 이미 받아 둔 DB 데이터로 만든다. 통신이 없다.
function initAttendanceTab() {
    const sessions = getSessions({ all: true });
    if (!sessions.length) { renderAttList(); return; }

    const known = new Set(sessions.map(s => s.date));
    const teams = new Set(memberData.map(m => m.team).filter(Boolean));
    const prefs = attLoadPrefs();

    // 기본값은 오늘과 가장 가까운 회차. 방금 끝난 수업을 바로 찍는 게 주 용도다.
    const today = getToday();
    attSessionDate = (prefs.session && known.has(prefs.session))
        ? prefs.session
        : (nearestSessionDate(sessions, today) || sessions[sessions.length - 1].date);
    attTeam = (prefs.team && teams.has(prefs.team)) ? prefs.team : '';

    renderAttSessionPicker();
    renderAttTeamPicker();
    renderAttSessionInfo();
}

// 저장하지 않고 창을 닫는 것을 막는다.
window.addEventListener('beforeunload', (e) => {
    if (attChanges().length > 0) { e.preventDefault(); e.returnValue = ''; }
});

// ==================== 결석 현황 ====================
//
// 두 가지를 본다.
//   이 주차 결석자   — 방금 끝난 수업에서 빠진 사람. 연락할 명단이다.
//   2회 이상 결석자  — 누적. 하차·상담 판단에 쓴다.
//
// 세는 규칙을 좁게 잡는다. 넓게 잡으면 엉뚱한 사람이 명단에 올라오고, 한 번
// 그런 일이 있으면 이 화면을 아무도 믿지 않는다.
//
//   결석 = X 만.  빈칸은 '아직 안 찍음' 이지 결석이 아니다.
//                 ◎(지난 기수 이수) · −(수업 없음) · 돌봄 도 아니다.
//   회차 = 지나간 강의 회차만. '자유교제' 처럼 수료에 안 들어가는 주는 뺀다
//          (전체 출석표에서 흐리게 칠하는 그 회차들이다).

const abSessionPicker = document.getElementById('abSessionPicker');
const abThresholds = document.getElementById('abThresholds');

let abSessionDate = null;
let abHistory = null;          // Map(uuid → Map(date → status))
let abMin = 2;                 // 몇 회 이상을 보여줄까
let abSort = 'team';           // 'team' | 'pastor'
let abMonth = null;            // 하차 검토가 보는 달 ('YYYY-MM')
let abHw = null;               // 과제 조회 결과 { loaded, has(uuid, 강의명) }
let abLoading = false;
let abLoadedAtMs = 0;

/** 결석을 세는 회차 — 지나간 강의 회차만 */
function abClassSessions() {
    const today = getToday();
    return getSessions({ all: true }).filter(s => s.date <= today && isClassSession(s.name));
}

async function openAbsenceTab() {
    if (abLoading) return;
    const sessions = abClassSessions();
    if (!abSessionDate || !sessions.some(s => s.date === abSessionDate)) {
        abSessionDate = sessions.length
            ? (nearestSessionDate(sessions, getToday()) || sessions[sessions.length - 1].date)
            : null;
    }
    const months = abMonths();
    if (!abMonth || !months.includes(abMonth)) abMonth = months[months.length - 1] || null;
    renderAbSessionPicker();
    renderAbMonthPicker();
    if (!abHistory) await loadAbsence();
    else renderAbsence();
}

/** 강의 회차가 있는 달 목록 ('YYYY-MM', 이른 순) */
function abMonths() {
    return [...new Set(abClassSessions().map(s => s.date.slice(0, 7)))];
}

function renderAbMonthPicker() {
    const el = document.getElementById('abMonthPicker');
    if (!el) return;
    el.innerHTML = abMonths().map(mo =>
        `<option value="${attEsc(mo)}"${mo === abMonth ? ' selected' : ''}>` +
        `${attEsc(mo.slice(0, 4))}년 ${Number(mo.slice(5))}월</option>`).join('');
}

function renderAbSessionPicker() {
    if (!abSessionPicker) return;
    const sessions = abClassSessions();
    abSessionPicker.innerHTML = sessions.map(s =>
        `<option value="${attEsc(s.date)}"${s.date === abSessionDate ? ' selected' : ''}>` +
        `${attEsc(s.key)}${s.name ? ' · ' + attEsc(s.name) : ''}</option>`).join('');
}

async function loadAbsence() {
    abLoading = true;
    renderAbsence();
    try {
        // 과제는 하차 검토가 쓴다 — 과제를 낸 결석은 한 달에 한 번까지
        // 출석으로 인정되므로, 결석만 세면 없는 하차 대상을 만든다.
        const [hist, hw] = await Promise.all([
            getAttendanceHistory(),
            getHomeworkChecker().catch(() => null),
        ]);
        abHistory = hist;
        abHw = hw;
        abLoadedAtMs = Date.now();
    } catch (err) {
        console.log('결석 현황 조회 실패:', err);
        abHistory = null;
    } finally {
        abLoading = false;
        renderAbsence();
    }
}

/**
 * 고른 주차까지 몇 주 연속으로 빠졌는가.
 *
 * 연락할 때 이게 첫마디가 된다 — '지난주도 안 오셨죠' 와 '오랜만이에요' 는
 * 다른 말이다. 화면에도 붙이고 복사 명단에도 붙인다.
 */
function abStreak(m) {
    const byDate = abHistory?.get(m._uuid);
    if (!byDate) return 0;
    const upto = abClassSessions().filter(s => s.date <= abSessionDate);
    let n = 0;
    for (let i = upto.length - 1; i >= 0; i--) {
        if (!isAbsent(byDate.get(upto[i].date))) break;
        n++;
    }
    return n;
}

/**
 * 명단 차례.
 *
 * 기본은 조 순서다. '담당교역자' 를 고르면 교역자로 먼저 묶는다 — 하차·상담은
 * 교역자가 나눠 맡는데, 조 순서로만 나오면 자기 몫을 매번 눈으로 골라내야 한다.
 * 교역자가 비어 있는 사람은 맨 뒤로 보낸다 (중간에 끼면 묶음이 끊어져 보인다).
 */
function abCompare(a, b) {
    if (abSort === 'pastor') {
        const pa = (a.pastor || '').trim();
        const pb = (b.pastor || '').trim();
        if (pa !== pb) {
            if (!pa) return 1;
            if (!pb) return -1;
            return pa.localeCompare(pb, 'ko');
        }
    }
    return compareTeamName(a.team, b.team) || compareMemberOrder(a, b);
}

/** 사람별 결석 회차 목록 (강의 회차만, 결석 많은 순) */
function abCounts() {
    const sessions = abClassSessions();
    const out = [];
    for (const m of memberData) {
        if (!m._uuid) continue;
        const byDate = abHistory?.get(m._uuid);
        if (!byDate) continue;
        const hit = sessions.filter(s => isAbsent(byDate.get(s.date)));
        // 과제로 인정된 회차는 결석에 안 든다. 그래도 몇 번 있었는지는 보여준다 —
        // 결석 3회인 사람이 과제를 네 번 낸 사람과 한 번도 안 낸 사람은 다르다.
        const makeup = sessions.filter(s => isMakeup(byDate.get(s.date))).length;
        // 회차 객체도 함께 넘긴다 — 표시를 붙이려면 날짜·강의명이 필요하다.
        if (hit.length) out.push({ m, dates: hit.map(s => s.key), sessions: hit, makeup });
    }
    // 교역자별로 볼 때는 교역자가 먼저다. 그 안에서 결석 많은 순.
    return out.sort((a, b) => (abSort === 'pastor'
        ? (abCompare(a.m, b.m) || b.dates.length - a.dates.length)
        : (b.dates.length - a.dates.length || abCompare(a.m, b.m))));
}

/**
 * 하차 검토 대상 — 공지 규칙 6번.
 *
 *   "특별한 이유없이 월 2회 이상 결석시 하차하게 되며 …"
 *
 * 세는 차례.
 *   1. 그 달의 **지나간 강의 회차** 중 X 인 것을 모은다
 *      (빈칸 · ◎ · − · 돌봄 · 과제 는 아니다)
 *   2. 2회 이상이면 검토 대상
 *
 * ⚠️ **'과제' 는 여기서 아예 안 들어온다.** 시트에 붙은 GAS(`과제소감문출석.gs`)가
 * 과제+소감문을 낸 사람의 결석 칸을 '과제' 로 바꿔 두므로, isAbsent 가 그
 * 칸을 결석으로 세지 않는다. 앱이 X + 과제제출 기록을 보고 스스로 '월 1회
 * 대체' 를 계산하던 것은 없앴다 — 시트가 단일 출처다. 자세히는 docs/RULES.md.
 *
 * ⚠️ '특별한 이유' 는 이 화면이 알 수 없다. 격주 근무·출장·온라인 참여는
 * 오직교적과 행정방에 적히지 시트에는 없다. 그래서 이 목록은 하차 확정이
 * 아니라 **검토할 사람**이고, 화면에도 그렇게 적어 둔다.
 */
const AB_DROP_MIN = 2;          // 월 2회 이상

/**
 * 교역자 출석관리 원칙 5번 — 완화 대상.
 *
 *   "60대 이상 어르신들(남4조 이상, 여10조 이상)과 어린 아동의 부모(C1~C3)인
 *    경우 위 규칙들을 엄격하게 적용하진 말고 … 시니어교구의 경우 장기결석자들을
 *    출석부에 남겨두어 서로 돌볼수 있도록 합니다."
 *
 * 목록에서 **지우지 않는다.** 지우면 교역자가 그 조의 장기결석을 볼 길이
 * 없어진다. 대신 따로 묶어 '검토 대상 아님' 을 줄에서 분명히 한다.
 *
 * ⚠️ 조 번호는 기수마다 바뀐다. 숫자의 단일 출처는 docs/RULES.md 다 —
 * 거기를 먼저 고치고 여기를 고친다.
 */
const AB_LENIENT_TEAMS = [
    { prefix: '남', from: 4 },
    { prefix: '여', from: 10 },
    { prefix: 'C', from: 1, to: 3 },
];

function abIsLenient(team) {
    // 접두어·번호 가르기는 compareTeamName 이 쓰는 규칙과 같아야 한다.
    const name = String(team || '').trim();
    const prefix = name.match(/^[가-힣A-Za-z]+/)?.[0] || '';
    const num = Number(name.match(/\d+/)?.[0] ?? NaN);
    return AB_LENIENT_TEAMS.some(r => r.prefix === prefix
        && Number.isFinite(num) && num >= r.from && (r.to === undefined || num <= r.to));
}

/**
 * 그 회차가 이 사람에게 어떤 상태인가.
 *
 *   makeup    시트가 '과제' 로 바꿔 둔 칸 — 출석으로 인정된다
 *   submitted X 인데 **인정 기준을 채운** 과제 기록이 있다 — 시트에 아직 안 붙었다
 *   partial   X 인데 **종류가 모자란** 제출만 있다 (과제만 냈다든지)
 *   ''        해당 없음
 *
 * 'submitted' 는 인정이 아니라 **경고**다. 아이디가 안 맞아 시트가 못 잡았거나,
 * 시트 메뉴의 '전체 결석 일괄 동기화' 를 아직 안 돌린 것이다.
 * (시트 메뉴 → DGfinder → 과제 아이디 점검 으로 어긋난 아이디를 찾는다.)
 *
 * 'partial' 은 **낸 것은 맞지만 인정 기준에 못 미치는** 것이다. 둘을 섞으면
 * 심방 때 물을 말이 달라진다 — 하나는 '시트에 반영해 달라', 하나는
 * '소감문을 마저 내 달라' 다.
 */
function abHwMark(uuid, session) {
    if (!session) return '';
    const status = abHistory?.get(uuid)?.get(session.date);
    if (isMakeup(status)) return 'makeup';
    if (!abHw?.loaded || !isAbsent(status)) return '';
    if (abHw.has(uuid, session.name)) return 'submitted';
    return abHw.kinds(uuid, session.name).length ? 'partial' : '';
}

/** 그 회차에 실제로 낸 종류. 화면은 이것을 그대로 찍는다. */
function abHwKinds(uuid, session) {
    return session && abHw?.loaded ? abHw.kinds(uuid, session.name) : [];
}

const AB_HW_LABEL = {
    makeup: '과제+소감문 대체',
    submitted: '과제+소감문 제출',
    partial: '인정 기준 미달',
};
const AB_HW_TIP = {
    makeup: '결석했지만 과제+소감문을 내서 출석으로 인정된 회차입니다 (시트 표기 \'과제\').',
    submitted: '과제+소감문 기록은 있는데 시트에는 아직 안 붙었습니다 — 아이디가 어긋났거나 '
             + '시트에서 \'전체 결석 일괄 동기화\' 를 아직 안 돌린 것입니다.',
    partial: '제출은 있지만 종류가 \'과제+소감문\' 이 아니라 출석으로 인정되지 않습니다. '
           + '무엇을 냈는지는 줄에 적혀 있습니다.',
};

function abDropoutRows(month) {
    if (!month) return [];
    const inMonth = abClassSessions().filter(s => s.date.slice(0, 7) === month);
    const out = [];

    for (const m of memberData) {
        if (!m._uuid) continue;
        const byDate = abHistory?.get(m._uuid);
        if (!byDate) continue;

        // '과제' 는 여기 안 들어온다 — isAbsent 는 X 만 결석으로 본다.
        const absent = inMonth.filter(s => isAbsent(byDate.get(s.date)));
        if (absent.length < AB_DROP_MIN) continue;

        // 같은 달에 과제로 인정받은 회차. 검토 대상에서 빼지는 않지만,
        // '아무것도 안 하고 두 번 빠진 사람' 과 구별해야 연락할 말이 달라진다.
        const makeup = inMonth.filter(s => isMakeup(byDate.get(s.date)));
        // 결석인데 과제 기록만 있는 회차 — 시트에 아직 안 붙은 것이다.
        const withHw = abHw?.loaded ? absent.filter(s => abHw.has(m._uuid, s.name)) : [];

        out.push({
            m,
            counted: absent.length,
            // 교역자 원칙 5 완화 대상. 목록에서 지우지 않고 따로 묶는다.
            lenient: abIsLenient(m.team),
            dates: absent.map(s => s.key),
            absent,
            makeupDates: new Set(makeup.map(s => s.date)),
            hwDates: new Set(withHw.map(s => s.date)),
            hw: abHw?.loaded ? abHw.stats(m._uuid) : null,
        });
    }

    // 검토 대상이 먼저. 완화 대상은 참고용이라 뒤로 보낸다.
    return out.sort((a, b) => (Number(a.lenient) - Number(b.lenient))
        || (abSort === 'pastor'
            ? (abCompare(a.m, b.m) || b.counted - a.counted)
            : (b.counted - a.counted || abCompare(a.m, b.m))));
}

/** 결석 회차 칩. 대체된 회차인지 아닌지를 세 목록이 같은 모양으로 말한다. */
function abChip(label, mark) {
    const cls = mark === 'makeup' ? ' credited'
              : mark === 'submitted' ? ' hw'
              : mark === 'partial' ? ' partial' : '';
    const tip = AB_HW_TIP[mark] || '';
    return `<span class="ab-chip${cls}"${tip ? ` title="${attEsc(tip)}"` : ''}>` +
           `${attEsc(label)}${mark ? ' 📝' : ''}</span>`;
}

function abRow(m, extra = '', cls = '') {
    // 교역자는 있을 때만 적는다. 빈 칸을 자리만 잡아 두면 줄이 성글어 보인다.
    const pastor = (m.pastor || '').trim();
    return `<div class="ab-row${cls ? ' ' + cls : ''}">
                <span class="ab-team">${attEsc(m.team || '-')}</span>
                <span class="ab-name">${attEsc(m.name)}<span class="ab-phone">${attEsc(m.phone || '')}</span>
                    ${pastor ? `<span class="ab-pastor">${attEsc(pastor)}</span>` : ''}</span>
                <span class="ab-extra">${extra}</span>
            </div>`;
}

function renderAbsence() {
    const weekList = document.getElementById('abWeekList');
    const weekCount = document.getElementById('abWeekCount');
    const weekNote = document.getElementById('abWeekNote');
    const totalList = document.getElementById('abTotalList');
    const totalCount = document.getElementById('abTotalCount');
    const totalNote = document.getElementById('abTotalNote');
    if (!weekList || !totalList) return;

    const loadedAt = document.getElementById('abLoadedAt');
    if (loadedAt) {
        loadedAt.textContent = abLoadedAtMs
            ? `${Math.max(0, Math.round((Date.now() - abLoadedAtMs) / 60000))}분 전 읽음`.replace('0분 전', '방금')
            : '';
    }

    if (abLoading || !abHistory) {
        const msg = abLoading ? '불러오는 중...' : '불러오지 못했습니다.';
        weekList.innerHTML = `<div class="att-empty">${msg}</div>`;
        totalList.innerHTML = '';
        const dl = document.getElementById('abDropList');
        if (dl) dl.innerHTML = '';
        const dc = document.getElementById('abDropCount');
        if (dc) dc.textContent = '';
        if (weekCount) weekCount.textContent = '';
        if (totalCount) totalCount.textContent = '';
        if (weekNote) weekNote.textContent = '';
        if (totalNote) totalNote.textContent = '';
        return;
    }

    const sessions = abClassSessions();
    const cur = sessions.find(s => s.date === abSessionDate);

    // ---- 이 주차 ----
    const roster = memberData.filter(m => m._uuid);
    const marked = roster.filter(m => String(abHistory.get(m._uuid)?.get(abSessionDate) ?? '').trim() !== '');
    // 과제로 인정된 사람도 **명단에 남긴다** — 교역자 원칙 1·3.
    // 결석자 심방 때 과제·소감문 제출을 확인해야 하므로, 인정됐다고 빠지면
    // 확인할 대상 자체가 사라진다. 대신 줄에서 갈래를 분명히 한다.
    const absentees = roster
        .filter(m => isMissing(abHistory.get(m._uuid)?.get(abSessionDate)))
        .sort(abCompare);

    if (weekCount) weekCount.textContent = cur ? `${cur.key} · ${absentees.length}명` : '';

    // '전원 출석' 과 '아직 안 찍음' 은 다른 이야기다. 안 찍은 회차를 '결석 0명' 으로
    // 보여주면 없는 사실을 만들어 내는 것이다.
    const unmarked = roster.length - marked.length;
    if (weekNote) {
        weekNote.textContent = !marked.length
            ? '⚠️ 이 주차는 아직 출석을 찍지 않았습니다 (기록 0건).'
            : unmarked ? `※ ${unmarked}명은 아직 기록이 없습니다 — 결석으로 세지 않았습니다.`
            : '';
        weekNote.classList.toggle('warn', !marked.length);
    }

    weekList.innerHTML = absentees.length
        ? absentees.map(m => {
            const st = abStreak(m);
            // 과제+소감문으로 대체된 결석을 그냥 결석으로 보여주면, 연락할 때
            // 이미 낸 사람에게 '왜 안 내셨냐' 고 묻게 된다.
            const mark = abHwMark(m._uuid, cur);
            return abRow(m,
                (mark ? `<b class="ab-${mark === 'makeup' ? 'replaced' : 'submitted'}"` +
                        ` title="${attEsc(AB_HW_TIP[mark])}">📝 ` +
                        // 기준 미달일 때는 무엇을 냈는지가 핵심이다 — 그걸 적는다.
                        (mark === 'partial'
                            ? `${attEsc(homeworkKindLabel(abHwKinds(m._uuid, cur)))} 제출 · ${AB_HW_LABEL[mark]}`
                            : AB_HW_LABEL[mark]) + `</b>` : '')
                + (st > 1 ? `<b class="ab-streak">${st}주 연속</b>` : ''),
                mark === 'makeup' ? 'ab-row-quiet' : '');
        }).join('')
        : `<div class="att-empty">${marked.length ? '이 주차 결석자가 없습니다.' : ''}</div>`;

    // ---- 누적 ----
    const all = abCounts();
    const hit = all.filter(r => r.dates.length >= abMin);
    if (totalCount) totalCount.textContent = `${hit.length}명`;
    if (totalNote) {
        totalNote.textContent = `강의 ${sessions.length}회차 기준 · 결석(X)만 셉니다`
            + ` (빈칸 · ◎ · − · 돌봄 · 과제 는 제외)`;
    }

    totalList.innerHTML = hit.length
        ? hit.map(r => {
            // 연속 태그는 두 목록에 다 붙인다. 같은 3회라도 띄엄띄엄 빠진 사람과
            // 내리 세 주 안 나온 사람은 다른 이야기다.
            const st = abStreak(r.m);
            // 칩에는 '과제 기록은 있는데 시트에 아직 안 붙은' 회차를 표시한다.
            // 그것이 진짜 결석인지 반영이 안 된 것인지 여기서 갈린다.
            return abRow(r.m,
                `<b class="ab-n">${r.dates.length}회</b>`
                + (r.makeup ? `<span class="ab-credit">과제+소감문 대체 ${r.makeup}회</span>` : '')
                + (st > 1 ? `<b class="ab-streak">${st}주 연속</b>` : '')
                + `<span class="ab-dates">${r.sessions
                      .map(sn => abChip(sn.key, abHwMark(r.m._uuid, sn))).join('')}</span>`);
          }).join('')
        : `<div class="att-empty">${abMin}회 이상 결석한 사람이 없습니다.</div>`;

    renderAbDropouts();
}

/**
 * 과제 제출 현황 배지.
 *
 * 규칙 1번 — "결석자 심방시 … 반드시 과제 제출 확인할 것". 결석해도 과제로
 * 공부가 이어지면 다음 주에 흐름을 안 깨고 참여할 수 있다는 이유에서다.
 * 그 확인을 하려고 이름을 눌러 개인별 상세로 넘어가면, 명단을 훑다가 자리를
 * 잃는다. 연락하기 전에 봐야 하는 값이므로 그 줄에 붙인다.
 *
 * 못 받아 왔으면 아무 말도 하지 않는다 — '제출 없음' 은 **안 냈다는 뜻**이라
 * 모르는 것을 그렇게 적으면 없는 사실을 만든다.
 */
function abHwBadge(hw) {
    if (!hw) return '';
    if (!hw.total) return `<span class="ab-hw none">📝 제출 없음</span>`;
    const tail = hw.latest ? ` · 최근 ${attEsc(hw.latest)}` : '';
    return `<span class="ab-hw">📝 ${hw.total}건${tail}</span>`;
}

/**
 * 하차 검토 목록.
 *
 * 두 묶음으로 나눠 그린다.
 *   검토 대상        월 2회 이상 결석 (공지 규칙 6번)
 *   완화 대상        같은 조건이지만 교역자 원칙 5번이 엄격 적용을 말린 조
 *
 * 완화 대상을 **지우지 않는 이유**: 지우면 그 조의 장기결석을 교역자가 볼 길이
 * 없어진다. 원칙 5번도 '보지 말라' 가 아니라 '엄격하게 적용하지 말고 목양하라' 다.
 */
function renderAbDropouts() {
    const list = document.getElementById('abDropList');
    const count = document.getElementById('abDropCount');
    const note = document.getElementById('abDropNote');
    if (!list) return;

    const rows = abDropoutRows(abMonth);
    const inMonth = abClassSessions().filter(s => s.date.slice(0, 7) === abMonth);
    const strict = rows.filter(r => !r.lenient);
    const lenient = rows.filter(r => r.lenient);

    // 머리말 수는 **검토 대상**만 센다. 완화 대상까지 세면 '이 달에 8명 하차'
    // 로 읽히는데, 그건 사실이 아니다.
    if (count) count.textContent = strict.length ? `${strict.length}명` : '';

    if (note) {
        const parts = [`${Number((abMonth || '').slice(5))}월 강의 ${inMonth.length}회차 기준`];
        parts.push("'과제'(과제+소감문 인정)는 결석으로 세지 않습니다");
        if (lenient.length) {
            parts.push(`아래 ${lenient.length}명은 완화 대상(원칙 5) — 검토 대상이 아닙니다`);
        }
        note.textContent = parts.join(' · ');
        note.classList.remove('warn');
    }

    const rowHtml = (r) => {
        // 하차 검토 칩은 '시트에 아직 안 붙은 인정 제출' 만 표시한다.
        // 종류 미달까지 여기 섞으면 📝 가 두 뜻을 갖게 되고, 이 목록에서 📝 는
        // '반영만 하면 결석이 아니게 된다' 는 뜻이라야 쓸모가 있다.
        const chips = r.absent.map(sn =>
            abChip(sn.key, r.hwDates.has(sn.date) ? 'submitted' : '')).join('');
        return abRow(r.m,
            (r.lenient
                ? `<b class="ab-replaced" title="교역자 출석관리 원칙 5번 — 이 조는 규칙을 엄격하게 적용하지 않습니다.">완화 대상</b>`
                  + `<span class="ab-credit">결석 ${r.counted}회</span>`
                : `<b class="ab-n">결석 ${r.counted}회</b>`)
            + (r.makeupDates.size
                ? `<span class="ab-credit">과제+소감문 대체 ${r.makeupDates.size}회</span>` : '')
            + abHwBadge(r.hw)
            + `<span class="ab-dates">${chips}</span>`,
            r.lenient ? 'ab-row-quiet' : '');
    };

    if (!rows.length) {
        list.innerHTML = `<div class="att-empty">${inMonth.length
              ? '이 달에 하차 검토 대상이 없습니다.'
              : '이 달에는 강의 회차가 없습니다.'}</div>`;
        return;
    }

    let html = strict.length
        ? strict.map(rowHtml).join('')
        : `<div class="att-empty">이 달에 하차 검토 대상이 없습니다.</div>`;

    // 완화 대상은 접어 둔다. 펴 두면 검토 대상이 그 안에 묻힌다.
    if (lenient.length) {
        html += `<details class="ab-lenient">
            <summary>완화 대상 (원칙 5) ${lenient.length}명 — 60대 이상 · 어린 아동의 부모</summary>
            ${lenient.map(rowHtml).join('')}
        </details>`;
    }
    list.innerHTML = html;
}

/**
 * 버튼에 잠깐 결과를 적었다가 되돌린다.
 *
 * 알림창으로 알리면 확인을 한 번 더 눌러야 한다 — 복사는 눌렀다는 사실 자체가
 * 이미 확인이라 물어볼 것이 없다. 누른 자리에서 바로 답한다.
 */
const abFlashTimers = new WeakMap();
function abFlash(btn, message) {
    if (!btn) return;
    clearTimeout(abFlashTimers.get(btn));
    // 처음 눌렀을 때의 글자를 기억해 둔다. 연달아 누르면 '✅ 3명 복사됨' 이
    // 원래 글자로 굳어 버린다.
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = message;
    btn.classList.add('done');
    abFlashTimers.set(btn, setTimeout(() => {
        btn.textContent = btn.dataset.label;
        btn.classList.remove('done');
    }, 2000));
}

/** 카톡에 붙일 명단. 화면에서 눈으로 옮겨 적게 하지 않는다. */
async function abCopy(btn, rows, title) {
    if (!rows.length) return abFlash(btn, '복사할 명단이 없습니다');
    const text = `${title}\n` + rows.map(r => {
        const m = r.m || r;
        // 화면에 보이는 것이 복사본에 없으면 옮겨 적을 때 빠진다.
        // 연속 태그는 두 목록에 다 붙는다 — 연락할 때 첫마디가 되는 값이다.
        const streak = abStreak(m);
        const parts = [];
        if (r.weekMark) parts.push(AB_HW_LABEL[r.weekMark]);
        // 하차 검토 줄은 '몇 회 결석' 과 완화 여부까지 담는다. 화면과 다른 수를
        // 복사해 보내면 그 자리에서 말이 어긋난다.
        if (r.note) parts.push(r.note);
        else if (r.sessions) {
            // 과제 기록은 있는데 시트에 아직 안 붙은 회차에 📝 를 붙인다 —
            // 이미 낸 사람에게 '왜 안 내셨냐' 고 묻게 되는 것이 이 명단으로
            // 벌어지는 가장 잦은 사고다.
            parts.push(`${r.dates.length}회: ` + r.sessions
                .map(sn => sn.key + (abHwMark(m._uuid, sn) === 'submitted' ? '📝' : '')).join(' '));
            if (r.makeup) parts.push(`과제+소감문 대체 ${r.makeup}회`);
        } else if (r.dates) parts.push(`${r.dates.length}회: ${r.dates.join(' ')}`);
        if (streak > 1) parts.push(`${streak}주 연속`);
        const tail = parts.length ? ` (${parts.join(' · ')})` : '';
        // 교역자는 정렬과 상관없이 늘 붙인다. 그대로 나눠 보내는 명단이라,
        // 조 순서로 보고 복사했다고 해서 누가 맡은 사람인지 빠지면 안 된다.
        const head = (m.pastor || '').trim() ? `[${m.pastor.trim()}] ` : '';
        return `${head}${m.team} ${m.name}${tail}`;
    }).join('\n');
    try {
        await navigator.clipboard.writeText(text);
        abFlash(btn, `✅ ${rows.length}명 복사됨`);
    } catch {
        // 클립보드가 막힌 브라우저에서는 손으로 가져갈 자리를 준다.
        // 이때만 창이 뜬다 — 다른 방법이 없다.
        abFlash(btn, '복사 실패');
        prompt('복사해서 쓰세요 (Ctrl+C)', text.replace(/\n/g, ' / '));
    }
}

document.getElementById('abMonthPicker')?.addEventListener('change', (e) => {
    abMonth = e.target.value;
    renderAbsence();
});

abSessionPicker?.addEventListener('change', (e) => {
    abSessionDate = e.target.value;
    renderAbsence();
});

document.getElementById('abSortPicker')?.addEventListener('change', (e) => {
    abSort = e.target.value === 'pastor' ? 'pastor' : 'team';
    renderAbsence();
});

document.getElementById('abReloadBtn')?.addEventListener('click', () => {
    abHistory = null;
    loadAbsence();
});

abThresholds?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-min]');
    if (!btn) return;
    abMin = Number(btn.dataset.min) || 2;
    abThresholds.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
    renderAbsence();
});

document.getElementById('abWeekCopyBtn')?.addEventListener('click', (e) => {
    const roster = memberData.filter(m => m._uuid);
    const cur = abClassSessions().find(s => s.date === abSessionDate);
    const rows = roster
        .filter(m => isMissing(abHistory?.get(m._uuid)?.get(abSessionDate)))
        .sort(abCompare)
        .map(m => ({ m, weekMark: abHwMark(m._uuid, cur) }));
    abCopy(e.currentTarget, rows, `${cur ? cur.key + ' ' : ''}결석자 ${rows.length}명`);
});

document.getElementById('abTotalCopyBtn')?.addEventListener('click', (e) => {
    const hit = abHistory ? abCounts().filter(r => r.dates.length >= abMin) : [];
    abCopy(e.currentTarget, hit, `${abMin}회 이상 결석 ${hit.length}명`);
});

document.getElementById('abDropCopyBtn')?.addEventListener('click', (e) => {
    const rows = abHistory ? abDropoutRows(abMonth) : [];
    // 📝 는 '과제 기록은 있는데 시트에 아직 안 붙은 회차' 다. 명단을 받은
    // 교역자가 그 회차를 진짜 결석으로 읽지 않도록 표시해 보낸다.
    const withNote = rows.map(r => ({
        ...r,
        note: (r.lenient ? '완화 대상(원칙 5) · ' : '')
            + `결석 ${r.counted}회: ` + r.absent
            .map(sn => sn.key + (r.hwDates.has(sn.date) ? '📝' : '')).join(' ')
            + (r.makeupDates.size ? ` · 과제+소감문 대체 ${r.makeupDates.size}회` : '')
            // 심방 전에 확인할 값이라 명단에도 같이 보낸다 (원칙 1번)
            + (r.hw ? ` · 과제 ${r.hw.total}건${r.hw.latest ? ` 최근 ${r.hw.latest}` : ''}` : ''),
    }));
    const mo = Number((abMonth || '').slice(5));
    const drop = rows.filter(r => !r.lenient).length;
    const len = rows.length - drop;
    abCopy(e.currentTarget, withNote,
        `${mo}월 하차 검토 ${drop}명` + (len ? ` · 완화 대상 ${len}명` : '')
        + ` (📝 = 과제 기록은 있으나 시트 미반영)`);
});

// ==================== 출석부 출력 ====================
//
// 지금까지 스프레드시트로 만들어 인쇄하던 조별 출석부를 앱에서 낸다.
// 현장에서 손으로 체크하는 종이 양식이므로 **아는 값은 미리 찍고 받을 값은 비운다.**
//
//   번호·이름·김밥·과제 = 데이터        출석·김밥신청·메모 = 빈칸

const prSessionPicker = document.getElementById('prSessionPicker');
const prScopePicker = document.getElementById('prScopePicker');
const prPreview = document.getElementById('prPreview');
const prPickList = document.getElementById('prPickList');
const prPickToggle = document.getElementById('prPickToggleBtn');
const prCount = document.getElementById('prCount');

let prSessionDate = null;
let prSessionTouched = false;     // 사람이 주차를 직접 골랐는가
let prScope = 'all';              // 'all' | 'loc:웨슬리홀' | 'team:Y1'
let prSkip = new Set();           // 출력에서 뺀 조
let prLunchSet = new Set();
let prOnsite = null;              // 현장참석 기록 (getOnsiteAdmin). 못 읽었으면 null
// 인정 대상('과제+소감문')만 든 Set.
let prHwSet = new Set();
// 실제로 낸 종류 그대로 (uuid → [kind…]). 예습과제만 낸 사람이 여기에만 있다 —
// 종이에는 둘을 안 가리고 ✓ 로 찍으므로(prHwAny) 이것까지 봐야 한다.
let prHwKinds = new Map();
// 과제가 왜 안 붙었는지 — 화면이 이유를 말하는 데 쓴다
let prExtras = { hwLoaded: false, hwTotal: 0, hwNear: [] };
let prReady = false;
let prLoading = false;
// 사람이 '김밥신청' 을 직접 토글하면 그 뜻을 존중한다. 주차를 바꿔도 되돌리지
// 않는다. 자동 판단이 사람 판단을 덮으면 신뢰를 잃는다.
//
// 이 값은 화면을 새로 열면 초기화된다 — 아래 prSaveCols 참고.
let prLunchReqTouched = false;

/**
 * 표시할 칸을 기억한다. 매번 다시 체크하게 하면 안 된다.
 *
 * '김밥신청' 만 뺀다. 그 칸은 '이 주차가 그 달의 마지막 수업인가' 로 자동으로
 * 정해지는데, 한 번 손댄 것을 영구히 기억해 버리면 그 판단이 영영 죽는다.
 * 다음 달 마지막 주에 칸이 안 나오고, 왜 안 나오는지도 알 수 없다.
 *
 * 그래서 김밥신청은 화면을 열 때마다 자동 판단으로 시작하고, 그 화면을 보는
 * 동안 직접 토글한 것만 지킨다.
 */
const PR_COLS_KEY = 'dg_admin_print_cols_v1';
const PR_SAVED_COLS = [
    ['prColLunch', 'lunch'],
    ['prColHw', 'hw'],
    ['prColMemo', 'memo'],
    ['prColSummary', 'summary'],
];

function prSaveCols() {
    try {
        const out = {};
        for (const [id, key] of PR_SAVED_COLS) {
            const el = document.getElementById(id);
            if (el) out[key] = el.checked;
        }
        localStorage.setItem(PR_COLS_KEY, JSON.stringify(out));
    } catch { /* 무시 */ }
}

/**
 * 출력에서 뺀 조를 기억한다. 매번 다시 고르게 하면 안 된다.
 *
 * 조 이름으로 기억하므로 주차나 범위를 바꿔도 뜻이 살아 있다 — 범위 밖으로
 * 나간 조는 그냥 안 그려질 뿐이고, 다시 범위에 들어오면 뺀 채로 나온다.
 */
const PR_SKIP_KEY = 'dg_admin_print_skip_v1';

function prSaveSkip() {
    try {
        localStorage.setItem(PR_SKIP_KEY, JSON.stringify([...prSkip]));
    } catch { /* 무시 */ }
}

function prLoadSkip() {
    try {
        const arr = JSON.parse(localStorage.getItem(PR_SKIP_KEY) || '[]');
        if (Array.isArray(arr)) prSkip = new Set(arr.filter(v => typeof v === 'string'));
    } catch { /* 무시 */ }
}

function prLoadCols() {
    try {
        const saved = JSON.parse(localStorage.getItem(PR_COLS_KEY) || 'null');
        if (!saved) return;
        for (const [id, key] of PR_SAVED_COLS) {
            const el = document.getElementById(id);
            if (el && typeof saved[key] === 'boolean') el.checked = saved[key];
        }
    } catch { /* 무시 */ }
}

const prCol = {
    lunch: () => document.getElementById('prColLunch')?.checked,
    lunchReq: () => document.getElementById('prColLunchReq')?.checked,
    hw: () => document.getElementById('prColHw')?.checked,
    memo: () => document.getElementById('prColMemo')?.checked,
    summary: () => document.getElementById('prColSummary')?.checked,
};

// A4 세로 297 - 인쇄 여백 24 = 273mm
// 제목·주차·인원 18mm + 표 머리글 8mm + 여유 4mm = 30mm
// 종이 안쪽 여백(위아래 각 5mm)도 빼야 마지막 줄이 밑변에 붙지 않는다.
const PR_PAGE_PAD_MM = 5;
const PR_AVAIL_MM = 273 - 30 - PR_PAGE_PAD_MM * 2;

// 표 아래 '특이사항' 상자. 사람마다가 아니라 그날 조 전체에 대해 적는 자리다.
const PR_NOTE_MIN_MM = 12;
const PR_NOTE_MAX_MM = 40;
const PR_NOTE_GAP_MM = 3;      // 표와 상자 사이

const round1 = (v) => Math.round(v * 10) / 10;

// 조마다 인원이 달라(12명 ~ 1명) 고정 줄 높이로는 아래가 휑하거나 넘친다.
// 상한 22mm 가 필요하다 — 5명짜리 조를 꽉 채우려면 한 줄이 40mm 가 되는데
// 그건 표가 아니라 빈 상자다. 인원이 적은 조는 아래가 남는 게 맞다.
//
// 특이사항 칸 자리를 먼저 떼어 두고 나눈다. 안 떼면 인원이 많은 조에서 표가
// 한 줄만큼 넘쳐 빈 종이가 한 장 더 나온다.
function prRowHeightMm(count, noteMm = PR_NOTE_MIN_MM) {
    if (!count) return 9;
    // noteMm — 특이사항 상자에 남겨 둘 높이. 메모가 있으면 그만큼 크게 받는다 (prNoteNeedMm)
    const usable = PR_AVAIL_MM - Math.max(PR_NOTE_MIN_MM, noteMm) - PR_NOTE_GAP_MM;
    // 내림한다. 0.05mm 라도 올림하면 인원수만큼 곱해져 한 줄이 넘친다.
    return Math.floor(Math.min(22, Math.max(8, usable / count)) * 10) / 10;
}

/**
 * 집계표 줄 높이. 조가 많으면 한 장을 넘긴다 —
 * 33개 조면 9mm × 34줄(합계 포함) = 306mm 로 A4(233mm)를 훌쩍 넘는다.
 * 화면에서는 .pr-page 가 늘어나 한 장처럼 보이지만 인쇄하면 두 장으로 갈린다.
 *
 * 특이사항 상자가 없으니 233mm 를 통째로 나눠 쓴다. 아래로는 막지 않는다 —
 * 넘치는 것보다 얇은 게 낫다. (글자 높이가 실질 하한이라 그 아래로는 안 간다)
 */
function prSummaryRowMm(rowCount) {
    if (!rowCount) return 9;
    return Math.floor(Math.min(12, PR_AVAIL_MM / rowCount) * 10) / 10;
}

// 남는 높이를 특이사항 상자가 먹는다. 다만 한없이 키우지는 않는다 —
// 5명짜리 조에서 100mm 짜리 상자가 되면 그것대로 이상하다.
// 메모가 많으면 상한(40mm)을 넘겨서라도 그 높이까지는 받는다. 다만 줄이 8mm 아래로 내려가지는
// 않으므로 큰 조에서는 남는 만큼만 커진다 — 장 높이의 합은 메모가 없을 때보다 커지지 않는다.
function prNoteHeightMm(count, noteMm = PR_NOTE_MIN_MM) {
    const left = PR_AVAIL_MM - PR_NOTE_GAP_MM - prRowHeightMm(count, noteMm) * count;
    return round1(Math.min(Math.max(PR_NOTE_MAX_MM, noteMm), Math.max(PR_NOTE_MIN_MM, left)));
}

/**
 * 특이사항 메모가 들어갈 높이(mm) 어림. 글자 12px(줄 높이 4.6mm, 넉넉히 4.8) · 한 줄 약 50자로 센다.
 * 이름표 · 안쪽 여백 9mm + 메모 사이 1mm. 넉넉하게 어림하고, 그래도 넘치면 prFitMemos 가
 * 글자를 줄인다. 80mm 를 넘게 받지는 않는다 (표가 그만큼 쪼그라든다).
 */
const PR_NOTE_LINE_MM = 4.8;
const PR_NOTE_LINE_CHARS = 50;
function prNoteNeedMm(memos) {
    if (!memos.length) return PR_NOTE_MIN_MM;
    const lines = memos.reduce((sum, m) => sum + String(m.text).split('\n')
        .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / PR_NOTE_LINE_CHARS)), 0), 0);
    return Math.min(80, Math.max(PR_NOTE_MIN_MM, 9 + memos.length + lines * PR_NOTE_LINE_MM));
}

// 그 주차가 해당 월의 마지막 수업이면 다음 달 김밥을 그때 받는다.
function prIsLastClassOfMonth(date) {
    const ym = String(date).slice(0, 7);
    const same = getSessions({ all: true })
        .filter(s => String(s.date).slice(0, 7) === ym)
        .map(s => s.date)
        .sort();
    return same.length > 0 && same[same.length - 1] === date;
}

function prTeams() {
    const groups = new Map();
    for (const m of memberData) {
        const t = m.team || '(조 없음)';
        if (!groups.has(t)) groups.set(t, { name: t, location: m.location || '', members: [] });
        groups.get(t).members.push(m);
    }
    // 종이 출석부를 시트와 나란히 놓고 짚어 갈 수 있어야 한다 — 같은 차례로.
    for (const g of groups.values()) g.members.sort(compareMemberOrder);
    return [...groups.values()].sort((a, b) => compareTeamName(a.name, b.name));
}

/**
 * 미리보기는 늘 전체다.
 *
 * 예전에는 '조·장소' 를 고르면 그 조만 남기고 걸러 냈다. 그러면 한 조짜리
 * 집계표가 같이 나오는데(조 하나를 세어 봐야 그 조 인원이다) 볼 이유가 없고,
 * 무엇보다 앞뒤 장을 견주지 못한다. 지금은 고르면 그 장으로 **옮겨 갈 뿐**이고,
 * 출력에서 빼고 넣는 것은 '부분 선택' 목록이 한다.
 */
function prScopedTeams() {
    return prTeams();
}

/**
 * 그 주에 이 조로 오는 온라인 성도 — 사전 배정 · 현장 참석으로 처리한 분만 (docs/RULES.md).
 * 매주 찍지 않는다. 조 인원 · 김밥 수 · 집계표에도 넣지 않는다.
 */
function prGuests(teamName) {
    if (!prOnsite) return [];
    return memberData.filter(m => prOnsite.records.get(m._uuid)?.get(prSessionDate)?.team === teamName && m.team !== teamName)
        .sort((a, b) => compareTeamName(a.team, b.team) || compareMemberOrder(a, b));
}

function renderPrPickers() {
    if (!prSessionPicker || !prScopePicker) return;

    const sessions = getSessions({ all: true });
    prSessionPicker.innerHTML = sessions.map(s =>
        `<option value="${attEsc(s.date)}"${s.date === prSessionDate ? ' selected' : ''}>` +
        `${attEsc(s.key)}${s.name ? ' · ' + attEsc(s.name) : ''}</option>`).join('');

    const teams = prTeams();
    const locations = [...new Set(teams.map(t => t.location).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b, 'ko'));

    let html = `<option value="all"${prScope === 'all' ? ' selected' : ''}>전체 (${teams.length}개 조)</option>`;
    // 장소가 한 곳뿐이면 묶음을 숨긴다. 고를 것이 없는 목록은 방해만 된다.
    if (locations.length > 1) {
        html += '<optgroup label="장소별">';
        for (const loc of locations) {
            const n = teams.filter(t => t.location === loc).length;
            const v = 'loc:' + loc;
            html += `<option value="${attEsc(v)}"${prScope === v ? ' selected' : ''}>${attEsc(loc)} (${n}개 조)</option>`;
        }
        html += '</optgroup>';
    }
    html += '<optgroup label="조별">';
    for (const t of teams) {
        const v = 'team:' + t.name;
        html += `<option value="${attEsc(v)}"${prScope === v ? ' selected' : ''}>${attEsc(t.name)} (${t.members.length}명)</option>`;
    }
    html += '</optgroup>';
    prScopePicker.innerHTML = html;
}

function prSessionMeta() {
    return getSessions({ all: true }).find(s => s.date === prSessionDate) || null;
}

/**
 * 김밥·과제가 몇 명에게 붙었는지, 안 붙었으면 왜인지.
 *
 * 과제는 회차 날짜가 아니라 **강의명**으로 붙는다. 시트의 회차 이름과 폼에
 * 적은 강의명이 한 글자라도 다르면 한 명도 안 붙는데, 화면에는 그냥 빈 칸이라
 * 손볼 곳이 시트인지 폼인지 알 수가 없다. 여기서 말해 준다.
 */
function renderPrDataInfo() {
    const el = document.getElementById('prDataInfo');
    if (!el) return;

    if (!prReady) { el.innerHTML = ''; return; }

    const name = (prSessionMeta()?.name || '').trim();

    // 화면에 나온 장들과 같은 사람만 센다. DB 에는 지금 명단에 없는 사람의
    // 신청도 남아 있어서, 그냥 세면 집계표 합계와 어긋난다.
    const people = prScopedTeams().flatMap(t => t.members);
    const lunchN = people.filter(m => prLunchSet.has(m._uuid)).length;
    // 종이에 찍히는 수와 같아야 한다 — 종이는 종류를 안 가리고 ✓ 를 찍는다
    // (prHwAny). 여기서만 '과제+소감문' 으로 재면 화면과 종이가 어긋난다.
    const hwN = people.filter(m => prHwAny(m._uuid)).length;
    const offList = prLunchSet.size - lunchN;

    const info = `🍙 김밥 ${lunchN}명 · 📝 과제 ${hwN}명`
               + (name ? ` (‘${attEsc(name)}’ 기준)` : '')
               + (offList > 0 ? ` · 지금 명단에 없는 ${offList}명 제외` : '');

    let warn = '';
    if (!name) {
        warn = '⚠️ 이 주차는 시트에 회차 이름이 없어 과제를 붙일 수 없습니다. '
             + '시트의 회차 이름(예: 18강)을 채우고 다시 가져오세요.';
    } else if (!prExtras.hwLoaded) {
        warn = '⚠️ 과제를 불러오지 못했습니다. 주차를 다시 고르면 다시 시도합니다.';
    // ⚠️ 종류를 안 가린 수로 잰다. '과제+소감문' 으로 재면 **그 주 전원이
    // 예습과제만 낸 경우** 제출이 멀쩡히 있는데도 '낸 과제가 없습니다' 라는
    // 틀린 경고가 뜨고 애먼 강의명 대조를 권하게 된다.
    } else if (!hwN && prExtras.hwTotal) {
        warn = `⚠️ ‘${attEsc(name)}’ 으로 낸 과제가 없습니다.`;
        if (prExtras.hwNear.length) {
            warn += ' 폼에는 '
                 + prExtras.hwNear.map(x => `‘${attEsc(x.lecture)}’ ${x.n}건`).join(' · ')
                 + ' 로 적혀 있습니다. 시트나 폼의 표기를 맞춰 주세요.';
        }
    }

    el.innerHTML = `<span class="pr-data-count">${info}</span>`
                 + (warn ? `<span class="pr-data-warn">${warn}</span>` : '');
}

function renderPrPreview() {
    if (!prPreview) return;

    renderPrDataInfo();

    if (!prReady) {
        prPreview.innerHTML = `<div class="att-empty">${prLoading ? '불러오는 중...' : '불러오지 못했습니다.'}</div>`;
        renderPrPickList();
        updatePrCount();
        renderPrMemoPanel();
        return;
    }

    const s = prSessionMeta();
    const teams = prScopedTeams();
    if (!teams.length) {
        prPreview.innerHTML = '<div class="att-empty">해당하는 조가 없습니다.</div>';
        renderPrPickList();
        updatePrCount();
        renderPrMemoPanel();
        return;
    }

    const head = `${s ? attEsc(s.key) : ''}${s?.name ? ' ' + attEsc(s.name) : ''}`;

    const sheets = teams.map(t => {
        const lunchCount = t.members.filter(m => prLunchSet.has(m._uuid)).length;
        // 메모 (prMemosFor) — 한 조에 여럿일 수 있다. '조장 줄' 은 조장 → 부조장 줄에, 둘 다 없는
        // 조는 특이사항으로 간다 — 버리면 안 보인다.
        const memos = prMemosFor(t.name);
        const leaderAt = memos.some(m => m.place === 'leader') ? prLeaderIndex(t.members) : -1;
        const onLeader = memos.filter(m => m.place === 'leader' && leaderAt >= 0);
        const onNote = memos.filter(m => !onLeader.includes(m));
        // 특이사항에 메모가 있으면 상자를 그만큼 키우고 줄을 낮춘다. 최소 12mm 상자에서는
        // 두 줄 남짓밖에 안 들어가 여러 줄 메모가 잘렸다.
        const noteNeed = prNoteNeedMm(onNote);
        const guests = prGuests(t.name);
        const lines = t.members.length + guests.length;
        const rowMm = prRowHeightMm(lines, noteNeed);
        const noteMm = prNoteHeightMm(lines, noteNeed);
        // 조장 줄 칸은 줄 높이를 넘으면 안 된다 (넘치면 표가 길어져 종이가 두 장이 된다) —
        // .pr-memo-box 가 높이를 막고, prFitMemos 가 글자를 줄여 맞춘다.
        const memoHtml = onLeader.length
            ? `<div class="pr-memo-box">${onLeader.map(m => `<span class="pr-memo-text">${prMemoHtml(m.text)}</span>`).join('')}</div>`
            : '';
        const noteMemo = onNote.map(m => `<div class="pr-note-text">${prMemoHtml(m.text)}</div>`).join('');

        const body = t.members.map((m, i) => `
            <tr>
                <td class="pr-c-no">${i + 1}</td>
                <td class="pr-name">
                    <span class="pr-nm">${attEsc(m.name)}<span class="pr-phone">${attEsc(m.phone || '')}</span></span>
                    ${prRoleLabel(m.role) ? `<span class="pr-role">${attEsc(prRoleLabel(m.role))}</span>` : ''}
                </td>
                <td class="pr-c-mark"></td>
                ${prCol.hw() ? `<td class="pr-c-mark">${prHwAny(m._uuid) ? '✓' : ''}</td>` : ''}
                ${prCol.lunch() ? `<td class="pr-c-mark">${prLunchSet.has(m._uuid) ? 'O' : ''}</td>` : ''}
                ${prCol.lunchReq() ? '<td class="pr-c-wide pr-lunchreq"></td>' : ''}
                ${prCol.memo() ? `<td class="pr-c-memo">${i === leaderAt ? memoHtml : ''}</td>`
                               : `<td class="pr-c-fill">${i === leaderAt ? memoHtml : ''}</td>`}
            </tr>`).join('')
            // 온라인에서 오신 분은 맨 아래에. 번호를 안 매긴다 — 이 조의 인원이 아니다.
            + guests.map(m => `
            <tr class="pr-guest">
                <td class="pr-c-no">+</td>
                <td class="pr-name">
                    <span class="pr-nm">${attEsc(m.name)}<span class="pr-phone">${attEsc(m.phone || '')}</span></span>
                    <span class="pr-role">온라인 · ${attEsc(m.team)}</span>
                </td>
                <td class="pr-c-mark"></td>
                ${prCol.hw() ? `<td class="pr-c-mark">${prHwAny(m._uuid) ? '✓' : ''}</td>` : ''}
                ${prCol.lunch() ? `<td class="pr-c-mark">${prLunchSet.has(m._uuid) ? 'O' : ''}</td>` : ''}
                ${prCol.lunchReq() ? '<td class="pr-c-wide pr-lunchreq"></td>' : ''}
                <td class="${prCol.memo() ? 'pr-c-memo' : 'pr-c-fill'}">${prCol.memo() ? '<span class="pr-guest-note">온라인에서 참석</span>' : ''}</td>
            </tr>`).join('');
        const guestText = guests.length ? ` · 온라인에서 ${guests.length}명` : '';

        return `${prSheetOpen(t.name, t.name)}
                <section class="pr-page" style="--pr-row: ${rowMm}mm; --pr-note: ${noteMm}mm">
                    <div class="pr-head">
                        <h2 class="pr-title">${attEsc(t.name)}</h2>
                        <span class="pr-when">${head}</span>
                    </div>
                    <div class="pr-sub">${attEsc(t.location || '-')} · 인원 ${t.members.length}명 · 김밥 ${lunchCount}명${guestText}</div>
                    <div class="pr-table-wrap">
                    <table class="pr-table">
                        <thead>
                            <tr>
                                <th class="pr-c-no">No.</th>
                                <th class="pr-name">이름</th>
                                <!-- 이름 다음 차례: 출석 · 과제 · 김밥 · 김밥신청.
                                     ⚠️ 위 body 의 <td> 차례와 반드시 같아야 한다. -->
                                <th class="pr-c-mark">출석</th>
                                ${prCol.hw() ? '<th class="pr-c-mark">과제</th>' : ''}
                                ${prCol.lunch() ? '<th class="pr-c-mark">김밥</th>' : ''}
                                ${prCol.lunchReq() ? '<th class="pr-c-wide pr-lunchreq">김밥신청</th>' : ''}
                                ${prCol.memo() ? '<th class="pr-c-memo">메모</th>' : '<th class="pr-c-fill"></th>'}
                            </tr>
                        </thead>
                        <tbody>${body}</tbody>
                        </table>
                    </div>
                    <!-- 특이사항은 표에서 떼어 둔다. 표 안의 줄로 두면 사람마다
                         적는 칸으로 읽힌다 — 이건 조 전체에 대한 칸이다. -->
                    <div class="pr-note"><span class="pr-note-label">특이사항</span>${noteMemo}</div>
                </section>
            </div>`;
    }).join('');

    // 집계표가 맨 앞이다. 나눠 주는 사람이 먼저 보는 장이라 뒤에 있으면
    // 매번 끝까지 넘겨야 한다.
    prPreview.innerHTML = (prCol.summary() ? renderPrSummaries(teams, head) : '') + sheets;
    renderPrPickList();
    updatePrCount();
    prFitMemos();
    renderPrMemoPanel();
}

/**
 * 종이 출석부의 과제 칸 — **낸 사람은 종류를 안 가리고 ✓**.
 *
 * 예전에는 '과제+소감문' 만 찍어서, 예습과제만 낸 사람이 종이에서 빈칸이었다.
 * 다른 화면은 같은 사람을 📝 로 보여주는데 출석부만 안 나왔다 — 어느 주든
 * '과제+소감문' 이라야 인정이던 시절의 기준이 여기만 남아 있던 것이다.
 * 지금은 나온 주면 예습과제로 끝이다 (homeworkRule · docs/RULES.md).
 */
function prHwAny(uuid) {
    return prHwSet.has(uuid) || (prHwKinds.get(uuid) || []).length > 0;
}

// 이름 밑에 붙일 직책. '조원' 은 대부분이라 적어 봐야 눈만 어지럽다 —
// 종이에서 찾아야 하는 건 조장·서브튜터가 누구인가다.
/**
 * 조장 줄 — 메모를 '조장 줄 메모칸' 에 넣을 때 쓴다.
 *
 * 차례: 조장 → (조장이 없으면) 부조장 → (둘 다 없으면) -1, 부르는 쪽이 특이사항으로 보낸다.
 * 출력은 시트 순서라 **부조장이 조장보다 위에 올 수 있다.** '조장' 이 들어간 첫 줄을
 * 고르면 부조장 줄에 들어간다 (시트 역할 값은 '조장' · '부조장' 둘 — 2026-12 확인).
 * 그래서 '조장' 과 꼭 같은 줄을 먼저 찾고, 부조장은 조장이 하나도 없을 때만 본다.
 */
function prLeaderIndex(members) {
    const role = (m) => String(m.role || '').trim();
    const find = (test) => members.findIndex(m => test(role(m)));
    const lead = [
        r => r === '조장',
        r => r.includes('조장') && !r.includes('부조장'),
        r => r === '부조장',
        r => r.includes('부조장'),
    ];
    for (const test of lead) {
        const i = find(test);
        if (i >= 0) return i;
    }
    return -1;
}

function prRoleLabel(role) {
    const r = String(role || '').trim();
    return (!r || r === '조원') ? '' : r;
}

// 집계표에 싣는 값. 과제는 넣지 않는다 — 조별 출석부의 과제 칸이 그 일을 한다.
function prTeamStat(t) {
    return {
        n: t.members.length,
        lunch: t.members.filter(m => prLunchSet.has(m._uuid)).length,
    };
}

/**
 * 집계표 — 전체 한 장, 그다음 장소별로 한 장씩.
 *
 * 전체는 전달할 사람이 한눈에 보는 장이고, 장소별은 웨슬리홀 담당과 온라인
 * 담당이 각자 들고 가는 장이다. 장소가 한 곳뿐이면 둘이 같은 내용이라
 * 전체만 낸다.
 */
function renderPrSummaries(teams, head) {
    const locOf = (t) => t.location || '(장소 없음)';

    const byLoc = new Map();
    for (const t of teams) {
        const l = locOf(t);
        if (!byLoc.has(l)) byLoc.set(l, []);
        byLoc.get(l).push(t);
    }

    if (byLoc.size <= 1) {
        const loc = [...byLoc.keys()][0] || '전체';
        return renderPrSummary(loc, loc, teams, head, false);
    }

    // 장 순서는 인원 많은 장소부터. 사람이 많은 곳이 먼저 나와야 한다.
    // (장 안의 조 차례는 조 이름 순 — 아래 renderPrSummary 참고)
    const sizeOf = (ts) => ts.reduce((n, t) => n + t.members.length, 0);
    const locs = [...byLoc.entries()].sort(
        (a, b) => sizeOf(b[1]) - sizeOf(a[1]) || a[0].localeCompare(b[0], 'ko'));

    return renderPrSummary('__all__', '전체', teams, head, true)
         + locs.map(([loc, ts]) => renderPrSummary(loc, loc, ts, head, false)).join('');
}

// showLocation — 여러 장소가 섞인 '전체' 장에서만 장소 열을 둔다.
// 장소별 장은 머리말에 이미 있어서 열로 두면 같은 값이 줄마다 반복된다.
function renderPrSummary(key, title, teams, head, showLocation) {
    // 표 안의 조는 이름 순(Y · C · 남 · 여). 인원순으로 섞으면 조별 출석부와
    // 차례가 어긋나 한 장씩 짚어 가며 대조할 수가 없다.
    // 인원 많은 순은 장 순서에만 쓴다 (위 renderPrSummaries 참고).
    const sorted = [...teams].sort((a, b) => compareTeamName(a.name, b.name));

    // 출석·과제 칸은 두지 않는다. 사람별로 따지는 것은 조별 출석부가 한다.
    // 메모는 조 단위로 적을 것이 있어서 남긴다.
    const rows = sorted.map((t, i) => {
        const s = prTeamStat(t);
        return `<tr>
            <td class="pr-c-no">${i + 1}</td>
            <td class="pr-sum-name">${attEsc(t.name)}</td>
            ${showLocation ? `<td class="pr-sum-loc">${attEsc(t.location || '-')}</td>` : ''}
            <td class="pr-c-mark">${s.n}</td>
            <td class="pr-c-mark">${s.lunch}</td>
            <td class="pr-c-memo"></td>
        </tr>`;
    }).join('');

    const sum = sorted.reduce((acc, t) => {
        const s = prTeamStat(t);
        return { n: acc.n + s.n, lunch: acc.lunch + s.lunch };
    }, { n: 0, lunch: 0 });

    const id = '__summary__:' + key;
    // data-label 은 prSheetOpen 이 이스케이프한다 — 여기서 미리 하면 두 번 된다.
    return `${prSheetOpen(id, `집계표 · ${title}`)}
            <!-- 합계 줄도 --pr-row 를 쓰므로 줄 수에 +1 -->
            <section class="pr-page" style="--pr-row: ${prSummaryRowMm(sorted.length + 1)}mm">
                <div class="pr-head">
                    <h2 class="pr-title">조별 집계표 · ${attEsc(title)}</h2>
                    <span class="pr-when">${head}</span>
                </div>
                <div class="pr-sub">${sorted.length}개 조 · 인원 ${sum.n}명</div>
                <div class="pr-table-wrap">
                <table class="pr-table pr-sum-table">
                    <thead><tr>
                        <th class="pr-c-no">No.</th>
                        <th class="pr-sum-name">조</th>
                        ${showLocation ? '<th class="pr-sum-loc">장소</th>' : ''}
                        <th class="pr-c-mark">인원</th><th class="pr-c-mark">김밥</th>
                        <th class="pr-c-memo">메모</th>
                    </tr></thead>
                    <tbody>${rows}</tbody>
                    <tfoot><tr class="pr-total">
                        <td class="pr-c-no"></td>
                        <td class="pr-sum-name">합계</td>
                        ${showLocation ? '<td class="pr-sum-loc"></td>' : ''}
                        <td class="pr-c-mark">${sum.n}</td><td class="pr-c-mark">${sum.lunch}</td>
                        <td class="pr-c-memo"></td>
                    </tr></tfoot>
                </table>
                </div>
            </section>
        </div>`;
}

/**
 * 장 하나를 여는 태그 + '출력' 체크.
 *
 * 장이 빠졌는지는 **`pr-skip` 클래스 하나**가 정한다 — 세는 수(updatePrCount) ·
 * 전체 선택 버튼 · 인쇄(admin.css `@media print`)가 다 그것을 본다. 체크는 그 모양일
 * 뿐이다. 그래서 둘을 **여기 한 곳에서 같이** 정한다.
 *
 * 예전에는 조 장과 집계표 장이 이 줄을 따로 적었고, 집계표 쪽이 클래스를 빠뜨렸다.
 * 새로 그릴 때마다(새로고침 · 주차 · 칸 토글 · 배경 갱신) 집계표는 체크가 풀린 채로
 * 보이는데 세는 수와 종이에는 다시 들어갔다 — '체크를 풀었는데 42장 중 42장' 제보.
 * 여는 `<div>` 는 부르는 쪽이 닫는다.
 */
function prSheetOpen(id, label) {
    const skip = prSkip.has(id);
    return `
        <div class="pr-sheet${skip ? ' pr-skip' : ''}"
             data-team="${attEsc(id)}" data-label="${attEsc(label)}">
            <label class="pr-pick">
                <input type="checkbox" data-team="${attEsc(id)}"${skip ? '' : ' checked'}> 출력
            </label>`;
}

function updatePrCount() {
    if (!prPreview) return;
    const all = prPreview.querySelectorAll('.pr-sheet').length;
    const live = prPreview.querySelectorAll('.pr-sheet:not(.pr-skip)').length;
    // 다 나가면 짧게 — 이 줄에 메모 버튼까지 들어가야 한다
    if (prCount) prCount.textContent = !all ? '' : live === all ? `${all}장 출력` : `${all}장 중 ${live}장 출력`;
    updatePrPickToggle(all, all - live);
    updatePrAllToggle();
}

/**
 * '부분 선택' 버튼.
 *
 * 목록을 늘 펼쳐 두면 조가 33개일 때 그것만으로 화면을 먹는다. 그래서 접어 두고
 * 이 버튼으로 연다. 대신 **접혀 있는 동안 무엇이 빠졌는지 안 보이므로**
 * 버튼이 뺀 장 수를 대신 말한다 — 접어 놓은 채로 인쇄하고 나서 왜 세 장이
 * 안 나왔는지 찾게 만들면 안 된다.
 */
function updatePrPickToggle(all = 0, off = 0) {
    if (!prPickToggle) return;
    const open = !!prPickList && !prPickList.hidden;
    prPickToggle.disabled = !all;
    prPickToggle.classList.toggle('on', open);
    prPickToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    prPickToggle.textContent = open ? '✕ 목록 닫기'
        : (off ? `부분 선택 (${off}장 뺌) ▾` : '부분 선택 ▾');
}

/**
 * 한 장을 넣거나 뺀다.
 *
 * 체크는 두 곳에 있다 — 상단 목록과 장 위. 어느 쪽을 눌러도 둘 다 맞춰 준다.
 * **다시 그리지는 않는다.** 다시 그리면 다른 장의 체크가 전부 초기화된다.
 */
function prApplySkip(team, skip) {
    if (skip) prSkip.add(team); else prSkip.delete(team);

    const sel = `[data-team="${CSS.escape(team)}"]`;
    const sheet = prPreview?.querySelector(`.pr-sheet${sel}`);
    if (sheet) {
        sheet.classList.toggle('pr-skip', skip);
        const box = sheet.querySelector('.pr-pick input');
        if (box) box.checked = !skip;
    }
    const chip = prPickList?.querySelector(`input${sel}`);
    if (chip) {
        chip.checked = !skip;
        chip.closest('.pr-pick-chip')?.classList.toggle('off', skip);
    }
}

function prOnPickChange(e) {
    const box = e.target.closest('input[type="checkbox"][data-team]');
    if (!box) return;
    prApplySkip(box.dataset.team, !box.checked);
    prSaveSkip();
    updatePrCount();
}

prPreview?.addEventListener('change', prOnPickChange);
prPickList?.addEventListener('change', prOnPickChange);

// 상단 장 목록. 33장을 넘겨 가며 하나씩 끄는 대신 여기서 바로 고른다.
function renderPrPickList() {
    if (!prPickList) return;
    const sheets = [...(prPreview?.querySelectorAll('.pr-sheet') || [])];
    if (!sheets.length) { prPickList.innerHTML = ''; return; }

    prPickList.innerHTML = sheets.map(sheet => {
        const team = sheet.dataset.team;
        const label = sheet.dataset.label || team;
        return `<label class="pr-pick-chip${prSkip.has(team) ? ' off' : ''}">
                    <input type="checkbox" data-team="${attEsc(team)}"${prSkip.has(team) ? '' : ' checked'}>
                    ${attEsc(label)}
                </label>`;
    }).join('');
}

function prSetAll(on) {
    if (!prPreview) return;
    prPreview.querySelectorAll('.pr-sheet').forEach(sheet => {
        prApplySkip(sheet.dataset.team, !on);
    });
    prSaveSkip();
    updatePrCount();
}

/**
 * 전체 선택·해제를 한 버튼으로.
 *
 * 버튼 둘을 나란히 두면 늘 하나는 할 일이 없다. 지금 상태를 보고 반대쪽 일을
 * 하게 두되, **버튼에는 지금 누르면 벌어질 일**을 적는다.
 *   하나라도 빠져 있으면 → '전체 선택'
 *   전부 들어 있으면     → '전체 해제'
 */
const prAllToggleBtn = document.getElementById('prAllToggleBtn');

function updatePrAllToggle() {
    if (!prAllToggleBtn || !prPreview) return;
    const all = prPreview.querySelectorAll('.pr-sheet').length;
    const live = prPreview.querySelectorAll('.pr-sheet:not(.pr-skip)').length;
    prAllToggleBtn.disabled = !all;
    prAllToggleBtn.dataset.action = live === all && all ? 'none' : 'all';
    prAllToggleBtn.textContent = live === all && all ? '전체 해제' : '전체 선택';
}

prAllToggleBtn?.addEventListener('click', () => {
    prSetAll(prAllToggleBtn.dataset.action !== 'none');
});

// 펼친 메뉴(메모 · 부분 선택)는 출석부를 밀지 않고 **위에 겹친다** (v154).
//
// 밀면 닫을 때 출석부가 그만큼 도로 올라와 화면이 출렁인다. 조작부가 늘어난 만큼 아래 여백을
// 빼서, 열든 닫든 출석부 자리와 스크롤이 1px 도 안 움직이게 한다 (admin.css --pr-extra).
// 메모를 넣어 목록이 길어지는 것처럼 열린 채로 높이가 바뀌는 것은 ResizeObserver 가 그리기 전에 맞춘다.
const prControls = prPreview?.parentElement?.querySelector('.pr-controls');
let prClosedH = 0;      // 둘 다 접혔을 때의 높이
function prFloatPanels() {
    const h = prControls?.getBoundingClientRect().height;   // offsetHeight 는 반올림이라 1px 씩 어긋난다
    if (!h) return;     // 다른 탭을 보는 중
    const open = [prMemoPanel, prPickList].some(el => el && !el.hidden);
    if (!open) prClosedH = h;
    prControls.style.setProperty('--pr-extra', `${open && prClosedH ? h - prClosedH : 0}px`);
}
// 높이를 바꾸는 일은 이 안에서 한다. 줄어든 높이에 옛 여백이 겹치면 문서가 잠깐 짧아지고,
// 맨 아래를 보던 중이면 브라우저가 스크롤을 당겨 버린다 — 그래서 여백부터 되돌려 놓고 바꾼다.
function prKeepStill(change) {
    prControls?.style.setProperty('--pr-extra', '0px');
    change();
    prFloatPanels();
}
if (prControls && window.ResizeObserver) new ResizeObserver(prFloatPanels).observe(prControls);

// 열고 닫기만 한다. 연 상태를 기억하지는 않는다 — 늘 떠 있는 게 거슬려서
// 접은 것이므로, 화면을 새로 열면 다시 접힌 채로 시작하는 게 맞다.
prPickToggle?.addEventListener('click', () => prKeepStill(() => {
    if (!prPickList) return;
    prPickList.hidden = !prPickList.hidden;
    // 메모와 같이 펼치면 출석부가 안 보인다 — 하나만 연다
    if (!prPickList.hidden && prMemoPanel && !prMemoPanel.hidden) { prMemoPanel.hidden = true; renderPrMemoPanel(); }
    updatePrCount();
}));

document.getElementById('prPrintBtn')?.addEventListener('click', () => {
    if (!prPreview) return;
    const live = prPreview.querySelectorAll('.pr-sheet:not(.pr-skip)').length;
    if (!live) { alert('출력할 장이 없습니다. 최소 한 조는 선택해 주세요.'); return; }
    // 메모가 빠진 채로 뽑고는 모를 수 있다
    if (prMemoFail && !confirm(prMemoLoaded
        ? `메모를 새로 확인하지 못했습니다.\n${prMemoFail}\n\n지금 화면에 보이는 메모로 인쇄할까요?`
        : `메모를 못 불러왔습니다.\n${prMemoFail}\n\n메모 없이 인쇄할까요?`)) return;
    // 장 나누기는 CSS 가 한다 (admin.css 의 '앞에서 끊기' 규칙).
    // 여기서 마지막 장에 표시를 달던 때가 있었는데, Ctrl+P 로 인쇄하면
    // 그 표시가 없어서 빈 종이가 딸려 나왔다 — 버튼을 거쳐야만 맞는 규칙은
    // 규칙이 아니다.
    window.print();
});

// ==================== 출석부 메모 ====================
//
// 주차마다 **메모 목록**을 둔다. 메모 하나 = 글 · 넣을 곳 · 넣을 조.
//   place 'note'   — 장 맨 아래 '특이사항' 상자 (조 전체에 대한 말)
//   place 'leader' — 조장 줄의 메모칸. 조장이 없으면 부조장 줄, 둘 다 없으면 특이사항 (prLeaderIndex)
// 목록에서 **고치면 그 메모가 든 조가 한꺼번에 바뀌고, 지우면 한꺼번에 빠진다** (사용자 요청 2026-12).
// 한 조에 메모가 여럿 들어갈 수 있다 — 목록 차례대로 쌓인다. 같은 글 · 같은 곳을 또 추가하면
// 새로 만들지 않고 그 메모에 조를 더한다.
//
// **주차별로 기억한다** (사용자 결정 2026-12). 원본은 DB 다 (v148 · supabase/dg_print_memo.sql) — 관리자가
// 어느 기기에서 열어도 같은 메모가 보인다. 화면은 받은 목록(prMemoStore)만 그리고, 고치는 일은 모두
// prMemoSave 를 지난다: 서버가 돌려준 목록으로 통째로 갈아 끼운다. 그래서 다른 기기에서 고친 것도 같이 온다.
// '지난 주차 메모 가져오기' 로 앞 주차의 목록을 이번 주차에 옮겨 쓸 수 있다.
//
// v1(v139)은 { 날짜: { 조: { text, place } } } 였다. 처음 읽을 때 같은 글 · 같은 곳끼리 묶어 v2 로 옮긴다.
const PR_MEMO_KEY = 'dg_admin_print_memo_v2';         // v147 까지 메모를 두던 곳. 처음 한 번 DB 로 옮긴다
const PR_MEMO_KEY_V1 = 'dg_admin_print_memo_v1';
const PR_MEMO_MOVED_KEY = 'dg_admin_print_memo_moved';  // 옮긴 때. 원본은 이때부터 PR_MEMO_MOVED_DAYS 일 둔다
const PR_MEMO_MOVED_DAYS = 30;
const PR_MEMO_MAX = 300;
let prMemoStore = {};      // { 'YYYY-MM-DD': [ { id, text, place, teams: [조이름] } ] }
let prMemoSel = null;      // 쓰는 칸에서 고른 조 (Set). null = 아직 안 골랐다 → 전체
let prMemoEditing = null;  // 고치는 중인 메모 id. null = 새 메모
let prMemoLoaded = false;  // 한 번이라도 받아 왔는가
let prMemoFail = '';       // 마지막으로 받아 오지 못한 까닭. '' = 받아 왔다
let prMemoLoading = null;  // 받아 오는 중 (Promise) — 여러 곳에서 불러도 한 번만 묻는다
let prMemoBusy = false;    // 저장하는 중
let prMemoSaves = 0;       // 저장한 횟수 — 저장보다 먼저 물은 답은 옛 목록이라 버린다
let prMemoNote = null;     // 메모 버튼 옆에 보일 한 줄 { text, bad } (브라우저 메모를 옮겼다 · 못 옮겼다)

const prMemoPanel = document.getElementById('prMemoPanel');
const prMemoToggle = document.getElementById('prMemoToggleBtn');
const prMemoChips = document.getElementById('prMemoChips');
const prMemoText = document.getElementById('prMemoText');
const prMemoAllBtn = document.getElementById('prMemoAllBtn');
const prMemoStatus = document.getElementById('prMemoStatus');
const prMemoList = document.getElementById('prMemoList');
const prMemoImportBtn = document.getElementById('prMemoImportBtn');
const prMemoApplyBtn = document.getElementById('prMemoApplyBtn');
const prMemoCancelBtn = document.getElementById('prMemoCancelBtn');

const prMemoPickBtn = document.getElementById('prMemoPickBtn');
const prMemoPicks = document.getElementById('prMemoPicks');
let prMemoMsg = '';        // 방금 한 일 — 글을 다시 쓰기 시작하면 지운다
let prMemoMsgBad = false;  // 그 일이 안 됐는가

const prMemoPlaceName = (place) => place === 'leader' ? '조장 줄' : '특이사항';
const prMemoNewId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function prMemoClean(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(m => m && typeof m.text === 'string' && m.text.trim() && Array.isArray(m.teams))
        .map(m => ({ id: String(m.id || prMemoNewId()), text: m.text.trim().slice(0, PR_MEMO_MAX),
                     place: m.place === 'leader' ? 'leader' : 'note',
                     teams: [...new Set(m.teams.map(String))] }))
        .filter(m => m.teams.length);
}

/** v1 { 조: { text, place } } → v2 목록. 같은 글 · 같은 곳끼리 하나로 묶는다. */
function prMemoFromV1(day) {
    const groups = new Map();
    for (const [team, m] of Object.entries(day || {})) {
        if (!m || !m.text) continue;
        const place = m.place === 'leader' ? 'leader' : 'note';
        const key = place + '\u0000' + m.text;
        if (!groups.has(key)) groups.set(key, { id: prMemoNewId(), text: m.text, place, teams: [] });
        groups.get(key).teams.push(team);
    }
    return [...groups.values()];
}

/** 이 브라우저에 남은 옛 메모 → 서버에 보낼 모양 */
function prBrowserMemos() {
    const read = (key) => {
        try {
            const v = JSON.parse(localStorage.getItem(key) || 'null');
            return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
        } catch { return null; }
    };
    const v2 = read(PR_MEMO_KEY), v1 = v2 ? null : read(PR_MEMO_KEY_V1);
    return Object.entries(v2 || v1 || {})
        .filter(([date]) => /^\d{4}-\d{2}-\d{2}$/.test(date))
        .flatMap(([date, day]) => prMemoClean(v2 ? day : prMemoFromV1(day)).map(m => ({ ...m, date })));
}

/**
 * 이 브라우저에 있던 메모를 처음 한 번 DB 로 옮긴다.
 *
 * 돌려받은 목록에 **다 있는지 본 뒤에만** '옮김' 표시를 한다. 못 옮겼으면 다음에 열 때 또 해 본다 —
 * 같은 글은 서버가 합치므로 두 번 넣어도 겹치지 않는다. 원본은 한동안 그대로 둔다 (앱을 되돌릴 때를 위해).
 * @returns 옮긴 뒤의 목록. 옮길 것이 없으면 null
 */
async function prMoveBrowserMemos() {
    try {
        const moved = localStorage.getItem(PR_MEMO_MOVED_KEY);
        if (moved) {
            if (Date.now() - Date.parse(moved) > PR_MEMO_MOVED_DAYS * 86400000) {
                [PR_MEMO_KEY, PR_MEMO_KEY_V1, PR_MEMO_MOVED_KEY].forEach(k => localStorage.removeItem(k));
            }
            return null;
        }
    } catch { return null; }
    const mine = prBrowserMemos();
    if (!mine.length) return null;
    try {
        const rows = await addPrintMemos(mine);
        const all = mine.every(m => rows.some(r => r.date === m.date && r.place === m.place && r.text === m.text
            && m.teams.every(t => r.teams.includes(t))));
        if (!all) throw new Error('옮긴 메모가 목록에 다 없습니다.');
        localStorage.setItem(PR_MEMO_MOVED_KEY, new Date().toISOString());
        prMemoNote = { text: `이 브라우저에 있던 메모 ${mine.length}개를 옮겼습니다` };
        return rows;
    } catch (err) {
        console.log('브라우저 메모를 못 옮겼습니다:', err);
        prMemoNote = { text: `이 브라우저에 있던 메모 ${mine.length}개를 아직 못 옮겼습니다`, bad: true };
        return null;
    }
}

/** 서버가 준 목록으로 갈아 끼운다. dropped = 지금 이 화면에서 지운 메모 */
function prTakeMemos(rows, dropped = null) {
    const store = {};
    for (const r of Array.isArray(rows) ? rows : []) (store[r.date] = store[r.date] || []).push(...prMemoClean([r]));
    prMemoStore = store;
    prMemoLoaded = true;
    prMemoFail = '';
    if (!prMemoEditing || Object.values(store).some(list => list.some(m => m.id === prMemoEditing))) return;
    if (prMemoEditing === dropped) { prMemoResetEditor(); return; }
    // 고치던 메모를 다른 기기에서 지웠다. 쓰던 글은 두고 새 메모로 돌린다
    prMemoEditing = null;
    prMemoSay("고치던 메모를 다른 기기에서 지웠습니다. '메모 추가' 를 누르면 새로 들어갑니다.", true);
}

/** DB 에서 메모를 받아 온다. 못 받아도 던지지 않는다 — 출석부는 나와야 한다 (까닭은 prMemoFail 에). */
function prLoadMemos() {
    if (prMemoLoading) return prMemoLoading;
    const saves = prMemoSaves;
    const mine = prMemoLoading = (async () => {
        try {
            const rows = await getPrintMemos();
            const moved = await prMoveBrowserMemos();
            if (saves === prMemoSaves) prTakeMemos(moved || rows);
        } catch (err) {
            if (saves === prMemoSaves) prMemoFail = err.message;
        } finally {
            if (prMemoLoading === mine) prMemoLoading = null;
        }
    })();
    return mine;
}

/** 다른 기기에서 고친 것이 있는지 본다. 달라졌을 때만 다시 그린다 — 쓰던 글은 건드리지 않는다. */
async function prRefreshMemos() {
    if (!prReady || prLoading || prMemoBusy) return;
    const before = JSON.stringify(prMemoStore);
    await prLoadMemos();
    if (prLoading) return;                       // 그사이 주차를 바꿨다 — 그쪽이 그린다
    if (JSON.stringify(prMemoStore) !== before) renderPrPreview();
    else renderPrMemoPanel();
}

/**
 * 메모를 고치는 일은 모두 여기를 지난다. 서버가 돌려준 목록을 받은 뒤에야 화면이 바뀐다.
 * 안 되면 쓰던 글 · 고른 조를 그대로 두고 까닭을 보인다.
 * @returns {Promise<boolean>} 저장됐는가
 */
async function prMemoSave(work, dropped = null) {
    if (prMemoBusy) return false;
    prMemoBusy = true;
    prMemoSaves++;
    prMemoLoading = null;                        // 그전에 물은 답은 버린다
    prMemoSay(dropped ? '지우는 중…' : '저장 중…');
    renderPrMemoPanel();
    try {
        prTakeMemos(await work(), dropped);
        prMemoSaves++;                           // 저장하는 동안 물은 답도 옛것일 수 있다
        prMemoLoading = null;
        prMemoBusy = false;
        return true;
    } catch (err) {
        prMemoBusy = false;
        prMemoSay(`${dropped ? '지우지' : '저장하지'} 못했습니다. ${err.message}`, true);
        renderPrMemoPanel();
        if (err.code === 'P0001') prRefreshMemos();      // 목록이 옛것이라 거절됐을 수 있다
        return false;
    }
}

/** 이번 주차의 메모 목록 (읽기만 — 고칠 때는 prMemoSave) */
function prMemosNow() {
    return prMemoStore[prSessionDate] || [];
}

/** 그 조에 든 이번 주차 메모들 (목록 차례). */
function prMemosFor(team) {
    return prMemosNow().filter(m => m.teams.includes(team));
}

function prMemoTeams() {
    return prReady ? prScopedTeams().map(t => t.name) : [];
}

function prMemoSelected() {
    const all = prMemoTeams();
    return prMemoSel ? all.filter(n => prMemoSel.has(n)) : all;
}

function prMemoPlace() {
    return document.querySelector('input[name="prMemoPlace"]:checked')?.value === 'leader' ? 'leader' : 'note';
}

function prMemoSetPlace(place) {
    const radio = document.querySelector(`input[name="prMemoPlace"][value="${place === 'leader' ? 'leader' : 'note'}"]`);
    if (radio) radio.checked = true;
}

/** 목록 한 줄에 '어느 조에' — 전체면 전체, 넷 이하면 이름, 그보다 많으면 수 */
function prMemoTeamsLabel(teams) {
    const all = prMemoTeams();
    const live = all.filter(n => teams.includes(n));   // 장 차례로 (넣은 차례가 아니라)
    if (all.length > 1 && live.length === all.length) return `전체 ${live.length}개 조`;
    if (live.length <= 4) return live.join(', ') || '보이는 조 없음';
    return `${live.length}개 조`;
}

/** 지난 주차 메모를 가져올 곳 — 이번 주차보다 앞선 가장 가까운 주차. 없으면 다른 주차 중 가장 늦은 것 */
function prMemoImportSource() {
    const dates = Object.keys(prMemoStore).filter(d => d !== prSessionDate && (prMemoStore[d] || []).length).sort();
    if (!dates.length) return null;
    const before = dates.filter(d => d < (prSessionDate || ''));
    return before.length ? before[before.length - 1] : dates[dates.length - 1];
}

/**
 * 쓰는 칸을 새 메모로 되돌린다. 넣을 조도 **전체로** 되돌리고 접는다 —
 * 조 목록이 접혀 있어서, 앞 메모에서 고른 몇 개 조가 남아 있으면 다음 메모가 거기에만 들어간 줄 모른다.
 */
function prMemoResetEditor() {
    prMemoEditing = null;
    if (prMemoText) prMemoText.value = '';
    prMemoSel = null;
    if (prMemoPicks) prMemoPicks.hidden = true;
}

/** 글 칸을 글 길이에 맞춘다 — 두 줄에서 시작해 여섯 줄쯤까지. 늘 크게 두면 출석부를 가린다 */
function prMemoGrow() {
    if (!prMemoText || prMemoText.offsetParent === null) return;
    prMemoText.style.height = 'auto';
    prMemoText.style.height = Math.min(prMemoText.scrollHeight + 2, 140) + 'px';
}

/** 추가 버튼 옆 한 줄 — 방금 한 일 → 고치는 중 → 조장 줄 안내 → 누가 같이 보는가 */
function renderPrMemoStatus() {
    if (!prMemoStatus) return;
    // 다른 관리자도 같은 목록을 보고 고친다. 말해 두지 않으면 혼자 보는 메모인 줄 안다
    const text = prMemoMsg
        || (prMemoEditing ? '고치는 중 · 저장하면 고른 조가 함께 바뀝니다'
            : prMemoPlace() === 'leader' ? '조장이 없으면 부조장 줄, 둘 다 없으면 특이사항'
            : '관리자 화면 어디서나 같은 메모입니다');
    if (prMemoStatus.textContent !== text) prMemoStatus.textContent = text;
    prMemoStatus.classList.toggle('said', !!prMemoMsg);
    prMemoStatus.classList.toggle('bad', !!prMemoMsg && prMemoMsgBad);
}

function renderPrMemoPanel() { prKeepStill(drawPrMemoPanel); }

function drawPrMemoPanel() {
    const now = prMemosNow();
    const teamsWith = new Set(now.flatMap(m => m.teams));
    const countEl = document.getElementById('prMemoCount');
    const open = !!prMemoPanel && !prMemoPanel.hidden;
    // 접으면 쓰던 글이 안 보인다. '추가' 를 안 누르고 닫고는 들어간 줄 알면 안 된다
    const draft = !open && !!prMemoText?.value.trim();
    if (countEl) countEl.innerHTML = (now.length ? `메모 ${now.length}개<span class="pr-memo-count-teams"> · ${teamsWith.size}개 조</span>` : '')
        + (draft ? `<b class="pr-memo-draft">${prMemoEditing ? '저장' : '추가'} 안 한 글 있음</b>` : '')
        + (prMemoFail ? `<b class="pr-memo-fail" title="${attEsc(prMemoFail)}">${prMemoLoaded ? '메모를 새로 확인하지 못했습니다' : '메모를 못 불러왔습니다'}
            <button type="button" data-memo-retry>다시</button></b>`
            : prMemoNote ? `<b class="pr-memo-note${prMemoNote.bad ? ' bad' : ''}">${attEsc(prMemoNote.text)}</b>` : '');
    // 메모를 쓰는 동안은 김밥 · 과제 집계 줄을 접는다 — 닫으면 돌아온다 (admin.css .memo-open)
    prMemoPanel?.closest('.pr-controls')?.classList.toggle('memo-open', open);
    if (prMemoToggle) {
        prMemoToggle.disabled = !prReady;
        prMemoToggle.classList.toggle('on', open);
        prMemoToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        prMemoToggle.textContent = open ? '📝 메모 닫기 ✕' : '📝 메모 넣기 ▾';
    }
    if (!open || !prMemoChips) return;

    // 고치던 메모가 없어졌으면(주차를 바꿨다 · 지웠다) 새 메모로 돌아간다
    if (prMemoEditing && !now.some(m => m.id === prMemoEditing)) prMemoResetEditor();

    // 목록 — 한 줄에 하나. 여러 줄 메모도 한 줄로 이어 보인다 (종이에는 줄이 나뉘어 나온다)
    if (prMemoList) {
        prMemoList.hidden = !now.length;
        prMemoList.innerHTML = now.map((m) => `
            <li class="pr-memo-item${m.id === prMemoEditing ? ' editing' : ''}" data-memo-id="${attEsc(m.id)}">
                <span class="pr-memo-item-text" title="${attEsc(m.text)}">${prMemoLine(m.text)}</span>
                <span class="pr-memo-item-meta">${prMemoPlaceName(m.place)} · ${attEsc(prMemoTeamsLabel(m.teams))}</span>
                <span class="pr-memo-item-btns">
                    <button type="button" data-memo-act="edit">수정</button>
                    <button type="button" class="danger" data-memo-act="delete">삭제</button>
                </span>
            </li>`).join('');
    }
    if (prMemoImportBtn) {
        const from = prMemoImportSource();
        // 가져와도 달라질 것이 없으면(이미 다 가져왔다) 안 보인다 — 줄 하나가 아깝다
        const more = !!from && prMemoStore[from].some(m => {
            const same = now.find(x => x.text === m.text && x.place === m.place);
            return !same || m.teams.some(t => !same.teams.includes(t));
        });
        prMemoImportBtn.hidden = !more;
        prMemoImportBtn.dataset.from = from || '';
        if (from) {
            const n = prMemoStore[from].length;
            prMemoImportBtn.textContent = `＋ 지난 주차 메모 가져오기 (${from.slice(5).replace('-', '/')} · ${n}개)`;
        }
    }

    const warn = document.getElementById('prMemoWarn');
    if (warn && prPreview) {
        const over = [...new Set([...prPreview.querySelectorAll('.pr-memo-overflow')]
            .map(el => el.closest('.pr-sheet')?.dataset.label).filter(Boolean))];
        warn.hidden = !over.length;
        warn.textContent = over.length
            ? `⚠️ ${over.join(', ')} — 메모가 칸에 다 안 들어가 잘립니다. 줄이거나 다른 곳(특이사항 · 조장 줄)으로 옮기세요.`
            : '';
    }

    // 쓰는 칸
    const editing = prMemoEditing ? now.find(m => m.id === prMemoEditing) : null;
    document.getElementById('prMemoEditor')?.classList.toggle('editing', !!editing);
    if (prMemoApplyBtn) {
        prMemoApplyBtn.textContent = prMemoBusy ? '저장 중…' : editing ? '고친 내용 저장' : '메모 추가';
        prMemoApplyBtn.disabled = prMemoBusy;
    }
    if (prMemoText) prMemoText.readOnly = prMemoBusy;      // 저장이 끝나면 글 칸을 비운다 — 그사이 친 글이 없어진다
    prMemoPanel.classList.toggle('busy', prMemoBusy);
    if (prMemoCancelBtn) prMemoCancelBtn.hidden = !editing;

    const teams = prMemoTeams();
    const sel = new Set(prMemoSelected());
    prMemoChips.innerHTML = teams.map(name => {
        const on = sel.has(name);
        const n = now.filter(m => m.teams.includes(name)).length;
        return `<label class="pr-pick-chip${on ? ' on' : ''}">
                    <input type="checkbox" data-memo-team="${attEsc(name)}"${on ? ' checked' : ''}>
                    ${attEsc(name)}${n ? ` <span class="pr-memo-badge" title="메모 ${n}개">📝${n > 1 ? n : ''}</span>` : ''}
                </label>`;
    }).join('');
    if (prMemoAllBtn) {
        const all = teams.length && sel.size === teams.length;
        prMemoAllBtn.textContent = all ? '전체 해제' : '전체 선택';
        prMemoAllBtn.dataset.action = all ? 'none' : 'all';
    }
    // 접힌 채로도 어느 조에 들어가는지 버튼이 말한다. 전체가 아니면 색을 달리한다
    if (prMemoPickBtn) {
        const openPicks = !!prMemoPicks && !prMemoPicks.hidden;
        prMemoPickBtn.textContent = (sel.size ? prMemoTeamsLabel([...sel]) : '조를 고르세요') + (openPicks ? ' ▴' : ' ▾');
        prMemoPickBtn.classList.toggle('part', sel.size !== teams.length);
        prMemoPickBtn.setAttribute('aria-expanded', openPicks ? 'true' : 'false');
    }
    renderPrMemoStatus();
    prMemoGrow();
}

/** 목록 한 줄에 보일 메모 — 글머리표 줄은 • 로, 그냥 줄바꿈은 / 로 이어 붙인다 */
function prMemoLine(text) {
    return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
        const li = /^[-•·*]\s+/.test(l);
        const body = attEsc(li ? l.replace(/^[-•·*]\s+/, '') : l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
        return li ? `<span class="pr-memo-br">•</span> ${body}` : (i ? '<span class="pr-memo-br">/</span> ' : '') + body;
    }).join(' ');
}

/**
 * 메모 글 → 종이에 넣을 HTML.
 *
 * **줄바꿈을 CSS(white-space) 에만 맡기지 않는다.** v139 는 pre-wrap 하나로 줄을 나눴는데,
 * 그 규칙이 안 걸리는 때(배포 직후 옛 admin.css · 인쇄 엔진)에는 한 줄로 이어 붙었다 —
 * '줄바꿈이 안 되고 한 줄로 쭉 들어간다' 제보 (2026-12). 줄마다 <br> 로 나눈다.
 *
 * 서식 (사람이 손으로 적기 쉬운 것만):
 *   줄 앞 '- ' · '• ' · '· ' · '* '  → 글머리표 줄 (둘째 줄부터 들여 쓴다)
 *   **글자**                        → 굵게
 *   빈 줄 · 줄 앞 공백               → 그대로
 * 글은 먼저 attEsc 로 막고 나서 위 표시만 태그로 바꾼다 — 사람이 적은 <b> 같은 것은 글자로 나온다.
 */
function prMemoHtml(text) {
    const inline = (s) => attEsc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    return String(text || '').replace(/\r\n?/g, '\n').split('\n').map(line => {
        const li = line.match(/^(\s*)[-•·*]\s+(.*)$/);
        if (li) return `<span class="pr-ml pr-ml-li" style="--pr-ml-ind:${li[1].length}">• ${inline(li[2])}</span>`;
        return `<span class="pr-ml">${inline(line)}</span>`;
    }).join('<br>');
}

/**
 * 종이 위 메모를 칸에 맞춘다.
 *
 * 특이사항 상자와 조장 줄 칸은 높이가 정해져 있다 (줄 높이 · 상자 높이는 A4 한 장에 맞춰 계산한
 * 값 — prRowHeightMm · prNoteHeightMm). 여러 줄 메모가 넘치면 표가 길어져 종이가 두 장이 되거나
 * 글이 상자 밖으로 삐져나온다. 글자를 한 단계씩 줄여 들어가게 하고, 가장 작게 해도 넘치면
 * 표시(pr-memo-overflow)만 달고 잘라 둔다 — 패널이 어느 조인지 알려 준다.
 *
 * 화면에 안 보일 때(탭이 닫혀 있을 때)는 잴 수 없다. 탭을 열 때 · 인쇄 직전에 다시 부른다.
 */
const PR_NOTE_FONT_STEPS = [12, 11, 10, 9, 8];
const PR_LEAD_FONT_STEPS = [10, 9, 8, 7];

function prFitBox(box, items, steps) {
    for (const px of steps) {
        items.forEach(el => { el.style.fontSize = px + 'px'; });
        if (box.scrollHeight <= box.clientHeight + 1) return true;
    }
    return false;
}

function prFitMemos() {
    if (!prPreview || !prPreview.offsetParent) return;   // 안 보이면 잴 수 없다
    prPreview.querySelectorAll('.pr-note').forEach(note => {
        const items = [...note.querySelectorAll('.pr-note-text')];
        note.classList.toggle('pr-memo-overflow', items.length > 0 && !prFitBox(note, items, PR_NOTE_FONT_STEPS));
    });
    prPreview.querySelectorAll('.pr-memo-box').forEach(box => {
        const items = [...box.querySelectorAll('.pr-memo-text')];
        box.classList.toggle('pr-memo-overflow', !prFitBox(box, items, PR_LEAD_FONT_STEPS));
    });
}

window.addEventListener('beforeprint', prFitMemos);

/** 고른 글자에 서식 표시를 붙인다 — 굵게는 **…**, 글머리표는 고른 줄마다 앞에 '- ' */
function prMemoFormat(kind) {
    const ta = prMemoText;
    if (!ta) return;
    const v = ta.value;
    let a = ta.selectionStart ?? v.length, b = ta.selectionEnd ?? v.length;
    let out, selA, selB;
    if (kind === 'bold') {
        const mid = v.slice(a, b) || '굵게';
        out = v.slice(0, a) + '**' + mid + '**' + v.slice(b);
        selA = a + 2; selB = selA + mid.length;
    } else {
        a = v.lastIndexOf('\n', a - 1) + 1;                 // 고른 곳이 걸친 줄 전체
        const end = v.indexOf('\n', b);
        b = end === -1 ? v.length : end;
        const lines = v.slice(a, b).split('\n');
        const allLi = lines.every(l => /^\s*[-•·*]\s+/.test(l));
        const mid = lines.map(l => allLi ? l.replace(/^(\s*)[-•·*]\s+/, '$1') : (/^\s*[-•·*]\s+/.test(l) ? l : '- ' + l)).join('\n');
        out = v.slice(0, a) + mid + v.slice(b);
        selA = a; selB = a + mid.length;
    }
    ta.value = out.slice(0, PR_MEMO_MAX);
    prMemoSay('');
    prMemoGrow();
    ta.focus();
    ta.setSelectionRange(selA, Math.min(selB, ta.value.length));
}

document.querySelectorAll('[data-memo-fmt]').forEach(btn =>
    btn.addEventListener('click', () => prMemoFormat(btn.dataset.memoFmt)));

function prMemoSay(msg, bad = false) {
    prMemoMsg = msg;
    prMemoMsgBad = bad;
    renderPrMemoStatus();
}

prMemoText?.addEventListener('input', () => { prMemoSay(''); prMemoGrow(); });
document.querySelectorAll('input[name="prMemoPlace"]').forEach(r =>
    r.addEventListener('change', () => prMemoSay('')));
prMemoPickBtn?.addEventListener('click', () => prKeepStill(() => {
    if (prMemoPicks) prMemoPicks.hidden = !prMemoPicks.hidden;
    renderPrMemoPanel();
}));

prMemoToggle?.addEventListener('click', () => {
    if (!prMemoPanel) return;
    prKeepStill(() => {
        prMemoPanel.hidden = !prMemoPanel.hidden;
        if (!prMemoPanel.hidden && prPickList && !prPickList.hidden) { prPickList.hidden = true; updatePrCount(); }
        prMemoSay('');
        if (!prMemoPanel.hidden) prMemoNote = null;   // 옮겼다는 말은 목록을 열어 보면 된 것이다
        renderPrMemoPanel();
    });
    if (!prMemoPanel.hidden) { prMemoText?.focus(); prRefreshMemos(); }
});

document.getElementById('prMemoCount')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-memo-retry]');
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = '확인 중…';
    prRefreshMemos();
});

// 다른 창 · 다른 기기에서 고치고 돌아왔을 때
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && prPreview?.offsetParent) prRefreshMemos();
});

prMemoChips?.addEventListener('change', (e) => {
    const box = e.target.closest('input[data-memo-team]');
    if (!box) return;
    prMemoSel = new Set(prMemoSelected());
    if (box.checked) prMemoSel.add(box.dataset.memoTeam); else prMemoSel.delete(box.dataset.memoTeam);
    prMemoSay('');
    renderPrMemoPanel();
    // 칩을 새로 그렸다 — 자판으로 고르던 자리를 돌려준다
    prMemoChips.querySelector(`input[data-memo-team="${CSS.escape(box.dataset.memoTeam)}"]`)?.focus({ preventScroll: true });
});

prMemoAllBtn?.addEventListener('click', () => {
    prMemoSel = prMemoAllBtn.dataset.action === 'none' ? new Set() : new Set(prMemoTeams());
    renderPrMemoPanel();
});

// 목록의 수정 · 삭제
prMemoList?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-memo-act]');
    const item = btn?.closest('[data-memo-id]');
    if (!btn || !item || prMemoBusy) return;
    const list = prMemosNow();
    const memo = list.find(m => m.id === item.dataset.memoId);
    if (!memo) return;

    if (btn.dataset.memoAct === 'edit') {
        prMemoEditing = memo.id;
        if (prMemoText) prMemoText.value = memo.text;
        prMemoSetPlace(memo.place);
        prMemoSel = new Set(memo.teams);
        prMemoSay('');
        renderPrMemoPanel();
        prMemoText?.focus();
        return;
    }
    // 삭제 — 든 조 전체에서 빠진다. 되돌릴 길이 없으니 묻는다
    const n = memo.teams.filter(t => prMemoTeams().includes(t)).length;
    if (!confirm(`이 메모를 ${n}개 조에서 한꺼번에 지웁니다.\n\n"${memo.text}"`)) return;
    if (!await prMemoSave(() => editPrintMemo(memo.id, null), memo.id)) return;
    renderPrPreview();
    prMemoSay(`메모를 ${n}개 조에서 지웠습니다.`);
});

prMemoCancelBtn?.addEventListener('click', () => {
    prMemoResetEditor();
    prMemoSay('고치기를 그만두었습니다.');
    renderPrMemoPanel();
});

prMemoApplyBtn?.addEventListener('click', async () => {
    if (prMemoBusy) return;
    const text = String(prMemoText?.value || '').trim().slice(0, PR_MEMO_MAX);
    if (!text) { alert('메모를 입력해 주세요.'); prMemoText?.focus(); return; }
    const teams = prMemoSelected();
    const place = prMemoPlace();
    const list = prMemosNow();
    const editing = prMemoEditing ? list.find(m => m.id === prMemoEditing) : null;

    if (!teams.length) {
        alert(editing ? '조를 하나 이상 골라 주세요. 모든 조에서 빼려면 목록에서 삭제를 누르세요.'
                      : '메모를 넣을 조를 하나 이상 골라 주세요.');
        if (prMemoPicks) prMemoPicks.hidden = false;      // 고를 곳을 바로 펼쳐 준다
        renderPrMemoPanel();
        return;
    }

    if (editing) {
        // 보이지 않는 조(다른 범위)에 든 것은 그대로 둔다 — 고친 화면에 없던 조를 말없이 빼면 안 된다
        const visible = new Set(prMemoTeams());
        const hidden = editing.teams.filter(t => !visible.has(t));
        const next = { text, place, teams: [...new Set([...hidden, ...teams])] };
        if (!await prMemoSave(() => editPrintMemo(editing.id, next))) return;
        prMemoResetEditor();
        renderPrPreview();
        prMemoSay(`고쳤습니다 (${prMemoTeamsLabel(teams)})`);
        return;
    }

    // 같은 글 · 같은 곳이 이미 있으면 서버가 그 메모에 조를 더한다 (목록에 같은 줄이 둘 생기지 않게)
    const date = prSessionDate, id = prMemoNewId();
    const same = (rows) => (rows || []).find(m => m.text === text && m.place === place);
    const before = same(list)?.teams.length || 0;
    if (!await prMemoSave(() => addPrintMemos([{ id, date, text, place, teams }]))) return;
    const after = same(prMemoStore[date]);
    prMemoResetEditor();
    renderPrPreview();
    prMemoSay(!after || after.id === id ? `넣었습니다 (${prMemoTeamsLabel(teams)})`
        : `같은 메모가 있어 ${before ? `${after.teams.length - before}개 ` : ''}조를 더했습니다.`);
});

// 지난 주차의 목록을 이번 주차로. 같은 글 · 같은 곳은 조만 합친다.
prMemoImportBtn?.addEventListener('click', async () => {
    const from = prMemoImportBtn.dataset.from;
    const src = from && prMemoStore[from];
    if (!src || !src.length || prMemoBusy) return;
    const list = prMemosNow(), date = prSessionDate;
    const merged = src.filter(m => list.some(x => x.text === m.text && x.place === m.place)).length;
    const added = src.length - merged;
    if (!await prMemoSave(() => addPrintMemos(src.map(m => ({ ...m, id: prMemoNewId(), date }))))) return;
    renderPrPreview();
    prMemoSay(`${from.slice(5).replace('-', '/')} 메모 ${added}개를 가져왔습니다${merged ? ` (같은 메모 ${merged}개는 조만 합쳤습니다)` : ''}.`);
});

// 칸 토글 — 성격이 다른 칸을 한 체크박스로 묶지 않는다.
// '김밥 현황'(데이터)과 '김밥신청'(빈칸)을 묶었다가 신청 칸을 끄면 현황까지
// 사라지는 일이 있었다.
for (const [id] of PR_SAVED_COLS) {
    document.getElementById(id)?.addEventListener('change', () => {
        prSaveCols();
        renderPrPreview();
    });
}
// 김밥신청은 기억하지 않는다 (위 prSaveCols 주석 참고).
document.getElementById('prColLunchReq')?.addEventListener('change', () => {
    prLunchReqTouched = true;
    renderPrPreview();
});

// 주차·범위를 바꿔도 뺀 조는 그대로 둔다. 조 이름으로 기억하고 있어서
// 범위 밖으로 나가면 안 그려질 뿐이고, 다시 들어오면 뺀 채로 나온다.
prSessionPicker?.addEventListener('change', (e) => {
    prSessionDate = e.target.value;
    prSessionTouched = true;   // 사람이 고른 것은 새로 고쳐도 덮지 않는다
    prApplyAutoLunchReq();
    loadPrintData();
});

prScopePicker?.addEventListener('change', (e) => {
    prScope = e.target.value;
    prJumpTo(prScope);
    // 고른 자리를 기억만 하고 목록은 다시 그리지 않는다 (다시 그리면 스크롤이 튄다)
});

/**
 * 고른 조·장소의 장으로 옮겨 간다.
 *
 * 조작부가 화면 위에 붙어 있으므로(sticky) 그 높이만큼 띄워 세운다.
 * 안 그러면 장의 머리말이 조작부에 가려 어느 장에 왔는지 안 보인다.
 */
function prJumpTo(scope) {
    if (!prPreview) return;

    // '전체' 는 특정 장이 아니라 처음부터 보겠다는 뜻이다. 맨 위로 올린다.
    if (scope === 'all') {
        prPreview.querySelectorAll('.pr-jumped').forEach(el => el.classList.remove('pr-jumped'));
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }

    const pick = (sel) => prPreview.querySelector(sel);
    let target = null;
    if (scope.startsWith('team:')) {
        target = pick(`.pr-sheet[data-team="${CSS.escape(scope.slice(5))}"]`);
    } else if (scope.startsWith('loc:')) {
        const loc = scope.slice(4);
        // 장소는 집계표가 먼저다. 없으면 그 장소의 첫 조로 간다.
        target = pick(`.pr-sheet[data-team="${CSS.escape('__summary__:' + loc)}"]`)
              || prTeams().filter(t => t.location === loc)
                   .map(t => pick(`.pr-sheet[data-team="${CSS.escape(t.name)}"]`))
                   .find(Boolean);
    }
    if (!target) return;

    const controls = document.querySelector('.pr-controls');
    const offset = (controls?.getBoundingClientRect().height || 0) + 12;
    const top = target.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });

    // 어디에 섰는지 잠깐 표시한다 — 비슷한 장이 이어져서 놓치기 쉽다.
    prPreview.querySelectorAll('.pr-jumped').forEach(el => el.classList.remove('pr-jumped'));
    target.classList.add('pr-jumped');
    clearTimeout(prJumpTimer);
    prJumpTimer = setTimeout(() => target.classList.remove('pr-jumped'), 3000);
}
let prJumpTimer = null;

function prApplyAutoLunchReq() {
    if (prLunchReqTouched) return;
    const box = document.getElementById('prColLunchReq');
    if (box) box.checked = prIsLastClassOfMonth(prSessionDate);
}

async function loadPrintData() {
    if (!prSessionDate) return;
    const currentSessionDate = prSessionDate;

    prLoading = true;
    renderPrPreview();
    try {
        const s = prSessionMeta();
        const [extras, onsite] = await Promise.all([
            getSessionExtras(currentSessionDate, s?.name || ''),
            // 현장참석 표가 아직 없어도(SQL 을 안 넣었어도) 출석부는 나와야 한다.
            getOnsiteAdmin().catch(() => null),
            prLoadMemos(),         // 못 받아도 던지지 않는다
        ]);

        // 기다리는 동안 사람이 주차를 바꿨으면 이 응답은 버린다. 안 버리면
        // 늦게 온 옛 주차 값이 새 주차 화면을 덮어써서, 고른 것과 다른 회차의
        // 김밥·과제가 종이에 찍힌다.
        if (prSessionDate !== currentSessionDate) return;

        prOnsite = onsite;
        prLunchSet = extras.lunch;
        prHwSet = extras.homework;
        prHwKinds = extras.homeworkKinds;
        prExtras = { hwLoaded: extras.hwLoaded, hwTotal: extras.hwTotal, hwNear: extras.hwNear };
        prReady = true;
    } catch (err) {
        console.log('출석부 자료 조회 실패:', err);
        prReady = false;
    } finally {
        prLoading = false;
        renderPrPreview();
    }
}

function initPrintTab() {
    const sessions = getSessions({ all: true });
    if (!sessions.length) { renderPrPreview(); return; }

    // 기본값은 오늘과 가장 가까운 회차. 출석 관리와 같은 기준이라
    // 탭을 옮겨도 같은 주차를 보게 된다.
    prSessionDate = nearestSessionDate(sessions, getToday()) || sessions[sessions.length - 1].date;

    renderPrPickers();
    prLoadSkip();          // 지난번에 뺀 조
    prLoadCols();          // 기억해 둔 칸을 먼저 되살리고
    prApplyAutoLunchReq(); // 김밥신청은 그 위에 자동 판단으로 덮는다
}

/**
 * 주차 목록을 지금 데이터에 맞춘다.
 *
 * 주차는 탭을 처음 열 때 한 번 고르고 끝이었다. 그래서 시트에 이번 주 회차를
 * 새로 넣고 가져와도, 목록에는 그 주차가 아예 없고 지난 주차가 골라진 채로
 * 남았다 — 출석부를 뽑으면 지난주 것이 나온다.
 *
 * 사람이 직접 고른 주차는 건드리지 않는다. 다만 그 주차가 목록에서 사라졌다면
 * 붙들고 있을 수 없으므로 가장 가까운 회차로 돌아간다.
 *
 * @returns {boolean} 주차가 바뀌었는가 (바뀌었으면 다시 읽어야 한다)
 */
function prSyncSessions() {
    const sessions = getSessions({ all: true });
    if (!sessions.length) return false;

    const before = prSessionDate;
    if (!prSessionTouched || !sessions.some(s => s.date === prSessionDate)) {
        prSessionDate = nearestSessionDate(sessions, getToday()) || sessions[sessions.length - 1].date;
    }

    renderPrPickers();
    if (prSessionDate !== before) prApplyAutoLunchReq();
    return prSessionDate !== before;
}

async function openPrintTab() {
    if (prLoading) return;
    if (prReady) {
        // 다시 열 때도 맞춰 본다. 화면을 켜 둔 채 자정을 넘겼거나
        // 그사이 회차가 늘었을 수 있다.
        if (prSyncSessions()) await loadPrintData();
        else { prFitMemos(); renderPrMemoPanel(); prRefreshMemos(); }   // 탭이 닫혀 있는 동안은 메모 칸을 잴 수 없었다
        return;
    }
    initPrintTab();
    await loadPrintData();
}

// ESC 키로 모달 닫기
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        if (memberDetailModal.classList.contains('active')) closeMemberDetail();
        else if (teamModal.classList.contains('active')) closeTeamModal();
    }
});

// 안전한 초기화 함수
function initAdmin() {
    loadData();
    startAutoRefresh();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAdmin);
} else {
    initAdmin();
}

// Service Worker 등록 및 갱신 감지
function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    window.addEventListener('load', async () => {
        try {
            const hadController = !!navigator.serviceWorker.controller;
            let updateApplied = false;
            const registration = await navigator.serviceWorker.register('./sw.js');

            registration.addEventListener('updatefound', () => {
                const newSW = registration.installing;
                if (!newSW) return;
                newSW.addEventListener('statechange', () => {
                    // controller 가 있어야 '갱신'이다. null 이면 첫 방문이다.
                    if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
                        updateApplied = true;
                        newSW.postMessage({ type: 'SKIP_WAITING' });
                    }
                });
            });

            setInterval(() => registration.update(), 30 * 60 * 1000);
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') registration.update();
            });

            let reloading = false;
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                // 첫 설치의 clients.claim() 도 이 이벤트를 일으킨다. 그때는 갱신이
                // 아니라 첫 방문이므로 리로드하지 않는다 — 처음 들어온 사람 화면이
                // 이유 없이 깜빡이고, 출석 관리 중이었다면 입력이 날아간다.
                // (index 쪽은 이미 이렇게 막아 뒀는데 여기만 빠져 있었다)
                if (!updateApplied && !hadController) return;
                if (reloading) return;
                reloading = true;
                window.location.reload();
            });
        } catch (err) {
            console.log('SW 등록 실패:', err);
        }
    });
}
registerServiceWorker();



