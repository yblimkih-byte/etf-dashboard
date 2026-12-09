/* v55 점검 — M/S 변동 분석 탭(두 화면): 섹션 3개 · 운용사 표(M/S 변동 = 자금 + 평가, 합 0) · 상품군 표(행 합 = M/S 변동) · ETF 표(상위 n + 나머지 + 합계) ·
 *  운용사 칩 전환 · 종목 수 10개 · 분배금 부기 · 머리 줄·카드 · 비교 기준 전월말 · 콘솔 오류 없음
 *  node build_page.js && node build_web.js && CHROME_PATH=/opt/pw-browsers/chromium node v55_shot.js */
const { chromium } = require('playwright'), fs = require('fs');
const OUT = __dirname + '/shots_v55';
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium' });
  let fails = 0; const check = (name, ok, info) => { if (!ok) fails++; console.log((ok ? '  OK   ' : '  FAIL ') + name + (info !== undefined ? ' — ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); };
  for (const [file, name, vw] of [['index.html', 'gas', { width: 1568, height: 900 }], ['web.html', 'web', { width: 1600, height: 1000 }], ['web.html', 'mobile', { width: 390, height: 844 }]]) {
    console.log(`[${name}]`);
    const p = await b.newPage({ viewport: vw }); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
    await p.route('**/*', r => /^https?:/.test(r.request().url()) ? r.fulfill({ status: 200, body: '' }) : r.continue());
    await p.goto('file://' + __dirname + '/' + file); await p.waitForSelector('.tab');
    const wait = () => p.waitForFunction(() => !document.querySelector('#view > .loading'), null, { timeout: 90000 }).then(() => p.waitForTimeout(700));
    await wait();
    const tabs = await p.$$eval('#tabs .tab', xs => xs.map(x => x.dataset.id));
    check('탭 목록에 M/S 변동 분석(운용사별 NAV 다음)', tabs.indexOf('msx') === tabs.indexOf('mgr') + 1, tabs.join(','));
    await p.evaluate(() => App.show ? App.show('msx') : document.querySelector('#tabs .tab[data-id="msx"]').click()); await wait();
    const r = await p.evaluate(() => {
      const v = document.getElementById('view'), secs = [...v.querySelectorAll(':scope > .section')], txt = el => el.textContent.replace(/\s+/g, ' ').trim();
      const num = s => parseFloat(String(s).replace(/[^0-9.+-−]/g, '').replace('−', '-'));
      const t1 = secs[0] && secs[0].querySelector('table.tbl'), rows1 = t1 ? [...t1.querySelectorAll('tbody tr:not(.total)')] : [];
      const ms = rows1.map(tr => { const c = [...tr.cells].map(x => x.textContent.trim()); return { k: c[0], dms: num(c[8]), fe: num(c[9]), ve: num(c[10]) }; });
      const t2 = secs[1] && secs[1].querySelectorAll('table.tbl')[1], rows2 = t2 ? [...t2.querySelectorAll('tbody tr')] : [];
      const cat = rows2.map(tr => { const c = [...tr.cells]; return { k: c[0].textContent.trim(), dms: num(c[1].textContent), sum: c.slice(2).map(x => num(x.querySelector('span') ? x.querySelector('span').textContent : x.textContent)).reduce((a, b) => a + b, 0) }; });
      const t3 = secs[2] && secs[2].querySelector('table.tbl'), rows3 = t3 ? [...t3.querySelectorAll('tbody tr')] : [];
      const head = document.querySelector('.head-lines, #headLines, .tab-head, .hd-lines'), allTxt = txt(v) + ' ' + txt(document.body);
      return { n: secs.length, titles: secs.map(s => s.querySelector('.h2').textContent), ms, cat, rows3: rows3.map(tr => tr.cells[0].textContent.trim()), restCls: rows3.some(tr => tr.classList.contains('ms-rest')), totalTxt: rows3.length ? rows3[rows3.length - 1].textContent : '',
        dist: /분배금 지급은 평가 증감에 들어 있음/.test(allTxt), sub: secs[2] ? txt(secs[2].querySelector('.h3')) : '', head: /자금 효과/.test(allTxt) && /상품군별 최대 요인/.test(allTxt), tables2: secs[1] ? secs[1].querySelectorAll('table.tbl').length : 0, w: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
    });
    check('섹션 3개', r.n === 3, r.titles);
    check('운용사 표 6행 · M/S 변동 = 자금 효과 + 평가 효과(±0.02) · 변동 합 ≈ 0', r.ms.length === 6 && r.ms.every(x => Math.abs(x.dms - x.fe - x.ve) <= 0.02) && Math.abs(r.ms.reduce((a, x) => a + x.dms, 0)) <= 0.05, r.ms);
    check('상품군 표 2개 · 운용사 행 합 = M/S 변동(±0.03)', r.tables2 === 2 && r.cat.length === 6 && r.cat.every(x => Math.abs(x.dms - x.sum) <= 0.03), r.cat);
    check('ETF 표: 상위 5 + 나머지 + 합계', r.rows3.length === 7 && /^나머지/.test(r.rows3[5]) && r.restCls && /합계/.test(r.totalTxt), r.rows3);
    check('분배금 부기 · 머리 줄(자금 효과·상품군 최대 요인)', r.dist && r.head);
    check('기본 선택 = 한투', /^한투/.test(r.sub), r.sub);
    if (name === 'mobile') check('모바일: 가로 넘침 없음(표는 자체 스크롤)', r.w <= r.cw + 1, [r.w, r.cw]);
    await p.screenshot({ path: `${OUT}/${name}_1.png`, fullPage: true });
    // 운용사 전환 + 10개
    await p.evaluate(() => { const sec = [...document.querySelectorAll('#view > .section')][2]; [...sec.querySelectorAll('.chip-m')].find(x => x.dataset.k === '삼성').click(); });
    await p.waitForTimeout(300);
    await p.evaluate(() => { const sec = [...document.querySelectorAll('#view > .section')][2]; [...sec.querySelectorAll('.flow-rng button')].find(x => x.textContent === '10개').click(); });
    await p.waitForTimeout(300);
    const r2 = await p.evaluate(() => { const sec = [...document.querySelectorAll('#view > .section')][2], t = sec.querySelector('table.tbl'); return { sub: sec.querySelector('.h3').textContent, n: t.querySelectorAll('tbody tr').length, t2: sec.querySelectorAll('table.tbl').length }; });
    check('칩 삼성 + 10개 → 제목 삼성 · 12행(10 + 나머지 + 합계)', /^삼성/.test(r2.sub) && r2.n === 12, r2);
    // 비교 기준 전월말
    await p.evaluate(() => { const se = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'pm')); se.value = 'pm'; se.dispatchEvent(new Event('change')); });
    await wait();
    const r3 = await p.evaluate(() => { const v = document.getElementById('view'), s = v.querySelector(':scope > .section'); return { n: v.querySelectorAll(':scope > .section').length, note: s ? s.textContent : '' }; });
    check('비교 기준 전월말 → 다시 그림(섹션 3개 · 전월말 표기)', r3.n === 3 && /전월말/.test(r3.note));
    if (name !== 'mobile') await p.screenshot({ path: `${OUT}/${name}_pm.png`, fullPage: false });
    check('오류 없음', !errs.length, errs.slice(0, 3));
    await p.close();
  }
  await b.close();
  console.log(fails ? `\n${fails}건 실패` : '\n모두 통과'); process.exit(fails ? 1 : 0);
})();
