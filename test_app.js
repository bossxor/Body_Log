
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const DIR = "/workspace/saybis/2026-12-17/tracker-app";
const PORT = 9333;
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getWs() {
  for (let i = 0; i < 40; i++) {
    try { const l = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const p = l.find(t => t.type === "page"); if (p) return p.webSocketDebuggerUrl; } catch (e) {}
    await sleep(250);
  }
  throw new Error("chrome not ready");
}
(async () => {
  const ws = new WebSocket(await getWs());
  await new Promise(r => ws.onopen = r);
  let id = 0; const pending = {}; const events = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending[d.id]) { pending[d.id](d); delete pending[d.id]; } else events.push(d); };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
  const results = [];
  const check = (name, cond, info) => { results.push((cond ? "PASS " : "FAIL ") + name + (info !== undefined ? " :: " + info : "")); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.confirm = () => true;" });
  const url = "file://" + DIR + "/index.html";
  const goto = async () => { await send("Page.navigate", { url }); await sleep(700); };
  await goto();
  await ev("localStorage.clear()"); await goto();

  // 1) 루틴 표시
  await ev("document.getElementById('date').value='2026-12-17'; document.getElementById('date').dispatchEvent(new Event('change'))");
  const routine = await ev("document.getElementById('routine').innerText");
  check("오늘 루틴(12/17 목: 계단 + 걷기)", routine.includes("계단 + 걷기") && routine.includes("A 아침 5분 맨몸"), routine.replace(/\n/g, " | "));

  // 2) 저장
  const fill = async (d, w, mo, evn, min, diet, snack, slept, woke, memo) => {
    await ev("(()=>{const f=(id,v)=>{document.getElementById(id).value=v}; f('date','" + d + "'); document.getElementById('date').dispatchEvent(new Event('change'));" +
      "f('weight','" + w + "'); f('morning','" + mo + "'); f('evening','" + evn + "'); f('minutes','" + min + "');" +
      "document.querySelectorAll('#dietChecks input').forEach((b,i)=>b.checked = i < " + diet + ");" +
      "f('snack','" + snack + "'); f('slept','" + slept + "'); f('woke','" + woke + "'); f('sleepHours',''); f('memo','" + memo + "'); document.getElementById('saveBtn').click();})()");
  };
  const data = [
    ["2026-12-14", 80.2, "A", "걷기", 20, 3, "", "00:40", "06:15", ""],
    ["2026-12-15", 80.0, "A", "근력", 25, 4, "O", "00:50", "06:15", "야근, 피곤"],
    ["2026-12-16", 79.8, "휴식", "휴식", 0, 2, "", "01:10", "06:15", ""],
    ["2026-12-17", 79.5, "맨몸", "계단, 걷기", 30, 5, "", "00:20", "06:15", "메모 \"따옴표\", 쉼표"],
    ["2026-12-18", 79.6, "맨몸", "근력", 20, 4, "", "00:30", "06:15", ""],
    ["2026-12-19", 79.1, "스트레칭", "산책", 35, 3, "O", "01:00", "08:00", ""],
  ];
  for (const r of data) await fill(...r);
  await goto(); // 새로고침 후 유지 확인
  const stored = await ev("JSON.parse(localStorage.getItem('saybis_selfcare_v1') || '{\"days\":{}}')"); console.log('dbg', await ev("(window.__errs||[]).join(' ;; ')"), await ev("location.href + ' | ' + JSON.stringify(Object.keys(localStorage)) + ' | ' + document.getElementById('msg').textContent"));
  check("저장: 새로고침 뒤 localStorage 유지", Object.keys(stored.days).length === 6, Object.keys(stored.days).join(","));
  check("저장: 수면 시간 자동 계산(00:40→06:15 = 5.6)", stored.days["2026-12-14"].sleepHours === 5.6, stored.days["2026-12-14"].sleepHours);
  check("저장: 식단 체크 개수", stored.days["2026-12-17"].diet === 5, stored.days["2026-12-17"].diet);

  // 3) 목표
  await ev("document.getElementById('goalWeight').value='75'; document.getElementById('saveGoal').click()");
  const goal = await ev("document.getElementById('goalInfo').innerText");
  check("목표까지 남은 양(79.1→75 = 4.1kg)", goal.includes("4.1kg"), goal.replace(/\n/g, " | "));

  // 4) 그래프
  await ev("document.getElementById('date').value='2026-12-19'; document.getElementById('date').dispatchEvent(new Event('change'))");
  const c7 = await ev("document.querySelectorAll('#chart svg circle').length");
  const i7 = await ev("document.getElementById('chartInfo').innerText");
  await ev("document.getElementById('range30').click()");
  const c30 = await ev("document.querySelectorAll('#chart svg circle').length");
  const i30 = await ev("document.getElementById('chartInfo').innerText");
  const goalLine = await ev("!!document.querySelector('#chart svg line[stroke-dasharray]')");
  check("그래프 7일 점 6개", c7 === 6, i7);
  check("그래프 30일 점 6개 + 목표선", c30 === 6 && goalLine, i30);

  // 5) 주간 합계 (12/14 월 ~ 12/19 포함 주)
  const week = await ev("document.getElementById('weekStats').innerText + ' / ' + document.getElementById('weekLabel').innerText");
  check("주간 합계 표시", week.includes("운동한 날") && week.includes("130분"), week.replace(/\n/g, " | "));

  // 6) CSV 내보내기
  const csv = await ev("window.SelfcareApp.toCSV()");
  fs.writeFileSync("/tmp/saybis_export.csv", csv.replace(/^\ufeff/, ""));
  const head = csv.replace(/^\ufeff/, "").split(/\r?\n/)[0];
  check("CSV 머리글이 기존 8열로 시작", head.startsWith("날짜,아침운동,퇴근후운동,운동분,식단체크,야식,잠든시각,메모"), head);
  check("CSV 따옴표·쉼표 이스케이프", csv.includes('"계단, 걷기"') && csv.includes('"메모 ""따옴표"", 쉼표"'));

  // 7) CSV 가져오기: 기존 selfcare_log.csv (빈 기록)
  await ev("localStorage.clear()"); await goto();
  const orig = fs.readFileSync("/workspace/saybis/2026-12-17/selfcare_log.csv", "utf8");
  const r1 = await ev("JSON.stringify(window.SelfcareApp.importCSV(" + JSON.stringify(orig) + ", true))");
  check("기존 selfcare_log.csv 가져오기 21행", JSON.parse(r1).ok === 21, r1);

  // 8) 내보낸 CSV 다시 가져오기 (왕복)
  await ev("localStorage.clear()"); await goto();
  const r2 = await ev("JSON.stringify(window.SelfcareApp.importCSV(" + JSON.stringify(csv) + ", true))");
  const back = await ev("JSON.parse(localStorage.getItem('saybis_selfcare_v1'))");
  const same = data.every(([d, w, mo, evn, min, diet, snack, slept, woke, memo]) => { const r = back.days[d]; return r && r.weight === w && r.morning === mo && r.evening === evn && r.minutes === min && r.diet === diet && r.slept === slept && r.woke === woke && r.memo === memo; });
  check("내보낸 CSV 다시 가져오기 왕복 일치", JSON.parse(r2).ok === 6 && same, r2 + " snack15=" + back.days["2026-12-15"].snack);

  // 9) 화면 스크린샷
  await ev("document.getElementById('goalWeight').value='75'; document.getElementById('saveGoal').click()");
  await ev("document.getElementById('date').value='2026-12-17'; document.getElementById('date').dispatchEvent(new Event('change'))");
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  fs.writeFileSync(DIR + "/screenshot_mobile.png", Buffer.from(shot.result.data, "base64"));
  const overflow = await ev("document.documentElement.scrollWidth > window.innerWidth");
  check("모바일 가로 넘침 없음", !overflow);
  const errs = events.filter(e => e.method === "Runtime.exceptionThrown");
  check("JS 오류 없음", errs.length === 0, errs.length);
  console.log(results.join("\n"));
  ws.close(); chrome.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); process.exit(1); });
