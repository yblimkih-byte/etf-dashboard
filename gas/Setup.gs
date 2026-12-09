/**
 * Setup.gs — 스프레드시트 메뉴 및 초기 설정
 */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('ETF Dashboard')
    .addItem('1. API 키 설정', 'setApiKey')
    .addItem('2. 시트 생성(초기화)', 'setupSheets')
    .addItem('3. 월말 백필 시작 (2021~)', 'backfillMonthly')
    .addItem('4. 일별 백필 시작 (DAILY_FROM~)', 'backfillDaily')
    .addItem('5. 지수 백필', 'backfillKospi')
    .addItem('6. 매일 자동 적재 트리거 설치', 'installTriggers')
    .addSeparator()
    .addItem('오늘분 수동 적재', 'loadDaily')
    .addItem('집계 재계산', 'rebuildAggregates')
    .addItem('API 연결 테스트', 'testKrx')
    .addItem('백필 중단(트리거 제거)', 'stopBackfill')
    .addItem('NAV 0 일자 보정 (휴장일·미게시분 제거)', 'repairZeroDays')
    .addItem('운용사 보정 (범례_운용사 반영)', 'repairUnknownMgr')
    .addItem('상장일 보정 (최초 등장일)', 'repairListDates')
    .addItem('일별 요약 재작성', 'rebuildDailySummary')
    .addItem('시트 빈 열 정리 (셀 한도 여유 확보)', 'trimRawColumns')
    .addItem('README 시트 갱신 (시트·탭 안내)', 'writeReadme')
    .addItem('범례_유형 유형최종3 갱신', 'syncTypeF3')
    .addItem('설정액 자료 보충 (1좌당 NAV·상장좌수, 1회)', 'backfillFlowCols')
    .addItem('설정액 다시 계산', 'rebuildFlows')
    .addSeparator()
    .addItem('테마 분류 검수표 (범례_테마 규칙 반영)', 'menuThemeReview')
    .addItem('기초지수명 채우기 (테마 분류용, 1회)', 'menuFillIndexNames')
    .addItem('KIS Open API 키 설정 (종목→ETF 찾기)', 'setKisKey')
    .addItem('KIS 연결 테스트', 'menuTestKis')
    .addItem('구성종목 수집 (지금, KIS — 국내 상장 상위 30)', 'menuCollectHoldings')
    .addItem('구성종목 수집 버튼(FunETF — 해외 주식 포함) 만들기', 'menuFunButton')
    .addItem('FunETF 자동 수집 시작 신호(GitHub 토큰) 설정', 'setGhToken')
    .addItem('FunETF 자동 수집 시작 신호 시험(3종목)', 'menuFunDispatchTest')
    .addItem('네이버 API 키 설정 (관심도)', 'setNaverKey')
    .addItem('네이버 연결 테스트', 'menuTestNaver')
    .addItem('관심도 수집 (지금)', 'menuCollectBuzz')
    .addToUi();
}

function setApiKey() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('KRX Open API 인증키', 'AUTH_KEY 를 입력하세요', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  PropertiesService.getScriptProperties().setProperty(PROP.KRX_KEY, r.getResponseText().trim());
  ui.alert('저장되었습니다.');
}

