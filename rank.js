/* 주간 랭킹: 매주 월요일 0시(한국 시간)에 새로 시작한다.
   저장 위치 weeks/{주 번호}/players/{익명 번호}. 로그인 없이 기기마다 익명 번호를 하나 받는다. */
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
const TOP = 20, WEEK = 6048e5, SHIFT = 9*36e5 - 4*864e5;
const $ = i => document.getElementById(i);
const weekOf = (ms = Date.now()) => Math.floor((ms + SHIFT)/WEEK);
const two = n => String(n).padStart(2, '0');
const clock = t => { const s = 30600 + Math.floor(t); return (s/3600|0) + ':' + two((s/60|0)%60) + ':' + two(s%60); };
const day = ms => { const d = new Date(ms + 9*36e5); return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일'; };
const cfg = window.FIREBASE;
let name = '', pending = null, game = 0;
try { name = localStorage.getItem('late-rank-name') || ''; } catch {}

const within = (p, ms = 12000) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
let loading;
const connect = () => loading ||= (async () => {
  const [A, U, F] = await Promise.all(['app', 'auth', 'firestore-lite'].map(n => import(SDK + 'firebase-' + n + '.js')));
  const app = A.initializeApp(cfg), auth = U.getAuth(app), db = F.getFirestore(app);
  if (cfg.test) { U.connectAuthEmulator(auth, 'http://127.0.0.1:9099', {disableWarnings: true}); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  await auth.authStateReady();
  return {F, db, auth, U};
})().catch(e => { loading = null; throw e; });
const players = ({F, db}, w) => F.collection(db, 'weeks', String(w), 'players');
async function me(c) { return c.auth.currentUser || (await c.U.signInAnonymously(c.auth)).user; }

/* ── 한 판이 끝났을 때 ── */
const box = (...kids) => $('rankBox').replaceChildren(...kids);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const cleanName = s => [...s.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 10).join('').slice(0, 10);

async function finished(r) {
  if (!cfg) return;
  const g = ++game; pending = null; box(el('p', '랭킹에 기록하는 중…'));
  try {
    const c = await within(connect()), u = await within(me(c)), w = weekOf(), ref = c.F.doc(players(c, w), u.uid);
    const mine = (await within(c.F.getDoc(ref))).data(), t = Math.round(r.t*100)/100, one = k => c.F.increment(r.result === k ? 1 : 0);
    const better = r.result === 'ok' && (mine?.t === undefined || t < mine.t), data = {plays: c.F.increment(1), lates: one('late'), moto: one('moto'), truck: one('truck'), car: one('car'), at: c.F.serverTimestamp()};
    if (better && name) Object.assign(data, {name, t, wall: r.wall});
    await within(c.F.setDoc(ref, data, {merge: true})); fresh = 0;
    if (g !== game) return;
    if (better && !name) { pending = {t, wall: r.wall, w}; return askName(); }
    if (better) return await showPlace(c, w, t, '이번 주 내 최고 기록!');
    if (mine?.t !== undefined) return await showPlace(c, w, mine.t, '이번 주 내 기록 ' + clock(mine.t));
    box(el('p', '9시 전에 도착하면 랭킹에 올라가요.'));
  } catch (e) { console.warn('rank', e); if (g === game) box(el('p', '랭킹에 연결하지 못했어요. 게임은 그대로 할 수 있어요.')); }
}
async function showPlace(c, w, t, head) {
  const g = game, F = c.F, all = players(c, w);
  const [ahead, total] = await within(Promise.all([F.getCount(F.query(all, F.where('t', '<', t))), F.getCount(F.query(all, F.where('t', '>', 0)))]));
  if (g === game) box(el('p', head), el('strong', `이번 주 ${total.data().count}명 중 ${ahead.data().count + 1}등`));
}
function askName() {
  const f = el('form'), l = el('label', '랭킹에 올릴 닉네임 (본명은 쓰지 마세요)'), i = el('input'), b = el('button', '올리기', 'main'), m = el('p');
  i.maxLength = 10; i.id = 'nick'; i.autocomplete = 'off'; i.enterKeyHint = 'done'; l.htmlFor = 'nick'; m.setAttribute('role', 'status');
  const row = el('div', undefined, 'nickrow'); row.append(i, b); f.append(l, row, m);
  f.onsubmit = async e => {
    e.preventDefault(); const n = cleanName(i.value), p = pending; if (!n) { m.textContent = '닉네임을 1~10글자로 적어 주세요.'; i.focus(); return; }
    b.disabled = true; m.textContent = '';
    try {
      const c = await within(connect()), u = await within(me(c));
      await within(c.F.setDoc(c.F.doc(players(c, p.w), u.uid), {name: n, t: p.t, wall: p.wall, at: c.F.serverTimestamp()}, {merge: true}));
      name = n; fresh = 0; try { localStorage.setItem('late-rank-name', n); } catch {}
      if (pending === p) { pending = null; await showPlace(c, p.w, p.t, n + '님, 랭킹에 올라갔어요!'); }
    } catch (err) { console.warn('rank', err); b.disabled = false; m.textContent = '올리지 못했어요. 잠시 뒤 다시 눌러 주세요.'; }
  };
  box(f);
}

/* ── 랭킹 창 ── */
let fresh = 0;
const dlg = $('rank');
async function open() {
  if (!dlg.open) dlg.showModal();
  const w = weekOf(), start = w*WEEK - SHIFT;
  $('rankWeek').textContent = `${day(start)} ~ ${day(start + 6*864e5)}. 월요일 0시에 새로 시작해요.`;
  if (!cfg) { $('rankMsg').textContent = '랭킹을 준비하고 있어요. 조금만 기다려 주세요!'; $('rankBody').hidden = true; return; }
  if (Date.now() - fresh < 30000) return;
  $('rankMsg').textContent = '불러오는 중…'; $('rankBody').hidden = true;
  try {
    const c = await within(connect()), F = c.F, all = players(c, w), uid = c.auth.currentUser?.uid;
    const sum = f => F.getAggregate(all, {v: F.sum(f)}).then(s => s.data().v || 0);
    const [top, last, people, plays, lates, moto, truck, car, avg, mine] = await within(Promise.all([
      F.getDocs(F.query(all, F.orderBy('t'), F.limit(TOP))), F.getDocs(F.query(players(c, w - 1), F.orderBy('t'), F.limit(1))),
      F.getCount(all).then(s => s.data().count), sum('plays'), sum('lates'), sum('moto'), sum('truck'), sum('car'),
      F.getAggregate(all, {v: F.average('t')}).then(s => s.data().v), uid ? F.getDoc(F.doc(all, uid)) : null]));
    $('rankList').replaceChildren(...top.docs.map((d, i) => {
      const v = d.data(), li = el('li', undefined, d.id === uid ? 'mine' : '');
      li.append(el('b', i + 1 + '등'), el('span', String(v.name)), el('small', v.wall ? '담 넘기' : '교문'), el('time', clock(v.t))); return li;
    }));
    $('rankMsg').textContent = top.empty ? '아직 아무도 없어요. 이번 주 첫 1등이 되어 보세요!' : '';
    const m = mine?.data()?.t; $('rankMe').textContent = '';
    if (m !== undefined) { const ahead = await F.getCount(F.query(all, F.where('t', '<', m))); $('rankMe').textContent = `내 순위 ${ahead.data().count + 1}등, ${clock(m)}`; }
    const pct = n => plays ? Math.round(n/plays*100) + '%' : '-', worst = [['오토바이', moto], ['트럭', truck], ['빨간불 차', car]].sort((a, b) => b[1] - a[1])[0];
    const S = {sPeople: people + '명', sPlays: plays + '판', sAvg: avg ? clock(avg) : '-', sLate: pct(lates), sCrash: pct(moto + truck + car), sWorst: worst[1] ? worst[0] : '-'};
    for (const k in S) $(k).textContent = S[k];
    const champ = last.docs[0]?.data(); $('rankLast').textContent = champ ? `지난주 1등: ${champ.name} (${clock(champ.t)})` : '';
    $('rankBody').hidden = false; fresh = Date.now();
  } catch (e) { console.warn('rank', e); $('rankMsg').textContent = '랭킹을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.'; }
}
for (const b of document.querySelectorAll('.openRank')) b.onclick = open;
$('rankClose').onclick = () => dlg.close();
dlg.addEventListener('keydown', e => e.stopPropagation()); // 창이 열린 동안 게임 키가 눌리지 않게
$('rankBox').addEventListener('keydown', e => e.stopPropagation());
window.lateRank = {finished, started() { game++; pending = null; box(); }};
