// 김밥 신청 — 조장 화면(script.js)과 관리자 화면(admin-lunch.js)이 함께 쓰는 글자 만들기.
//
// 두 화면이 같은 기간을 다르게 적으면 조장과 관리자가 서로 다른 것을 본 줄 안다.
// **받는 중인가 · 무슨 달인가는 여기서 정하지 않는다** — DB 함수 dg_lunch_window 하나가
// 정한다 (supabase/dg_lunch_request.sql). 여기는 받은 값을 글자로 바꾸기만 한다.

const DAY = '일월화수목금토';
const utc = (iso) => new Date(`${iso}T00:00:00Z`);

/** '2027-03' → '3월' */
export const monthText = (month) => `${Number(String(month).slice(5, 7))}월`;

/** '2027-03-07' → '3/7' */
export const mdText = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

/** '2027-03-06' → '3/6(토)' */
export const dayText = (iso) => `${mdText(iso)}(${DAY[utc(iso).getUTCDay()]})`;

/** 마감 — '3/6(토) 낮 12시'. 시각을 정하는 곳은 DB 함수 dg_lunch_is_over 다. 바꾸면 같이 고친다 */
export const closeText = (iso) => `${dayText(iso)} 낮 12시`;

export const sameDates = (a, b) => a.length === b.length && a.every((d, i) => d === b[i]);

/** 그 달 수업일을 모두 받는가 */
export const isFullMonth = (dates, classDates) => sameDates(dates, classDates);

/** 조장에게 보이는 기간 — 한 달 전체면 적지 않는다('3월 김밥' 으로 충분하다). 몇 주만 받으면 그 날짜만 '3/7, 3/14' */
export const partText = (dates, classDates) => (isFullMonth(dates, classDates) ? '' : dates.map(mdText).join(', '));

/** 관리자 화면에 적는 기간 — '3월 한 달 전체 (4주)' · '3/7, 3/14 (2주만)' */
export function periodText(month, dates, classDates) {
  return isFullMonth(dates, classDates)
    ? `${monthText(month)} 한 달 전체 (${dates.length}주)`
    : `${partText(dates, classDates)} (${dates.length}주만)`;
}

/** 클립보드에 넣는다. 막힌 브라우저(앱 안 브라우저 등)에서는 옛 방법으로. 됐으면 true */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    box.remove();
    return ok;
  }
}