/** v29: 키 입력(사용자가 직접) — 값은 스크립트 속성에만 저장, 화면·시트에 표시하지 않음 */
function askSecrets_(title, fields) {
  const ui = SpreadsheetApp.getUi(), props = PropertiesService.getScriptProperties(), vals = {};
  for (let i = 0; i < fields.length; i++) {
    const has = !!props.getProperty(fields[i][0]);
    const r = ui.prompt(title, fields[i][1] + (has ? ' (이미 저장됨 — 비워 두고 확인하면 유지)' : ''), ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return false;
    vals[fields[i][0]] = r.getResponseText().trim();
  }
  Object.keys(vals).forEach(k => { if (vals[k]) props.setProperty(k, vals[k]); });
  ui.alert('저장되었습니다.');
  return true;
}
function setKisKey() {
  if (!askSecrets_('한국투자증권 Open API', [[PROP.KIS_KEY, 'App Key 를 입력하세요'], [PROP.KIS_SECRET, 'App Secret 을 입력하세요']])) return;
  PropertiesService.getScriptProperties().deleteProperty(PROP.KIS_TOKEN);   // 키가 바뀌었을 수 있으므로 토큰 새로 발급
  installHoldingsTrigger_(); scheduleContinue_('collectHoldings', 1);
  notify_('구성종목 첫 수집을 1분 뒤 시작합니다(약 3~10분). 이후 매주 월요일 07시대 자동 수집 · 끝나면 화면에 \'종목→ETF 찾기\' 탭이 나타납니다.');
}
function setNaverKey() {
  if (!askSecrets_('NAVER API HUB (네이버 클라우드 — 검색어 트렌드·뉴스)', [[PROP.NAVER_ID, 'Client ID 를 입력하세요'], [PROP.NAVER_SECRET, 'Client Secret 을 입력하세요']])) return;
  installBuzzTrigger_(); scheduleContinue_('collectBuzz', 1);
  notify_('관심도 첫 수집을 1분 뒤 시작합니다(약 2~5분). 이후 매일 07시대 자동 수집 · 끝나면 화면에 \'관심도\' 탭이 나타납니다.');
}
function menuCollectHoldings() { PropertiesService.getScriptProperties().setProperty('KIS_PDF_FORCE', '1'); scheduleContinue_('collectHoldings', 1); notify_('KIS 구성종목 수집을 1분 뒤 시작합니다(진행·결과는 _log 시트). FunETF 로 반영한 자료(해외 주식 포함)는 KIS 자료(국내 상장 상위 30)로 바뀝니다.'); }   // v34: 메뉴는 강제 수집
/** v34: FunETF 화면에서 누를 즐겨찾기 버튼(북마클릿) — 구글 서버는 FunETF 접속이 막혀 브라우저가 받아 웹앱으로 보냄.
 *  버튼 코드는 '구성종목_버튼' 시트 A3 에 씀(대화상자(HtmlService)는 권한 범위가 늘어 쓰지 않음). v38: A5 = GitHub 예약 작업용 토큰(저장소 시크릿 FUN_IMPORT_TOKEN) */
function menuFunButton() {
  const code = funBookmarklet_(false), ss = ss_();
  let sh = ss.getSheetByName(FUN.SHEET); if (!sh) sh = ss.insertSheet(FUN.SHEET);
  sh.getRange(1, 1, Math.max(sh.getLastRow(), 5), 1).clearContent();
  sh.getRange(1, 1, 5, 1).setValues([
    ['ETF 구성종목 반영 버튼(FunETF — 해외 주식 포함, 수동): 아래 A3 셀 내용을 모두 복사해 브라우저에서 새 북마크를 만들고 URL(주소) 칸에 붙여 넣으세요. 이름은 예: ETF 구성종목 반영'],
    ['사용: www.funetf.co.kr 아무 화면에서 그 북마크를 누르면 오른쪽 아래에 진행 상황이 나오며 10분 안팎 걸립니다. 그동안 그 탭을 닫거나 다른 탭으로 옮기지 마세요(뒤로 가면 브라우저가 속도를 크게 늦춥니다). 화·금 새벽 자동 수집(아래)을 쓰면 버튼은 급할 때만 누르면 됩니다. 이 버튼에는 비밀 값이 들어 있으니 공유하지 마세요.'],
    [code],
    ['(v38) 화·금 새벽 자동 수집(GitHub, PC 꺼져 있어도 됨) 설정 1회: GitHub 저장소 › Settings › Secrets and variables › Actions › New repository secret — Name 칸에 FUN_IMPORT_TOKEN, Secret 칸에 아래 A5 값을 붙여 넣고 저장. 버튼을 새 토큰으로 다시 만들면 이 값도 다시 등록해야 합니다. 공유 금지.'],
    [PropertiesService.getScriptProperties().getProperty(FUN.TOKEN)]]);
  try { sh.setColumnWidth(1, 900); sh.getRange(1, 1, 5, 1).setWrap(true); ss.setActiveSheet(sh); sh.setActiveSelection('A3'); } catch (e) {}   // 화면 정리(실패해도 무관)
  notify_('구성종목_버튼 시트를 열었습니다.\n① 수동 버튼: A3 셀 내용을 복사해 브라우저 새 북마크의 URL 칸에 붙여 넣기 (www.funetf.co.kr 화면에서 누름)\n② 화·금 새벽 자동 수집: A5 값을 GitHub 저장소 시크릿 FUN_IMPORT_TOKEN 으로 등록(A4 안내)');
}
function menuCollectBuzz() { scheduleContinue_('collectBuzz', 1); notify_('관심도 수집을 1분 뒤 시작합니다(결과는 _log 시트).'); }
function menuTestKis() { notify_(testKis().join('\n')); }
function menuTestNaver() { notify_(testNaver().join('\n').slice(0, 1500)); }
/** v29: 메뉴 — 테마 분류 검수표 작성 + 테마 맵 캐시 갱신 */
function menuThemeReview() {
  const r = buildThemeReview();
  notify_('테마 분류 검수표 작성 완료\n기준일 ' + r.date + ' · ' + r.n + '종목 (기타 주식 ' + r.etc + '종목)\n시트: ' + THEME.REVIEW + ' — 분류를 바꾸려면 ' + THEME.SHEET + ' 시트의 키워드를 고친 뒤 이 메뉴를 다시 실행'
    + (r.bad.length ? '\n해석할 수 없는 키워드: ' + r.bad.join(', ') : ''));
}
/** v29: 메뉴 — 기초지수명 채우기 */
function menuFillIndexNames() {
  const r = fillIndexNames();
  notify_('기초지수명 채우기: ' + r.updated + '종목 갱신 · 남은 빈칸 ' + r.left + '종목 (조회 시점 ' + r.dates.join(', ') + ')' + (r.left ? '\n남은 종목은 오래전 상장폐지 종목일 수 있음(종목명으로만 분류)' : ''));
}

function setupSheets() {
  const S = CFG.SHEET;
  sheet_(S.RAW_DAILY, CFG.RAW_HEADER); sheet_(S.RAW_MONTHLY, CFG.RAW_HEADER);
  sheet_(S.MASTER, CFG.MASTER_HEADER);
  sheet_(S.AGG_SNAP_D, CFG.SNAP_HEADER);
  sheet_(S.META, ['기준일자', '시작행', '행수']);
  sheet_(S.INDEX, ['일자', 'KOSPI', 'S&P500', 'NASDAQ100']);
  sheet_(S.INVESTOR, ['기준일자', '운용사', '투자자', '순매수대금']);
  sheet_(S.LOG, ['시각', '수준', '내용']);
  // 종목코드 컬럼은 텍스트 서식(선행 0 보존)
  [S.RAW_DAILY, S.RAW_MONTHLY, S.MASTER].forEach(n => sheet_(n).getRange('B:B').setNumberFormat('@'));
  sheet_(S.MASTER).getRange('A:A').setNumberFormat('@');
  const tl = sheet_(S.TYPE_LEGEND); tl.getRange('A:A').setNumberFormat('@');
  if (tl.getLastColumn() < 12) tl.getRange(1, 12).setValue('확인필요');
  typeF3Col_(tl);   // v26: 유형최종3 열(머리글·메모)
  notify_('시트 준비 완료. 다음: 3. 월말 백필 시작');
}

function installTriggers() {
  clearTriggers_('loadDaily');
  ScriptApp.newTrigger('loadDaily').timeBased().everyDays(1).atHour(8).nearMinute(30).inTimezone(TZ).create();  // 08:30 KST (전영업일분)
  ScriptApp.newTrigger('loadDaily').timeBased().everyDays(1).atHour(19).nearMinute(0).inTimezone(TZ).create();  // 19:00 KST (당일분 게시 시)
  clearTriggers_('nightlyAgg');
  ScriptApp.newTrigger('nightlyAgg').timeBased().everyDays(1).atHour(5).nearMinute(10).inTimezone(TZ).create();  // v23: 05시대 집계 점검·범례 변경 시 전체 재계산
  notify_('매일 08:30 / 19:00 자동 적재 · 05시대 집계 점검 트리거 설치 완료');
}

function stopBackfill() { clearTriggers_('cont_backfillMonthly'); clearTriggers_('cont_backfillDaily'); PropertiesService.getScriptProperties().deleteProperty(PROP.BACKFILL_CURSOR); }

/** API 연결 확인: 최근 영업일 ETF 건수 + 첫 레코드 필드명 */
function testKrx() {
  let d = addDays_(parse_(new Date()), -1), msg = '';
  for (let i = 0; i < 7; i++) {
    if (!isWeekend_(d)) {
      const raw = krxGet_(CFG.KRX.ETF_DAILY, { basDd: fmtKrx_(d) });
      if (raw.length) { msg = fmt_(d) + ': ' + raw.length + '종목\n필드: ' + Object.keys(raw[0]).join(', '); break; }
    }
    d = addDays_(d, -1);
  }
  notify_(msg || '최근 7일 응답 없음 — 키/서비스 승인 확인');
}

/** UI 가 있으면 알림창, 없으면(편집기·트리거 실행) 로그 */
function notify_(msg) {
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { log_(msg); }
}

// ─────────────────────────── README 시트 (v18) ───────────────────────────

const README = {
  SHEET: 'README', VER: 'v53',
  /* [시트명, 구분, 내용·주요 열, 갱신 방식, 사용하는 대시보드 탭] */
  SHEETS: [
    ['README', '안내', '이 시트. 시트별 역할과 대시보드 탭별 원천 설명', '메뉴 [ETF Dashboard] › README 시트 갱신 (코드 변경 시 자동 1회)', '-'],
    ['범례_유형', '사용자 작성 (자동 보강)', '종목코드 · ETF명 · 설정일 · 유형1~4 · 유형최종1 · 유형최종2 · 국내해외 · 신규상장용 · 확인필요 · 유형최종3(v26 자동 계산: 유형최종2, 단 파생형·기타(v53 재간접형·특별자산 추가) 중 신규상장용 채권/금리 → 채권형. 머리글 메모에 설명)', '사용자 관리. 신규 종목은 적재 시 종목명 규칙(v53 기준안 R01~R14)으로 자동 추가 — 확인필요 열: 확인필요(R13 등, 이름만으로 판정 불가 → 확인 후 수정) / 자동 분류(R11 등) / 수기 수정 / 확인 완료 / 공란(사용자 파일). 범례를 고치면 다음 날 05시대 점검(또는 메뉴 집계 재계산)이 월별 집계와 일별 요약을 모두 다시 씀. 유형최종3은 신규 종목 추가·매일 05시대 점검 시 자동 갱신(직접 수정 대신 유형최종2·신규상장용 수정)', '유형최종2: 유형별 NAV(히트맵 포함) · 운용사별 M/S 변동 요인 · 상위 5개사·시장 유형 비중 — 유형별 NAV 합계 기준 / 유형최종3: 상위 ETF(목록 유형, 변천의 유형별 M/S 막대) · 신규상장 ETF(유형별 합계·목록) · 거래대금 목록 — 개별 종목 유형 표시 / 신규상장용: 채권/금리 구분(변천 회색·신규상장 채권/금리 제외)'],
    ['범례_운용사', '사용자 작성 (자동 보강)', '운용사명 · 브랜드 · 약식_한글 · 약식_정식 · 약식_상위 · 운용사명_상위', '사용자 관리. 처음 보는 운용사는 적재 시 자동 추가됨', '전 탭 — 운용사 약식명, 상위 5개사(삼성·미래·KB·한투·신한)/기타 구분과 고유색, 개별 운용사 선택 목록'],
    ['ETF마스터', '자동 적재', '종목코드 · 종목명 · 운용사명 · 브랜드 · 상장일 · 기초시장 · 기초자산 · 출처 · 기초지수(v29: KRX 기초지수명)', '일별 적재 시 신규 종목 추가·기초지수명 갱신. 메뉴 운용사 보정·상장일 보정·기초지수명 채우기로 보완', '전 탭(운용사 매칭) · 신규상장 ETF(상장일) · 유형별 NAV 히트맵(상장일 이후 증감) · 테마 맵(기초지수명으로 테마 분류)'],
    ['범례_테마', '사용자 수정 (v29, 없으면 기본 규칙으로 생성)', '순서 · 구분(상품구조/테마/지역) · 값 · 테마군 · 자산(전체/주식/채권) · 키워드 · 제외 키워드 · 찾는 곳(종목명/종목명·기초지수) · 메모 · 관심도 검색어. 구분별로 순서가 작은 행부터 검사해 처음 맞는 값 적용(키워드 문법은 키워드 머리글 메모)', '사용자 관리. 고친 뒤 메뉴 테마 분류 검수표 실행 → 화면 즉시 반영(야간 점검도 변경 감지)', '테마 맵(테마·상품구조·지역 분류) · 관심도(관심도 검색어)'],
    ['테마_분류검토', '자동 작성 (v29)', '테마군 · 테마 · 상품구조 · 지역 · 자산 · 종목코드 · 종목명 · 기초지수 · 운용사 · NAV(억원) — 최근 영업일 전 종목 분류 결과', '메뉴 테마 분류 검수표 실행 시 다시 작성(직접 수정해도 반영되지 않음 — 범례_테마를 고칠 것)', '-(검수용)'],
    ['구성종목', '자동 수집 (v29·v38) · 버튼 반영 (v34)', 'ETF코드 · ETF명 · 구성종목코드(티커·종목코드) · 구성종목명 · 비중(%) · 평가금액(원) · ISIN · 출처(F = FunETF, K = 한국투자증권) — 최근 수집분만(수집 중에는 구성종목_수집중 시트에 쓰고 끝나면 교체)', '화·금 02시~06시 전 GitHub 예약 작업(v38, FunETF 해외 주식 포함 전체 구성종목 — 1건씩 10초 간격) · FunETF 화면의 즐겨찾기 버튼(수동) · 매주 월요일 07시대 collectHoldings(한국투자증권 Open API, 국내 상장 상위 30 — FunETF 자료가 2주 이내면 건너뜀)', '종목→ETF 찾기'],
    ['범례_종목별칭', '사용자 수정 (v29, 없으면 기본값으로 생성)', '대표 표기 · 검색어(한글·영문·티커·종목코드, 쉼표 구분)', '사용자 관리 — 해외 종목 한/영 표기 등', '종목→ETF 찾기(검색어 확장)'],
    ['관심도', '자동 수집 (v29, 네이버 키 설정 시)', '구분(검색/뉴스/단어) · 대상 · 기간 · 값 — 검색 관심도(ETF 검색 = 100 환산 주간 지수) · 뉴스 기사 수(최근 7일·이전 7일) · ETF 뉴스 제목 단어 빈도', '매일 07시대 collectBuzz (NAVER API HUB 검색어 트렌드·뉴스 검색) · 메뉴 관심도 수집', '관심도'],
    ['raw_일별', '자동 적재', '2026-01-02 이후 매 영업일 전 종목: 기준일자 · 종목코드 · 종목명 · 자산운용사 · 순자산총액 · 거래대금 · 해당연도거래대금계 · 해당월거래대금계 · (v42) 1좌당NAV · 상장좌수', '매일 08:30/19:00 loadDaily (KRX Open API ETF 일별매매정보, 전 영업일분). v42 이전 행의 1좌당NAV·상장좌수는 메뉴 설정액 자료 보충(1회)으로 채움', '거래대금(누적 차분) · 일별 기준일 선택 시 상위 ETF · 유형별 NAV 히트맵 · 신규상장 ETF의 NAV / raw_월말·agg_* 의 원천'],
    ['raw_월말', '자동 적재', '2021-01 이후 월별 마지막 영업일 전 종목 스냅샷(당월은 최근 영업일). 열 구성은 raw_일별과 같음(2025년 이전 거래대금 누적 열은 공란)', '월말 백필(과거) · 일별 적재 시 해당 월 스냅샷 교체', '월말 기준일 선택 시 상위 ETF · 유형별 NAV 히트맵 · 신규상장 ETF의 NAV / 집계(agg_*) 원천'],
    ['_index', '시스템', 'raw_일별의 기준일자별 시작행 · 행수', '일별 적재 시 1행 추가', '전 탭 — 선택 가능한 일별 기준일 목록, raw_일별 블록 빠른 조회'],
    ['지수', '자동 적재', '일자 · KOSPI · S&P500 · NASDAQ100 (Yahoo Finance 일별 종가)', '일별 적재 뒤 최근 구간 갱신 · 메뉴 지수 백필', 'ETF 시장 개관(지수 비교) — agg_시장월별을 거쳐 사용'],
    ['agg_시장월별', '자동 집계', '월 · 기준일자 · 총NAV · 종목수 · KOSPI · S&P500 · NASDAQ100', '적재 후 바뀐 월만 갱신(이 시트를 마지막에 씀 = 완료 표식) · 범례 변경 시 전체 재계산', 'ETF 시장 개관 · 전 탭의 월말 기준일 목록·기본 기준일(전월말)·전월말/전년말 비교 기준일'],
    ['agg_운용사월별', '자동 집계', '월 · 운용사 · 상위구분 · NAV · 종목수', '적재 후 바뀐 월만 갱신 · 범례 변경 시 전체 재계산', '운용사별 NAV(월별 M/S 추이)'],
    ['agg_유형월별', '자동 집계', '월 · 유형최종1 · 유형최종2 · 국내해외 · NAV · 종목수', '적재 후 바뀐 월만 갱신 · 범례 변경 시 전체 재계산', '유형별 NAV(월별 유형 추이)'],
    ['agg_운용사유형월별', '자동 집계', '월 · 운용사 · 상위구분 · 유형최종2 · NAV', '적재 후 바뀐 월만 갱신 · 범례 변경 시 전체 재계산', '현재 대시보드 직접 사용 없음(분석용 보관)'],
    ['agg_상위ETF월별', '자동 집계', '월 · 순위 · 종목코드 · 종목명 · 운용사 · 상위구분 · NAV (월별 상위 50)', '적재 후 바뀐 월만 갱신 · 범례 변경 시 전체 재계산', '상위 ETF(NAV 상위 20 변천 · 상위 20 내 운용사별·유형별 M/S 막대)'],
    ['agg_월말요약', '자동 집계', '기준일자 · 운용사 · 상위구분 · 유형최종2 · 국내해외 · NAV · 종목수 (월말 스냅샷별)', '적재 후 바뀐 월만 갱신 · 범례 변경 시 전체 재계산', '월말 기준일 선택 시 운용사별 NAV · 유형별 NAV · 상위 5개사·시장 유형 비중'],
    ['agg_일별요약', '자동 적재', 'agg_월말요약과 같은 구성의 일별 요약(적재일마다 추가)', '일별 적재 시 추가 · 메뉴 일별 요약 재작성', '일별 기준일 선택 시 운용사별 NAV · 유형별 NAV · 상위 5개사·시장 유형 비중'],
    ['agg_설정액월별', '자동 집계 (v42)', '월 · 종목코드 · 종목명 · 운용사 · 설정액(원, 자금 유출입) · 평가증감(원) · 기말NAV(원) · 산출(D = 일별 합, M = 월말 두 시점 근사) — ETF × 월. 설정액 = NAV 증감 중 좌수 변화분(내재 좌수 = 순자산총액 ÷ 1좌당 NAV), 평가증감 = 나머지(가격 변동·분배). 신규상장 = 첫 순자산 전액 설정, 상장폐지 = 직전 순자산 전액 해지, 분할·병합은 배수 보정', '일별 적재 뒤 마지막 반영일 이후 월만 다시 계산 · 05시대 점검 · 메뉴 설정액 다시 계산(전체)', '운용사별 NAV·유형별 NAV의 NAV 증감 요인(설정 상위·해지 상위 ETF)'],
    ['agg_설정액요약', '자동 집계 (v42)', '월 · 운용사 · 상위구분 · 유형최종2 · 국내해외 · 설정액 · 평가증감 · 기말NAV · 종목수 · 산출', 'agg_설정액월별을 쓸 때마다 다시 작성 · 범례 변경 시 전체 집계 뒤 다시 작성', '운용사별 NAV·유형별 NAV의 NAV 증감 요인(월별 막대·표) · 요약(자금 유출입)'],
    ['투자자별순매수', '선택 기능(미사용)', '기준일자 · 운용사 · 투자자 · 순매수대금', 'Config.gs KRX_WEB.INVESTOR_ENABLED=true 일 때만 적재(현재 false)', '현재 사용 없음'],
    ['_log', '시스템', '시각 · 수준(INFO/WARN/ERROR) · 내용 — 적재·보정·집계 실행 기록', '실행 시 자동 추가(3,000행 초과 시 오래된 1,000행 삭제)', '-(점검용)']
  ],
  /* [탭, 화면 구성, API(action), 원천 시트] */
  TABS: [
    ['공통(머리글·기준일 선택)', '최종 적재일 · 적재 상태(미게시 사유 등) · 기준일/연도/구간 선택 · 첫 화면 묶음(meta + 기본 기준일 탭 자료 중 캐시에 있는 것, Apps Script 화면은 페이지에 포함) · (v41) 기준 표시(지난 달 = \'n월 말 기준\' 월말 확정치 · 거래대금 기간 · 구성종목 기준일과 갱신 지연) · 탭 머리(결론 줄·지표 카드, 두 화면 같은 내용) · 섹션 바로가기 · 긴 표는 앞 20행 + 전체 보기', 'boot · meta', 'agg_시장월별 · _index · 범례_운용사 · 스크립트 속성(최종 적재일·적재 상태) · 응답 캐시'],
    ['요약', '(v41) 결론 한 줄 · 지표 4개 · 핵심 요약 표(순위·격차, M/S 변동 요인(v26: 유형별 M/S 기여 상위 유형, v27: 반대 방향 0.1%p 이상이면 상쇄 요인), 시장 유형 이동, 한투 유형 구성, 신규상장) · 상위 5개사 NAV·M/S · 한투 유형 구성 vs 시장 · 한투 신규상장', 'byMgr · overview · byType · topEtf · newListings · shares', '각 탭과 같음(조회 6건 결합)'],
    ['시장 (ETF 시장, v49 이전 이름 개관)', '연도별 총 NAV · 당해 월별 NAV · 지수 대비 연초 이후 증감 · 요약 카드(총 NAV·전월 대비·종목 수·지수별 연초·전월 대비)', 'overview', 'agg_시장월별(지수는 지수 시트에서 집계 시 반영)'],
    ['운용사별 NAV', '상위 5개사+기타 NAV·M/S·전월말/비교 기준 대비 증감 · (v43) 운용사별 설정액(위 = 연초 이후 누적 선 — 선택 운용사 강조·기본 한투, 아래 = 선택 운용사 월별 막대, 지표 설정액/NAV 증감·연도 선택, 운용사별 표(연도 누적·기준월), 설정 상위·해지 상위 ETF) · M/S 변동 요인(v26: 유형별 M/S 기여 = (운용사 증감액 − 시장 증감액 × 비교 기준 M/S) ÷ 기준일 시장 NAV, 합계 = M/S 변동) · 월별 M/S 추이 · (v39, 맨 아래) NAV 상위 20 변천(월별)과 상위 20 내 운용사별·유형별 M/S 막대', 'byMgr · race · flows · flowTop', 'agg_일별요약 또는 agg_월말요약(기준일·전월말·전년말) · agg_운용사월별 · agg_시장월별 / flows: agg_설정액요약 / flowTop: agg_설정액월별 · 범례_유형 / race: agg_상위ETF월별 · 범례_유형(유형최종3·채권/금리 구분)'],
    ['M/S 변동 분석 (v55)', '비교 기준 → 기준일. ① 운용사별 NAV 증감 = 설정액 + 평가 증감, M/S 변동 = 자금 효과 + 평가 효과 ② 상품군(대표지수·신규상장·금리·단기자금형·코스닥150·그 외, 종목명 규칙)별 시장 NAV·비중·설정액과 운용사별 자기 몫 대비 기여(합 = M/S 변동) ③ 운용사 선택 → NAV 증감 상위 5·10 + 나머지 + 합계, M/S 기여 하위(끌어내린 종목). 분배금은 평가 증감에 포함(분배금을 설정액에서 빼는 자료와 다름)', 'flowMs', 'agg_설정액월별((비교 기준 월, 기준일 월] 합 — 당월 중간 일자는 raw_일별로 기준일까지 계산) · raw_일별 또는 raw_월말(기준일·비교 기준 NAV) · ETF마스터(상장일) · 범례_유형 · 범례_운용사'],
    ['유형별 NAV', '유형별·국내해외 NAV와 비중 · (v51) 유형별 종합표(열 = 전체·유형·국내/해외, 위 = 시장 잔고·증감·비중, 아래 = 운용사별 M/S — 1~5위 + 기타 소계, 누르면 개별 운용사) · (v43) 유형별 설정액(위 = 유형별 연초 이후 누적 선 — 선택 유형 강조, 아래 = 선택 유형 월별 막대, 운용사·지표·연도 선택, 유형별 표) · 유형별 ETF 히트맵(유형별 띠 > 운용사 > 종목, v50 기본 접힘)', 'byType · treemap · flows', 'byType: agg_일별요약/agg_월말요약 · agg_유형월별 / flows: agg_설정액요약 / treemap: raw_일별 또는 raw_월말(기준일·전년말) · ETF마스터 · 범례_유형 · 범례_운용사'],
    ['상위 5개사 (상위 5개사·시장 유형 비중)', '시장 전체 · 상위 5개사 · 선택 운용사의 유형별 비중 · (v41) 요약 카드(총 NAV·최대 유형·시장 대비 과대·과소)', 'shares', 'agg_일별요약 또는 agg_월말요약 · 범례_운용사(선택 목록)'],
    ['ETF 상세', '(v39, 이전 상위 ETF) 상단 범위 버튼(전체·상위 50개·상위 100개) → 카드 요약(범위 합계·운용사별 종목 수·NAV·범위 내 비중) · NAV 막대(범위만큼, 전체는 상위 100개까지) · 운용사별 요약·종목 목록', 'topEtf(n = 50·100·all)', 'raw_일별 또는 raw_월말(기준일) · 범례_유형 · 범례_운용사 · ETF마스터'],
    ['신규상장 (신규상장 ETF)', '연도별 신규상장 종목수·NAV · 운용사별·유형별 합계 · 종목 목록', 'newListings', 'ETF마스터(상장일) · 범례_유형(설정일·신규상장용 구분·유형최종3) · raw_일별 또는 raw_월말(기준일 NAV) · 범례_운용사'],
    ['거래대금', '구간(from~to, v41 기본 = 그해 첫 영업일 ~ 최근 영업일) 거래대금 상위 50 · 운용사별 합계', 'turnover', 'raw_일별(해당연도거래대금계 차분) · _index · 범례_유형(유형최종3) · 범례_운용사'],
    ['테마 맵 (v29)', '테마(또는 상품구조)별 NAV·증감·1위 운용사·한투 점유율 · 사분면(증감액 × 상대 점유율(v48, 한투 ÷ 최대 경쟁사, 1배 이상 = 한투 1위)) · 테마 상세(운용사별 2행 막대·종목 목록) · 보기·자산·지역·레버리지 제외 선택', 'theme', 'raw_일별 또는 raw_월말(기준일·비교 기준일) · 범례_테마 · ETF마스터(기초지수·상장일) · 범례_유형(채권·금리 구분·국내해외) · 범례_운용사'],
    ['종목→ETF 찾기 (v29, 수집 후 표시)', '종목명·코드·별칭으로 그 종목을 담은 ETF 목록(비중·보유 평가액) · 많이 담긴 종목', 'holders', '구성종목 · 범례_종목별칭 · raw_일별(최근 영업일 NAV) · 범례_운용사'],
    ['관심도 (베타) (v29, 수집 후 표시)', '테마별 검색 관심도(주간)·뉴스 기사 수 변화(v49 보정 변화율 — 작은 값 과장 완화) · 테마 맵 NAV 증감과 비교 · ETF 뉴스 새 단어(v49 제목 100건당 비교)', 'buzz (+ theme)', '관심도 · 범례_테마(관심도 검색어·키워드)']
  ],
  FLOW: [
    '적재: KRX Open API(ETF 일별매매정보) → raw_일별 · _index · agg_일별요약 → raw_월말(해당 월 스냅샷) → 지수 갱신 → 집계 갱신(스냅샷 일자·지수가 agg_시장월별과 다른 월만 agg_* 6개 시트의 해당 월 행 교체, agg_시장월별을 마지막에 씀)',
    '일정: 매일 08:30 · 19:00 자동 실행. D일분은 KRX가 다음 영업일 오전에 게시하므로 보통 다음 날 08:30 실행에서 적재됨. 휴장일(Config.gs KRX_HOLIDAYS)은 건너뜀',
    '점검·복구: 모든 적재 실행(새 자료가 없어도)이 raw_월말 스냅샷 일자·지수와 agg_시장월별을 비교해 어긋난 월을 다시 집계 → 실행이 시간 초과로 끊겨도 감시 재시도(12분 뒤)·다음 실행에서 자동 복구. 매일 05시대 점검: 범례(범례_유형·범례_운용사·ETF마스터)가 바뀌었으면 전체 재계산(약 3분 단위 분할 실행)',
    '화면·캐시: 두 화면(Apps Script 웹앱, Vercel)은 같은 API를 사용. 응답 캐시(6시간) — 기준일 조회는 그 기준일 이하 월의 자료가 바뀔 때만, meta·변천은 적재·집계마다 새로 계산. 큰 응답(히트맵·변천)은 압축 저장. 5시간마다(밤낮 없이) 예열해 캐시 보존 기간을 연장 → 만료로 느려지는 시간대 없음. 범례·마스터 수정은 05시대 야간 점검에서 반영(즉시 반영: 메뉴 집계 재계산)',
    '수동 작업: 시트 메뉴 [ETF Dashboard] — 오늘분 수동 적재 · 집계 재계산 · 운용사/상장일 보정 · NAV 0 일자 보정 · 일별 요약 재작성 · 시트 빈 열 정리 · README 시트 갱신 · 범례_유형 유형최종3 갱신 · (v29) 테마 분류 검수표 · 기초지수명 채우기 · KIS/네이버 키 설정·연결 테스트·지금 수집 · (v42) 설정액 자료 보충(1회) · 설정액 다시 계산',
    '외부 API 키(v29): KRX·한국투자증권·네이버 키는 메뉴로 직접 입력(스크립트 속성에만 저장, 시트·화면에 표시하지 않음). 종목→ETF 찾기·관심도 탭은 첫 수집이 끝난 뒤에만 화면에 나타남',
    'FunETF 자동 수집(v38·v41): 화·금 01:40 전후 Apps Script 트리거가 GitHub 실행을 호출(메뉴 \'FunETF 자동 수집 시작 신호(GitHub 토큰) 설정\' — 토큰은 사용자가 직접 입력) → GitHub 서버가 02:00 부터 ETF 1건씩·10초 간격으로 받아 웹앱에 반영, 05:50 이후 새 요청 없음. GitHub 자체 예약은 예비(같은 기준일이면 건너뜀)',
    '설정액(v42): NAV 증감 = 설정액(자금 유출입) + 평가 증감. 2026년 이후는 영업일마다 (내재 좌수 변화 × 전일 1좌당 NAV = 설정·해지 기준가)를 더한 값(분배금은 평가 증감에 포함), 2021~2025년은 월말 두 시점 근사(좌수 변화 × 두 시점 평균 1좌당 NAV). 일별 적재 뒤 마지막 반영일 이후 월만 다시 계산 → agg_설정액월별 · agg_설정액요약',
    '주의: 범례_유형·범례_운용사는 사용자 작성 시트이므로 열 순서를 바꾸지 말 것. raw_* · agg_* · _index 는 자동 생성 시트이므로 직접 수정하지 말 것'
  ]
};

/** README 시트 작성(맨 앞). 흰 바탕·검은 글자·선만 사용. 각 시트의 현재 행 수를 함께 기록하고, 목록에 없는 시트는 '설명 없음'으로 표시 */
function writeReadme() {
  const ss = ss_(), R = README, W = 7;
  let sh = ss.getSheetByName(R.SHEET);
  if (!sh) sh = ss.insertSheet(R.SHEET, 0);
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
  sh.clear(); sh.setFrozenRows(0);
  const known = {};
  R.SHEETS.forEach(x => known[x[0]] = x);
  const names = R.SHEETS.map(x => x[0]).concat(ss.getSheets().map(s => s.getName()).filter(n => !known[n]));
  const sheetRows = names.map((n, i) => {
    const s = ss.getSheetByName(n), k = known[n] || [n, '기타', '설명 없음(사용자 추가 시트로 추정)', '-', '-'];
    return [i + 1, n, k[1], k[2], k[3], k[4], s ? (n === R.SHEET ? '-' : Math.max(0, s.getLastRow() - 1)) : '(없음)'];
  });
  const tabRows = R.TABS.map((x, i) => [i + 1, x[0], x[2], x[1], x[3], '', '']);
  const flowRows = R.FLOW.map((x, i) => [i + 1, x, '', '', '', '', '']);
  const pad = a => a.concat(Array(W - a.length).fill(''));
  const now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
  const grid = [
    pad(['ETF Dashboard — 시트 안내 (README)']),
    pad(['작성 ' + now + ' · 최종 적재 ' + (PropertiesService.getScriptProperties().getProperty(PROP.LAST_DAILY) || '-') + ' · 행 수는 작성 시점 기준(머리글 제외)']),
    pad([]),
    pad(['1. 시트별 역할'])];
  const t1 = grid.length + 1;
  grid.push(['순번', '시트명', '구분', '내용 · 주요 열', '갱신 방식', '사용하는 대시보드 탭', '행 수']);
  sheetRows.forEach(x => grid.push(x));
  grid.push(pad([]), pad(['2. 대시보드 탭별 원천']));
  const t2 = grid.length + 1;
  grid.push(['순번', '탭', 'API(action)', '화면 구성', '원천 시트', '', '']);
  tabRows.forEach(x => grid.push(x));
  grid.push(pad([]), pad(['3. 데이터 흐름 · 운영']));
  const t3 = grid.length + 1;
  flowRows.forEach(x => grid.push(x));
  const n = grid.length;
  if (sh.getMaxRows() < n) sh.insertRowsAfter(sh.getMaxRows(), n - sh.getMaxRows());
  if (sh.getMaxColumns() < W) sh.insertColumnsAfter(sh.getMaxColumns(), W - sh.getMaxColumns());
  sh.getRange(1, 1, n, W).setValues(grid);
  // 서식: 흰 바탕·검은 글자·선만 (음영·색 없음)
  sh.getRange(1, 1, n, W).setFontColor('#000000').setBackground(null).setVerticalAlignment('top').setWrap(true).setFontSize(10);
  sh.getRange(1, 1).setFontSize(14).setFontWeight('bold');
  [t1 - 1, t2 - 1, t3 - 1].forEach(x => sh.getRange(x, 1).setFontSize(11).setFontWeight('bold'));
  const line = (row, rowsN) => sh.getRange(row, 1, rowsN, W).setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(t2, 5, tabRows.length + 1, 3).mergeAcross();
  sh.getRange(t3, 2, flowRows.length, 6).mergeAcross();
  line(t1, sheetRows.length + 1); line(t2, tabRows.length + 1); line(t3, flowRows.length);
  [t1, t2].forEach(x => sh.getRange(x, 1, 1, W).setFontWeight('bold').setHorizontalAlignment('center'));
  [[t1, sheetRows.length], [t2, tabRows.length], [t3, flowRows.length]].forEach(x => sh.getRange(x[0], 1, x[1] + 1, 1).setHorizontalAlignment('center'));
  sh.getRange(t1 + 1, 7, sheetRows.length, 1).setHorizontalAlignment('right').setNumberFormat('#,##0');
  [48, 150, 130, 360, 260, 340, 70].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  if (sh.getMaxColumns() > W) sh.deleteColumns(W + 1, sh.getMaxColumns() - W);
  if (sh.getMaxRows() > n + 2) sh.deleteRows(n + 3, sh.getMaxRows() - n - 2);
  sh.setHiddenGridlines(true);
  ss.setActiveSheet(sh); ss.moveActiveSheet(1);
  PropertiesService.getScriptProperties().setProperty(PROP.README_VER, R.VER);
  log_('README 시트 갱신 (' + sheetRows.length + '개 시트, ' + tabRows.length + '개 탭)');
}

// ─────────────────────────── v53: 범례_유형 정비(2026-11-02 사용자 Q&A 결정) ───────────────────────────
/** 열 이름: T1~T4 유형1~4 · F1 유형최종1 · F2 유형최종2 · DOM 국내해외 · NEW 신규상장용 · CHECK 확인필요
 *  Q1·Q2 TIGER 달러선물 레버리지·인버스2X·일본엔선물 → 해외 / Q3 KODEX 국채선물10년인버스 → 주식 등(레버리지·인버스 원칙) / Q4 KODEX SOFR → 채권/금리
 *  Q5 국채 커버드콜 → 채권/금리 / Q6 금·은·원자재 → 해외(KRX금현물 포함) / Q7 #N/A 2건 → 주식 등 / Q8 PLUS 은채권혼합 유형1 → 혼합채권형
 *  Q11 만기매칭 채권 3종 → 채권형 / Q12 456100 → 해외 / Q13 9월 상장 13종 → 사용자 파일 값(확인필요 해제)
 *  Q14·Q15 10월 상장 14종 확정(FOCUS 스페이스X밸류체인 → 해외주식형) / 0254C0 수기 수정 값을 같은 형식으로 정리 */
const LEGEND_FIX_53 = {
  "261110": {"DOM": "해외"},
  "261120": {"DOM": "해외"},
  "292560": {"DOM": "해외"},
  "0189B0": {"DOM": "해외"},
  "0184N0": {"DOM": "해외", "T1": "혼합채권형"},
  "411060": {"DOM": "해외"},
  "0072R0": {"DOM": "해외"},
  "176950": {"NEW": "주식 등"},
  "455030": {"NEW": "채권/금리"},
  "472830": {"NEW": "채권/금리"},
  "473330": {"NEW": "채권/금리"},
  "394350": {"NEW": "주식 등"},
  "426330": {"NEW": "주식 등"},
  "447780": {"T1": "채권형", "T2": "채권형", "T3": "채권형", "T4": "채권", "F1": "채권형", "F2": "채권형", "DOM": "국내", "NEW": "채권/금리", "CHECK": "수기 수정"},
  "470260": {"T1": "채권형", "T2": "채권형", "T3": "채권형", "T4": "채권", "F1": "채권형", "F2": "채권형", "DOM": "국내", "NEW": "채권/금리", "CHECK": "수기 수정"},
  "494900": {"T1": "채권형", "T2": "채권형", "T3": "채권형", "T4": "채권", "F1": "채권형", "F2": "채권형", "DOM": "국내", "NEW": "채권/금리", "CHECK": "수기 수정"},
  "456100": {"DOM": "해외", "CHECK": "수기 수정"},
  "0234N0": {"T1": "국내주식형", "T2": "국내주식형", "T3": "주식형", "T4": " - 국내주식형", "F1": "주식형", "F2": "국내주식형", "DOM": "국내", "NEW": "주식 등", "CHECK": ""},
  "0232A0": {"T1": "채권형", "T2": "채권형", "T3": "채권형", "T4": "채권", "F1": "채권형", "F2": "채권형", "DOM": "국내", "NEW": "채권/금리", "CHECK": ""},
  "0233N0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": ""},
  "0229F0": {"T1": "국내주식형", "T2": "국내주식형", "T3": "주식형", "T4": " - 국내주식형", "F1": "주식형", "F2": "국내주식형", "DOM": "국내", "NEW": "주식 등", "CHECK": ""},
  "0238P0": {"T1": "혼합채권형", "T2": "혼합채권형", "T3": "혼합채권형", "T4": "혼합형", "F1": "기타", "F2": "혼합채권형", "DOM": "해외", "NEW": "주식 등", "CHECK": ""},
  "0227L0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": ""},
  "0238F0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": ""},
  "0239Z0": {"T1": "국내주식형", "T2": "국내주식형", "T3": "주식형", "T4": " - 국내주식형", "F1": "주식형", "F2": "국내주식형", "DOM": "국내", "NEW": "주식 등", "CHECK": ""},
  "0239Y0": {"T1": "국내주식형", "T2": "국내주식형", "T3": "주식형", "T4": " - 국내주식형", "F1": "주식형", "F2": "국내주식형", "DOM": "국내", "NEW": "주식 등", "CHECK": ""},
  "0238C0": {"T1": "혼합채권형", "T2": "혼합채권형", "T3": "혼합채권형", "T4": "혼합형", "F1": "기타", "F2": "혼합채권형", "DOM": "해외", "NEW": "주식 등", "CHECK": ""},
  "0240J0": {"T1": "국내주식형", "T2": "국내주식형", "T3": "주식형", "T4": " - 국내주식형", "F1": "주식형", "F2": "국내주식형", "DOM": "국내", "NEW": "주식 등", "CHECK": ""},
  "0241R0": {"T1": "국내주식형", "T2": "국내주식형", "T3": "주식형", "T4": " - 국내주식형", "F1": "주식형", "F2": "국내주식형", "DOM": "국내", "NEW": "주식 등", "CHECK": ""},
  "0242S0": {"T1": "국내주식형", "T2": "국내주식형", "T3": "주식형", "T4": " - 국내주식형", "F1": "주식형", "F2": "국내주식형", "DOM": "국내", "NEW": "주식 등", "CHECK": ""},
  "0246X0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0254W0": {"T1": "채권형", "T2": "채권형", "T3": "채권형", "T4": "채권", "F1": "채권형", "F2": "채권형", "DOM": "국내", "NEW": "채권/금리", "CHECK": "확인 완료"},
  "0243M0": {"T1": "국내주식형", "T2": "국내주식형", "T3": "주식형", "T4": " - 국내주식형", "F1": "주식형", "F2": "국내주식형", "DOM": "국내", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0247S0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0241D0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0256C0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0252V0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0254S0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0254H0": {"T1": "국내주식형", "T2": "국내주식형", "T3": "주식형", "T4": " - 국내주식형", "F1": "주식형", "F2": "국내주식형", "DOM": "국내", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0255E0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0236J0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0258B0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0255D0": {"T1": "해외주식형", "T2": "해외주식형", "T3": "주식형", "T4": " - 해외주식형", "F1": "주식형", "F2": "해외주식형", "DOM": "해외", "NEW": "주식 등", "CHECK": "수기 수정"},
  "0252P0": {"T1": "혼합채권형", "T2": "혼합채권형", "T3": "혼합채권형", "T4": "혼합형", "F1": "기타", "F2": "혼합채권형", "DOM": "국내", "NEW": "주식 등", "CHECK": "확인 완료"},
  "0254C0": {"T1": "채권형", "T2": "채권형", "T3": "채권형", "T4": "채권", "F1": "채권형", "F2": "채권형", "DOM": "국내", "NEW": "채권/금리", "CHECK": "수기 수정"}
};
/** 1회 실행(편집기): LEGEND_FIX_53 + 이름이 금·은·원자재인 행의 국내해외 → 해외. 같은 값이면 건너뜀(다시 실행해도 결과 같음) */
function applyLegendFix53() {
  const sh = sheet_(CFG.SHEET.TYPE_LEGEND), C = CFG.TYPE_COL, lr = sh.getLastRow();
  const vals = sh.getRange(2, 1, lr - 1, C.CHECK + 1).getValues(), pos = {};
  vals.forEach((r, i) => { const c = padCode_(r[C.CODE]); if (c && pos[c] === undefined) pos[c] = i; });
  const fix = JSON.parse(JSON.stringify(LEGEND_FIX_53));
  vals.forEach(r => { const c = padCode_(r[C.CODE]); if (c && TYPE_RULE_.COMMODITY.test(String(r[C.NAME])) && String(r[C.DOM]).trim() !== '해외') (fix[c] = fix[c] || {}).DOM = '해외'; });
  const out = [], miss = [];
  Object.keys(fix).forEach(code => {
    const i = pos[code]; if (i === undefined) { miss.push(code); return; }
    Object.keys(fix[code]).forEach(k => {
      const col = C[k], old = vals[i][col], nv = fix[code][k];
      if (String(old) !== String(nv)) { sh.getRange(i + 2, col + 1).setValue(nv); out.push(code + ' ' + vals[i][C.NAME] + ' ' + k + ': ' + old + ' → ' + nv); }
    });
  });
  const n = syncTypeF3_();
  log_('v53 범례_유형 반영: ' + out.length + '칸 · ' + Object.keys(fix).length + '종목' + (miss.length ? ' · 시트에 없는 종목 ' + miss.join(',') : '') + ' · 유형최종3 ' + n + '행');
  for (let i = 0; i < out.length; i += 40) console.log(out.slice(i, i + 40).join('\n'));
  return { cells: out.length, codes: Object.keys(fix).length, miss: miss };
}
/** 읽기 전용(편집기): 확인필요 행(과거 자동 추가분)을 v53 규칙으로 다시 판정해 유형최종2·국내해외·신규상장용이 다른 행 목록 → Q&A(A16) */
function reviewLegend53() {
  const sh = sheet_(CFG.SHEET.TYPE_LEGEND), C = CFG.TYPE_COL, lr = sh.getLastRow();
  const vals = sh.getRange(2, 1, lr - 1, C.CHECK + 1).getValues();
  const rows = vals.filter(r => String(r[C.CHECK]).trim() === '확인필요');
  const diff = rows.map(r => { const t = inferType_(r[C.NAME]), cur = [r[C.F2], r[C.DOM], r[C.NEW]].map(x => String(x).trim()), nw = [t.f2, t.dom, t.neu];
    return cur.join('/') === nw.join('/') ? null : [padCode_(r[C.CODE]), String(r[C.NAME]).trim(), cur.join('/'), nw.join('/'), t.rule + t.conf].join(' | '); }).filter(Boolean);
  console.log('REVIEW 확인필요 ' + rows.length + '행 · 다름 ' + diff.length + '행');
  for (let i = 0; i < diff.length; i += 30) console.log('REVIEW\n' + diff.slice(i, i + 30).join('\n'));
  return { rows: rows.length, diff: diff.length };
}

