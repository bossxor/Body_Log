// 앱 CSV 내보내기 → selfcare_dashboard.py / weekly_report.py 호환 점검 (세이비스, 2026-12-17)
// 헤드리스 크롬에서 가짜 기록을 화면으로 입력 → "CSV 내보내기" 버튼으로 실제 파일을 받고 → 두 파이썬 스크립트로 읽어 값 확인.
// 박스 안에서만 실행하고 어디로도 보내지 않는다. 기록은 모두 가짜 예시.
const { spawn, execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const DIR = "/workspace/saybis/2026-12-17/tracker-app";
const ROOT = path.dirname(DIR);
const OUT = DIR + "/export_compat_check";
const DL = "/tmp/saybis-export-compat-dl";
const PORT = 9346;
fs.mkdirSync(OUT, { recursive: true });
fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof-exportcompat", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getWs() { for (let i = 0; i < 40; i++) { try { const l = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const p = l.find(t => t.type === "page"); if (p) return p.webSocketDebuggerUrl; } catch (e) {} await sleep(250); } throw new Error("no chrome"); }
async function getBrowserWs() { const v = await (await fetch("http://127.0.0.1:" + PORT + "/json/version")).json(); return v.webSocketDebuggerUrl; }

// 가짜 기록: [날짜, 체중, 허리, 아침, 퇴근후, 분, 식단개수, 야식(O/""), 야식내용, 잠든, 일어난, 메모, 식사[[끼니, 이름, kcal]]]
const DATA = [
  ["2026-12-14", "80.2", "92.0", "맨몸 5분", "걷기", "20", 3, "", "", "00:40", "06:15", "", [["점심", "순두부찌개", "575"], ["저녁", "김밥, 라면", "700"]]],
  ["2026-12-15", "80.0", "", "", "근력", "25", 4, "O", "과자, 맥주", "00:50", "06:15", "야근", [["아침", "바나나|우유", "200"]]],
  ["2026-12-16", "", "", "휴식", "휴식", "0", 2, "", "", "01:10", "06:15", "쉼표, \"따옴표\"", []],
  ["2026-12-17", "", "91.4", "", "", "", 0, "", "", "", "", "", []],            // 허리둘레만 적은 날
  ["2026-12-18", "79.6", "", "", "계단", "30", 5, "", "", "00:20", "06:15", "", [["간식", "견과", ""]]],
  ["2026-12-21", "79.3", "90.8", "", "걷기", "40", 6, "", "", "23:50", "06:15", "", [["점심", "샐러드", "450"]]],
  ["2026-12-22", "79.1", "", "스트레칭", "", "", 4, "", "", "00:10", "06:15", "", []],
];

(async () => {
  const pageWs = await getWs();
  const bws = new WebSocket(await getBrowserWs()); await new Promise(r => bws.onopen = r);
  bws.send(JSON.stringify({ id: 1, method: "Browser.setDownloadBehavior", params: { behavior: "allow", downloadPath: DL } }));
  await sleep(200);
  const ws = new WebSocket(pageWs); await new Promise(r => ws.onopen = r);
  let id = 0; const pending = {}; const events = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending[d.id]) { pending[d.id](d); delete pending[d.id]; } else events.push(d); };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) return "EXC " + (r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description); return r.result.result.value; };
  const results = []; const check = (n, c, info) => results.push((c ? "PASS " : "FAIL ") + n + (info !== undefined ? " :: " + info : ""));
  await send("Page.enable"); await send("Runtime.enable");
  const url = "file://" + DIR + "/index.html";
  const reload = async () => { await send("Page.navigate", { url }); await sleep(800); };
  await reload(); await ev("localStorage.clear()"); await reload();
  const J = JSON.stringify;

  for (const [d, w, wa, mo, evn, min, diet, snack, note, slept, woke, memo, meals] of DATA) {
    await ev("(()=>{const f=(id,v)=>{document.getElementById(id).value=v}; f('date'," + J(d) + "); document.getElementById('date').dispatchEvent(new Event('change'));})()");
    for (const [when, name, kcal] of meals) {
      await ev("(()=>{const f=(id,v)=>{document.getElementById(id).value=v}; f('mealMenu','__custom'); document.getElementById('mealMenu').dispatchEvent(new Event('change'));" +
        "f('mealWhen'," + J(when) + "); f('mealCustom'," + J(name) + "); f('mealKcal'," + J(kcal) + "); document.getElementById('mealAdd').click();})()");
    }
    await ev("(()=>{const f=(id,v)=>{document.getElementById(id).value=v};" +
      "f('weight'," + J(w) + "); f('waist'," + J(wa) + "); f('morning'," + J(mo) + "); f('evening'," + J(evn) + "); f('minutes'," + J(min) + ");" +
      "document.querySelectorAll('#dietChecks input').forEach((b,i)=>b.checked = i < " + diet + ");" +
      "f('snack'," + J(snack) + "); f('snackNote'," + J(note) + "); f('slept'," + J(slept) + "); f('woke'," + J(woke) + "); f('sleepHours',''); f('memo'," + J(memo) + ");" +
      "document.getElementById('saveBtn').click();})()");
  }
  const st = JSON.parse(await ev("localStorage.getItem('saybis_selfcare_v1') || '{}'"));
  check("앱에 가짜 기록 7일 저장", st.days && Object.keys(st.days).length === 7, Object.keys(st.days || {}).join(","));
  check("앱에 식사 5개 저장", Object.values(st.days || {}).reduce((a, r) => a + (r.meals || []).length, 0) === 5);

  // CSV 내보내기 버튼 → 실제 다운로드 파일
  await ev("document.getElementById('exportBtn').click()");
  let file = null;
  for (let i = 0; i < 40 && !file; i++) { await sleep(250); const f = fs.readdirSync(DL).filter(n => n.endsWith(".csv")); if (f.length) file = path.join(DL, f[0]); }
  check("CSV 내보내기 버튼으로 파일 받음", !!file, file || "없음");
  if (!file) throw new Error("다운로드 실패");
  const csvPath = OUT + "/app_export.csv";
  fs.copyFileSync(file, csvPath);
  const csv = fs.readFileSync(csvPath, "utf8");
  check("내보낸 CSV = toCSV() 결과", csv === (await ev("window.SelfcareApp.toCSV()")));
  check("CSV 헤더 15열(허리둘레 끝)", csv.replace(/^\ufeff/, "").split(/\r?\n/)[0].split(",").length === 15 && csv.split(/\r?\n/)[0].endsWith("허리둘레"));

  // ---- weekly_report.py ----
  const repPath = OUT + "/weekly_report_from_app.md";
  execFileSync("python3", [ROOT + "/weekly_report.py", csvPath, "--out", repPath], { cwd: OUT });
  const rep = fs.readFileSync(repPath, "utf8");
  const [w1, w2] = rep.split("## 2주차");
  const has = (txt, s) => (txt || "").includes(s);
  check("주간보고: 1·2주차로 나뉨", has(w1, "## 1주차 보고서 (12/14 ~ 12/18)") && has(w2, "보고서 (12/21 ~ 12/22)"));
  check("주간보고 1주: 기록한 날 5/5(허리둘레만 적은 날 포함)", has(w1, "기록한 날: 5 / 5일"), (w1.match(/기록한 날: [^\n]*/) || [""])[0]);
  check("주간보고 1주: 체중 평균 79.9 · -0.6kg · 3일", has(w1, "체중: 평균 79.9kg · 주 안에서 -0.6kg (3일 기록)"), (w1.match(/- 체중: [^\n]*/) || [""])[0]);
  check("주간보고 1주: 허리둘레 91.4 · -0.6cm · 2일", has(w1, "허리둘레: 마지막 91.4cm · 주 안에서 -0.6cm (2일 기록)"), (w1.match(/허리둘레: [^\n]*/) || [""])[0]);
  check("주간보고 1주: 운동 3일 · 75분(휴식 제외)", has(w1, "운동한 날: 3일 · 운동 합계 75분"), (w1.match(/운동한 날: [^\n]*/) || [""])[0]);
  check("주간보고 1주: 식사 4개 · 1475kcal", has(w1, "식사 기록: 4개 · 대략 합계 1475kcal"), (w1.match(/식사 기록: [^\n]*/) || [""])[0]);
  check("주간보고 1주: 12/14 식사 2개 · 1275kcal(쉼표 메뉴 포함)", /12\/14 \(월\)[^\n]*2개 · 약 1275kcal/.test(w1));
  check("주간보고 1주: 야식 1일(내용 적은 날)", has(w1, "야식 먹은 날: 1일"));
  check("주간보고 1주: 따옴표·쉼표 메모 그대로", has(w1, '쉼표, "따옴표"'));
  check("주간보고 2주: 체중 79.2 · -0.2kg · 2일", has(w2, "체중: 평균 79.2kg · 주 안에서 -0.2kg (2일 기록)"), (w2 && w2.match(/- 체중: [^\n]*/) || [""])[0]);
  check("주간보고 2주: 허리둘레 90.8 · 1일", has(w2, "허리둘레: 마지막 90.8cm · 주 안에서 +0.0cm (1일 기록)"), (w2 && w2.match(/허리둘레: [^\n]*/) || [""])[0]);
  check("주간보고 2주: 운동 2일 · 40분", has(w2, "운동한 날: 2일 · 운동 합계 40분"), (w2 && w2.match(/운동한 날: [^\n]*/) || [""])[0]);
  check("주간보고 2주: 식사 1개 · 450kcal", has(w2, "식사 기록: 1개 · 대략 합계 450kcal"), (w2 && w2.match(/식사 기록: [^\n]*/) || [""])[0]);

  // ---- selfcare_dashboard.py ----
  const dashPath = OUT + "/dashboard_from_app.html";
  const dout = execFileSync("python3", [ROOT + "/selfcare_dashboard.py", csvPath, "--out", dashPath], { cwd: OUT, encoding: "utf8" });
  check("대시보드: 행 7 · 기록한 날 7일", dout.includes("행 7개 · 기록한 날 7일"), dout.trim());
  const html = fs.readFileSync(dashPath, "utf8");
  const cardOf = (title) => { const i = html.indexOf("<h2>" + title + "</h2>"); if (i < 0) return ""; const e = html.indexOf("</section>", i); return html.slice(i, e); };
  const stat = (c, k) => { const m = c.match(new RegExp("<span>" + k + "</span><b>([^<]*)</b>")); return m ? m[1] : null; };
  const wc = cardOf("체중 추이"), ac = cardOf("허리둘레 추이"), ec = cardOf("주별 운동 일수"), mc = cardOf("식사 기록");
  check("대시보드 체중: 최근 79.1 · -1.1kg · 5일", stat(wc, "최근") === "79.1kg" && stat(wc, "처음 대비") === "-1.1kg" && stat(wc, "기록한 날") === "5일", [stat(wc, "최근"), stat(wc, "처음 대비"), stat(wc, "기록한 날")].join(" "));
  check("대시보드 허리둘레: 최근 90.8 · -1.2cm · 3일", stat(ac, "최근") === "90.8cm" && stat(ac, "처음 대비") === "-1.2cm" && stat(ac, "기록한 날") === "3일", [stat(ac, "최근"), stat(ac, "처음 대비"), stat(ac, "기록한 날")].join(" "));
  check("대시보드 운동: 5일 · 주평균 2.5일 · 115분", stat(ec, "운동한 날") === "5일" && stat(ec, "주 평균") === "2.5일" && stat(ec, "운동 합계") === "115분", [stat(ec, "운동한 날"), stat(ec, "주 평균"), stat(ec, "운동 합계")].join(" "));
  check("대시보드 운동: 막대 2주(3일·2일)", (ec.match(/<rect class="bar"/g) || []).length === 2 && ec.includes("12/14 주 3일") && ec.includes("12/21 주 2일"));
  check("대시보드 식사기록: 5개 · 1925kcal · 4일", stat(mc, "식사 수") === "5개" && stat(mc, "대략 합계") === "1925kcal" && stat(mc, "기록한 날") === "4일", [stat(mc, "식사 수"), stat(mc, "대략 합계"), stat(mc, "기록한 날")].join(" "));

  const errs = events.filter(e => e.method === "Runtime.exceptionThrown");
  check("JS 오류 없음", errs.length === 0, errs.map(e => e.params.exceptionDetails.text).join(" ;; "));
  await ev("localStorage.clear()");
  console.log(results.join("\n"));
  ws.close(); bws.close(); chrome.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); process.exit(1); });
