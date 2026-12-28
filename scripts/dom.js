// 관리자 화면의 탭들(김밥 신청 · 온라인 현장)이 함께 쓰는 태그 만들기.
//
//   h('button', { cls: 'lq-go', disabled: busy, on: save }, '저장하기')
//
// 글자는 늘 글자로 들어간다 (innerHTML 을 안 쓴다) — 이름 · 메모를 따로 걸러 낼 일이 없다.
//   cls → class · on → 누를 때 · pressed: { on } → aria-pressed · value → 값
// 값이 null · false · undefined 인 속성과 자식은 건너뛴다.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  if (tag === 'button') el.type = 'button';
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') el.addEventListener('click', v);
    else if (k === 'value') el.value = v;
    else if (k === 'pressed') el.setAttribute('aria-pressed', !!v.on);
    else el.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false && x !== ''));
  return el;
}