// ─────────────────────────── v53 후속: 과거 자동 추가분(확인필요 행) 정리 — 2026-11-02 Q&A A19~A24 ───────────────────────────
/** A19 국채선물 인버스·2X 8종 → 신규상장용 주식 등(레버리지·인버스 원칙) / A20 해외 기초 4종 → 해외 / A22 ARIRANG TDF 3종 → 기타(재간접형)·해외
 *  A21(315480·467540)·A23(319870) → 지금 값 유지(상장폐지, NAV 원자료 재확인 후 사용자 결정), 확인 완료 / A24 나머지(새 규칙과 같은 행) → '확인 완료' */
const TDF_53B_ = { T1: '재간접형', T2: '재간접형', T3: '재간접형', T4: '기타', F1: '기타', F2: '기타', DOM: '해외', NEW: '주식 등', CHECK: '수기 수정' };
const LEGEND_FIX_53B = {
  '342600': { NEW: '주식 등', CHECK: '수기 수정' }, '342620': { NEW: '주식 등', CHECK: '수기 수정' }, '267500': { NEW: '주식 등', CHECK: '수기 수정' },
  '299070': { NEW: '주식 등', CHECK: '수기 수정' }, '299080': { NEW: '주식 등', CHECK: '수기 수정' }, '302180': { NEW: '주식 등', CHECK: '수기 수정' },
  '302170': { NEW: '주식 등', CHECK: '수기 수정' }, '397410': { NEW: '주식 등', CHECK: '수기 수정' },
  '342140': { DOM: '해외', CHECK: '수기 수정' }, '291660': { DOM: '해외', CHECK: '수기 수정' }, '139310': { DOM: '해외', CHECK: '수기 수정' }, '469580': { DOM: '해외', CHECK: '수기 수정' },
  '433850': TDF_53B_, '433860': TDF_53B_, '433870': TDF_53B_,
  '315480': { CHECK: '확인 완료' }, '467540': { CHECK: '확인 완료' }, '319870': { CHECK: '확인 완료' }
};
function applyLegendFix53b() {
  const sh = sheet_(CFG.SHEET.TYPE_LEGEND), C = CFG.TYPE_COL, lr = sh.getLastRow();
  const vals = sh.getRange(2, 1, lr - 1, C.CHECK + 1).getValues(), pos = {};
  vals.forEach((r, i) => { const c = padCode_(r[C.CODE]); if (c && pos[c] === undefined) pos[c] = i; });
  const out = [], miss = [], set = (i, k, nv, code) => { const col = C[k], old = vals[i][col]; if (String(old) !== String(nv)) { sh.getRange(i + 2, col + 1).setValue(nv); vals[i][col] = nv; out.push(code + ' ' + vals[i][C.NAME] + ' ' + k + ': ' + old + ' → ' + nv); } };
  Object.keys(LEGEND_FIX_53B).forEach(code => { const i = pos[code]; if (i === undefined) { miss.push(code); return; } Object.keys(LEGEND_FIX_53B[code]).forEach(k => set(i, k, LEGEND_FIX_53B[code][k], code)); });
  // A24: 남은 '확인필요' 행 중 새 규칙과 유형최종2·국내해외·신규상장용이 같은 행 → '확인 완료' (다른 행은 그대로 두고 목록 보고)
  let done = 0; const left = [];
  vals.forEach((r, i) => {
    if (String(r[C.CHECK]).trim() !== '확인필요') return;
    const code = padCode_(r[C.CODE]);
    const t = inferType_(r[C.NAME]), same = [r[C.F2], r[C.DOM], r[C.NEW]].map(x => String(x).trim()).join('/') === [t.f2, t.dom, t.neu].join('/');
    if (same) { sh.getRange(i + 2, C.CHECK + 1).setValue('확인 완료'); vals[i][C.CHECK] = '확인 완료'; done++; } else left.push(code);
  });
  const n = syncTypeF3_();
  log_('v53 후속 범례_유형 반영: ' + out.length + '칸 · ' + Object.keys(LEGEND_FIX_53B).length + '종목 · 확인 완료 ' + done + '행 · 확인필요 남음 ' + left.join(',') + (miss.length ? ' · 시트에 없는 종목 ' + miss.join(',') : '') + ' · 유형최종3 ' + n + '행');
  for (let i = 0; i < out.length; i += 40) console.log(out.slice(i, i + 40).join('\n'));
  return { cells: out.length, codes: Object.keys(LEGEND_FIX_53B).length, done: done, left: left, miss: miss };
}
/** 읽기 전용(편집기): A21 'NAV 다시 확인' — raw_월말·raw_일별 원자료(순자산총액·1좌당 NAV·상장좌수)와 검산(좌수 × 1좌당 NAV) */
const NAV_CHECK_53 = ['315480', '467540', '319870'];
function navCheck53() {
  const out = {}; NAV_CHECK_53.forEach(c => out[c] = []);
  const shM = sheet_(CFG.SHEET.RAW_MONTHLY, CFG.RAW_HEADER), lm = shM.getLastRow();
  if (lm >= 2) shM.getRange(2, 1, lm - 1, CFG.RAW_HEADER.length).getValues().forEach(v => { const r = rowToRec_(v); if (out[r.code]) out[r.code].push(['M', r.date, r.name, r.nav, r.ps, r.sh]); });
  // 일별(2026~): 종목코드 열만 읽어 등장 행이 있으면 그 행만 읽음
  const shD = sheet_(CFG.SHEET.RAW_DAILY, CFG.RAW_HEADER), ld = shD.getLastRow();
  if (ld >= 2) shD.getRange(2, 2, ld - 1, 1).getValues().forEach((v, i) => { if (out[padCode_(v[0])]) { const r = rowToRec_(shD.getRange(i + 2, 1, 1, CFG.RAW_HEADER.length).getValues()[0]); out[r.code].push(['D', r.date, r.name, r.nav, r.ps, r.sh]); } });
  const E = v => (v / 1e8).toFixed(1);
  NAV_CHECK_53.forEach(c => {
    const a = out[c].sort((x, y) => x[1] < y[1] ? -1 : 1), mx = a.reduce((m, x) => x[3] > m[3] ? x : m, a[0] || [0, '', '', 0]);
    const lines = a.map(x => [x[0], x[1], x[2], E(x[3]) + '억', x[4] || '', x[5] || '', x[4] && x[5] ? E(x[4] * x[5]) + '억' : ''].join(' | '));
    console.log('NAV ' + c + ' · ' + a.length + '건 · ' + (a[0] ? a[0][1] + ' ~ ' + a[a.length - 1][1] : '없음') + ' · 최대 ' + E(mx[3]) + '억(' + mx[1] + ')\n' + lines.join('\n'));
  });
  return Object.keys(out).map(c => c + ' ' + out[c].length);
}

