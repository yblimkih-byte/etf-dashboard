/* TZ=Asia/Seoul node test/v55_test.js — v55 M/S 변동 분석(flowMs) 점검(모의 자료 store.json)
 *  A) 상품군 규칙(종목명)  B) 최근 영업일 기준: 시장·운용사 NAV = byMgr, 설정액 = flows 월 합, 항등식(NAV 증감 = 설정액 + 평가)
 *  C) 당월 중간 일자: 설정액 = 일별 원자료 처음부터 한 줄로 계산한 값  D) 지난 달 말 + 전월말 비교: 그 달 설정액만
 *  E) ETF 목록 정렬·상품군 합계 = 운용사 합계  F) 캐시 키(설정액 버전·월 버전)·Vercel 허용 목록 */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { console: { log: () => {} }, Date, Math, JSON, Object, Array, String, Number, RegExp, Error, isNaN, setTimeout, globalThis: null, __zlib: require('zlib'), __Buffer: Buffer, encodeURIComponent, decodeURIComponent };
ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'shim.js'), 'utf8'), ctx);
const gasDir = path.join(__dirname, '..', 'gas');
for (const f of fs.readdirSync(gasDir).filter(f => f.endsWith('.gs')).sort()) vm.runInContext(fs.readFileSync(path.join(gasDir, f), 'utf8'), ctx, { filename: f });
const st = JSON.parse(fs.readFileSync(path.join(__dirname, 'store.json'), 'utf8')); ctx.__s = st;
vm.runInContext(`(function(){ const ss = SpreadsheetApp.getActiveSpreadsheet(); Object.keys(__s.store).forEach(n => { const sh = ss.insertSheet(n); sh.rows = JSON.parse(JSON.stringify(__s.store[n])); }); Object.keys(__s.props).forEach(k => PropertiesService.getScriptProperties().setProperty(k, __s.props[k])); })()`, ctx);
const R = s => vm.runInContext(s, ctx), J = s => JSON.parse(R(`JSON.stringify(${s})`));
let fails = 0; const check = (name, ok, info) => { if (!ok) fails++; console.info((ok ? '  OK   ' : '  FAIL ') + name + (info !== undefined ? ' — ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); };
ctx.Utilities.sleep = () => {};
const api = (a, p) => { const r = JSON.parse(R(`api(${JSON.stringify(a)}, ${JSON.stringify(p || {})})`)); if (!r.ok) throw new Error(a + ': ' + r.error); return r.data; };
const near = (a, b, t) => Math.abs(a - b) <= (t === undefined ? 1 : t);

console.info('A) 상품군 규칙');
const cat = (n, nw) => J(`MS_CATS[msCat_(${JSON.stringify(n)}, ${!!nw})]`), ix = n => J(`msIdx_(${JSON.stringify(n)})`);
[['KODEX 200', '대표지수'], ['TIGER 200 IT', '그 외'], ['KODEX 200IT TR', '그 외'], ['KODEX 레버리지', '대표지수'], ['KODEX 인버스', '대표지수'], ['KODEX 200선물인버스2X', '대표지수'],
 ['TIGER 미국S&P500', '대표지수'], ['TIGER 미국S&P500배당귀족', '그 외'], ['ACE 미국S&P500미국채혼합50액티브', '대표지수'], ['TIGER 미국나스닥100타겟데일리커버드콜', '대표지수'],
 ['KODEX 코스닥150', '코스닥150'], ['KODEX 코스닥150레버리지', '코스닥150'], ['KODEX CD금리액티브(합성)', '금리·단기자금형'], ['TIGER 머니마켓액티브', '금리·단기자금형'], ['RISE 단기특수은행채액티브', '금리·단기자금형'],
 ['TIGER 미국필라델피아반도체나스닥', '그 외'], ['ACE KRX금현물', '그 외'], ['SOL AI반도체TOP2플러스', '그 외']].forEach(([n, c]) => check(`${n} → ${c}`, cat(n) === c, cat(n)));
check('신규상장(대표지수 아님) → 신규상장, 대표지수 신규는 대표지수', cat('SOL AI반도체TOP2플러스', true) === '신규상장' && cat('KODEX 200커버드콜액티브', true) === '대표지수');
check('핵심/관련 구분: KODEX 200TR 핵심 · KODEX 200타겟위클리커버드콜 관련 · TIME 미국나스닥100액티브 핵심', ix('KODEX 200TR').core && !ix('KODEX 200타겟위클리커버드콜').core && ix('TIME 미국나스닥100액티브').core);

console.info('B) 최근 영업일 기준');
const t0 = Date.now(); R(`rebuildFlows_()`); const tb = Date.now() - t0;
const meta = api('meta'), last = meta.dates[meta.dates.length - 1];
const d = api('flowMs', { date: last, ref: 'py' }), bm = api('byMgr', { date: last, ref: 'py' }), fl = api('flows');
check('준비됨·기준일·비교 기준 전년말', d.ready && d.date === last && d.ref.py === bm.ref.py && d.refLabel === '전년말', { date: d.date, py: d.ref.py, rebuild_ms: tb });
const E = v => v * 1e8;
check('시장 NAV(비교 기준·기준일) = byMgr 합계(±0.5억)', near(E(d.mkt[0]), bm.totalPy, 5e7) && near(E(d.mkt[1]), bm.total, 5e7), { n0: d.mkt[0], py: bm.totalPy / 1e8, n1: d.mkt[1], cur: bm.total / 1e8 });
const bk = {}; bm.rows.forEach(r => bk[r.mgr] = r);
const bad = d.tops.filter(t => !near(E(t.n0), bk[t.top].navPy, 5e7) || !near(E(t.n1), bk[t.top].nav, 5e7));
check('운용사 NAV = byMgr(상위 5개사·기타)', !bad.length && d.tops.length === 6, bad.map(t => t.top));
const i0 = fl.months.indexOf('2026-01'), yS = g => g.f.slice(i0).reduce((a, b) => a + b, 0);
const fb = d.tops.filter(t => !near(t.f, yS(fl.groups[t.top]), 0.5));
check('운용사 설정액 = flows 월별 합(2026-01~기준월, ±0.5억)', !fb.length && near(d.mkt[2], yS(fl.groups['시장 전체']), 1), fb.map(t => [t.top, t.f, yS(fl.groups[t.top])]));
check('NAV 증감 = 설정액 + 평가 증감(시장 평가 = flows 평가 합, ±1억)', near(d.mkt[1] - d.mkt[0] - d.mkt[2], fl.groups['시장 전체'].v.slice(i0).reduce((a, b) => a + b, 0), 1.5), [d.mkt[1] - d.mkt[0] - d.mkt[2]]);
check('최근 영업일 = 그 달 마지막 반영일 → 일별 다시 계산 안 함', d.partial === false);

console.info('C) 당월 중간 일자');
const ym = last.slice(0, 7), mid = meta.dates.filter(x => x.slice(0, 7) === ym && x < last).slice(-3)[0];
const dm = api('flowMs', { date: mid, ref: 'py' });
const indep = J(`(function(){ const ix = indexMap_(), days = Object.keys(ix).sort().filter(x => x >= CFG.DAILY_FROM && x <= ${JSON.stringify(mid)}), maps = flowDailyMaps_(days, ix), shM = sheet_(CFG.SHEET.RAW_MONTHLY, CFG.RAW_HEADER), start = flowDailyStart_(shM, monthlyMap_(shM));
  const res = flowMonth_([start].concat(days.map(x => maps[x])), 'D'), ctx = ctx_(), o = {}; Object.keys(res).forEach(c => { const g = groupOf_({ code: c, name: res[c].name, mgr: res[c].mgr }, ctx); o[g.top] = (o[g.top] || 0) + res[c].f; }); return o; })()`);
const pb = dm.tops.filter(t => !near(E(t.f), indep[t.top] || 0, 1e8));
check(`${mid}: 일별 다시 계산(partial) · 운용사 설정액 = 처음부터 한 줄 계산(±1억)`, dm.partial === true && !pb.length, pb.map(t => [t.top, t.f, (indep[t.top] || 0) / 1e8]));
const bm2 = api('byMgr', { date: mid, ref: 'py' });
check(`${mid}: 시장 NAV = byMgr`, near(E(dm.mkt[1]), bm2.total, 5e7));

console.info('D) 지난 달 말 + 전월말 비교');
const pmEnd = meta.months.filter(m => m.ym < ym).pop(), dp = api('flowMs', { date: pmEnd.date, ref: 'pm' });
const k = fl.months.indexOf(pmEnd.ym);
check(`${pmEnd.date} 전월말 비교: 설정액 = 그 달 flows 값`, dp.ref.mode === 'pm' && dp.partial === false && near(dp.mkt[2], fl.groups['시장 전체'].f[k], 0.5) && dp.tops.every(t => near(t.f, fl.groups[t.top].f[k], 0.5)), { f: dp.mkt[2], flows: fl.groups['시장 전체'].f[k] });

console.info('E) ETF 목록·상품군 합계');
let okU = true, okD = true, okC = true, okR = true; const N0 = d.mkt[0], N1 = d.mkt[1], g = (N1 - N0) / N0, msOf = r => (r[5] - r[4]) - g * r[4];
d.tops.forEach(t => { const e = d.etf[t.top]; for (let i = 1; i < e.up.length; i++) if ((e.up[i][5] - e.up[i][4]) > (e.up[i - 1][5] - e.up[i - 1][4]) + 0.1) okU = false;
  for (let i = 1; i < e.dn.length; i++) if (msOf(e.dn[i]) < msOf(e.dn[i - 1]) - 0.2) okD = false;
  [0, 1, 2].forEach(j => { if (!near(t.cat.reduce((a, c) => a + c[j], 0), [t.n0, t.n1, t.f][j], 0.5 + t.cat.length * 0.05)) okC = false; });
  e.up.concat(e.dn).forEach(r => { if (!(r.length === 9 && typeof r[3] === 'number' && d.cats[r[3]])) okR = false; }); });
check('NAV 증감 상위 = 증감 내림차순 · 하위 = M/S 기여 오름차순', okU && okD);
check('운용사별 상품군 합계 = 운용사 합계(NAV·설정액)', okC);
check('ETF 행 형식 [코드, 이름, 유형, 상품군, n0, n1, 설정액, 상장일, 대표지수]', okR, d.etf['한투'].up[0]);
const cmS = j => d.catMkt.reduce((a, c) => a + c[j], 0);
check('시장 상품군 합계 = 시장 합계', near(cmS(0), N0, 1) && near(cmS(1), N1, 1) && near(cmS(2), d.mkt[2], 1));
const rel = t => { const s0 = t.n0 / N0; return t.cat.map((c, i) => (c[1] / N1 - c[0] / N0) - s0 * (d.catMkt[i][1] / N1 - d.catMkt[i][0] / N0)); };
const rb = d.tops.filter(t => !near(rel(t).reduce((a, b) => a + b, 0) * 100, (t.n1 / N1 - t.n0 / N0) * 100, 1e-3));
check('상품군 자기 몫 대비 기여 합 = M/S 변동(모든 운용사)', !rb.length, rb.map(t => t.top));
check('신규상장 상품군: 비교 기준 NAV 0', d.catMkt[1][0] === 0);

console.info('F) 캐시·Vercel');
R(`bumpCache_()`); const key = R(`cacheKey_('flowMs', { date: ${JSON.stringify(last)}, ref: 'py' })`);
check('캐시 키 = 월 버전 + 설정액 버전(.f)', /^a\d+:m\d+\.f\d+:flowMs:/.test(key), key);
const ACT = require('fs').readFileSync(path.join(__dirname, '..', 'api', 'data.js'), 'utf8');
check('Vercel 허용 목록에 flowMs', /'flowMs'/.test(ACT.split('\n')[2]));
const warm = R(`(function(){ return String(warmAll); })()`);
check('예열 목록에 flowMs(전년말)', /flowMs/.test(warm));
const sz = JSON.stringify(d).length; check('응답 크기 < 90KB', sz < 90000, sz);
console.info(fails ? `\n${fails}건 실패` : '\n모두 통과');
process.exit(fails ? 1 : 0);