// ─────────────────────────── v53 후속 2: 리츠 ETF → 부동산·기타 일괄 (2026-11-02 사용자 결정) ───────────────────────────
/** 등록 유형(KOFIA) 원칙의 예외: 리츠 ETF 는 등록 유형(파생상품·혼합자산·재간접형 등)과 관계없이 유형1~3 부동산 · 유형4·유형최종1·2 기타.
 *  상장폐지 종목 포함(범례_유형 전체, 이름에 '리츠' — 레버리지·인버스 제외). 국내해외·신규상장용은 그대로.
 *  유형3이 바뀌는 행은 확인필요 열에 이전 유형3 기록('수기 수정(리츠 → 부동산, 이전 유형3: 파생상품)') — 원래 등록값 추적용 */
const REIT_53C_ = { T1: '부동산', T2: '부동산', T3: '부동산', T4: '기타', F1: '기타', F2: '기타' };
function reitRows53c_() {
  const sh = sheet_(CFG.SHEET.TYPE_LEGEND), C = CFG.TYPE_COL, lr = sh.getLastRow();
  const vals = sh.getRange(2, 1, lr - 1, C.CHECK + 1).getValues();
  const rows = []; vals.forEach((r, i) => { const n = String(r[C.NAME]).trim(); if (/리츠/.test(n) && !/레버리지|인버스/.test(n)) rows.push(i); });
  return { sh: sh, C: C, vals: vals, rows: rows };
}
/** 읽기 전용: 대상 행과 바뀔 칸 */
function previewReit53c() {
  const x = reitRows53c_(), C = x.C;
  const lines = x.rows.map(i => { const r = x.vals[i], ch = Object.keys(REIT_53C_).filter(k => String(r[C[k]]).trim() !== REIT_53C_[k]);
    return [padCode_(r[C.CODE]), String(r[C.NAME]).trim(), '유형3 ' + r[C.T3], '유형최종2 ' + r[C.F2], r[C.DOM], r[C.NEW], ch.length ? '바뀜 ' + ch.join(',') : '변경 없음'].join(' | '); });
  console.log('REIT 대상 ' + x.rows.length + '행\n' + lines.join('\n'));
  return { rows: x.rows.length, change: lines.filter(l => !/변경 없음$/.test(l)).length };
}
function applyLegendFix53c() {
  const x = reitRows53c_(), C = x.C, out = [];
  x.rows.forEach(i => {
    const r = x.vals[i], code = padCode_(r[C.CODE]), oldT3 = String(r[C.T3]).trim();
    Object.keys(REIT_53C_).forEach(k => { const old = r[C[k]], nv = REIT_53C_[k]; if (String(old).trim() !== nv) { x.sh.getRange(i + 2, C[k] + 1).setValue(nv); out.push(code + ' ' + r[C.NAME] + ' ' + k + ': ' + old + ' → ' + nv); } });
    if (oldT3 !== '부동산') { const nv = '수기 수정(리츠 → 부동산, 이전 유형3: ' + (oldT3 || '공란') + ')'; x.sh.getRange(i + 2, C.CHECK + 1).setValue(nv); out.push(code + ' CHECK: ' + r[C.CHECK] + ' → ' + nv); }
  });
  const n = syncTypeF3_();
  log_('v53 리츠 → 부동산·기타: 대상 ' + x.rows.length + '행 · ' + out.length + '칸 · 유형최종3 ' + n + '행');
  for (let i = 0; i < out.length; i += 40) console.log(out.slice(i, i + 40).join('\n'));
  return { rows: x.rows.length, cells: out.length };
}
