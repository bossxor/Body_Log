const SEED = "(function(){var s={days:{'2026-12-15':{morning:'A',evening:'걷기',minutes:20,diet:3,snack:'',slept:'00:30',memo:''},'2026-12-17':{morning:'A',evening:'계단',minutes:25,diet:5,snack:'',slept:'23:40',weight:80.0,memo:'',meals:[{when:'점심',name:'순두부찌개 백반',kcal:575}]},'2026-12-21':{morning:'A',evening:'걷기',minutes:15,diet:4,snack:'',slept:'23:50',weight:79.6,waist:89.0,memo:''},'2026-12-22':{morning:'A',evening:'근력',minutes:30,diet:6,snack:'O',slept:'00:10',weight:79.2,memo:''},'2026-12-23':{morning:'',evening:'휴식',minutes:null,diet:2,snack:'',slept:'23:30',waist:88.4,memo:'휴식일'}},settings:{}};localStorage.setItem('saybis_selfcare_v1', JSON.stringify(s));})()";
const { spawn } = require("child_process");
const fs = require("fs");
const DIR = "/workspace/saybis/2026-12-17/tracker-app";
const PORT = 9341;
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof9", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getWs() { for (let i = 0; i < 40; i++) { try { const l = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const p = l.find(t => t.type === "page"); if (p) return p.webSocketDebuggerUrl; } catch (e) {} await sleep(250); } throw new Error("no chrome"); }
(async () => {
  const ws = new WebSocket(await getWs()); await new Promise(r => ws.onopen = r);
  let id = 0; const pending = {}; const events = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending[d.id]) { pending[d.id](d); delete pending[d.id]; } else events.push(d); };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) return "EXC " + (r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description); return r.result.result.value; };
  const results = []; const check = (n, c, info) => results.push((c ? "PASS " : "FAIL ") + n + (info !== undefined ? " :: " + info : ""));
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const url = "file://" + DIR + "/index.html";
  const reload = async () => { await send("Page.navigate", { url }); await sleep(800); };
  const setDate = (d) => ev("document.getElementById('date').value='" + d + "'; document.getElementById('date').dispatchEvent(new Event('change'))");
  await reload(); await ev("localStorage.clear()"); await reload();

  await ev(SEED);
  await reload();
  check("주간 보고서 카드 있음", await ev("!!document.getElementById('reportCard')"));
  await setDate("2026-12-23");
  const label = await ev("document.getElementById('reportLabel').innerText");
  check("고른 날짜의 월~일 주 표시 (12/21 ~ 12/27)", label.includes("12/21") && label.includes("12/27"), label);
  const stats = (await ev("document.getElementById('reportStats').innerText")).replace(/\n/g, " | ");
  check("기록한 날 3 / 7일", stats.includes("3 / 7일"), stats);
  check("운동한 날 2일 · 45분 (휴식일은 운동 아님)", stats.includes("2일 · 45분"), stats);
  check("지난주 비교 표시", stats.includes("지난주보다"), stats);
  check("식단 체크 평균 4.0 / 6", stats.includes("4.0 / 6"), stats);
  check("야식 먹은 날 1일", stats.includes("야식 먹은 날 | 1일"), stats);
  check("체중 주 안 변화 -0.4kg", stats.includes("-0.4kg"), stats);
  check("허리둘레 주 안 변화 -0.6cm", stats.includes("-0.6cm"), stats);
  check("표에 7일", (await ev("document.querySelectorAll('#reportTable tr').length")) === 8, await ev("document.querySelectorAll('#reportTable tr').length"));
  const txt = await ev("document.getElementById('reportText').value");
  check("보고서 글에 제목과 돌아보기 빈칸", txt.includes("주간 보고서") && txt.includes("잘된 점 하나"), txt.slice(0, 200));

  await ev("document.getElementById('reportPrev').click()");
  const label2 = await ev("document.getElementById('reportLabel').innerText");
  const stats2 = (await ev("document.getElementById('reportStats').innerText")).replace(/\n/g, " | ");
  check("지난주 버튼 → 12/14 ~ 12/20", label2.includes("12/14") && label2.includes("12/20"), label2);
  check("지난주 운동한 날 2일 · 45분", stats2.includes("2일 · 45분"), stats2);
  check("지난주 식사 기록 1개 · 약 575kcal", stats2.includes("1개 · 약 575kcal"), stats2);
  await ev("document.getElementById('reportThis').click()");
  check("고른 날짜 주 버튼 → 원래 주로", (await ev("document.getElementById('reportLabel').innerText")).includes("12/21"));

  await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: "/tmp/saybis-report-dl" });
  require("fs").rmSync("/tmp/saybis-report-dl", { recursive: true, force: true });
  await ev("document.getElementById('reportDownload').click()"); await sleep(1500);
  const files = require("fs").existsSync("/tmp/saybis-report-dl") ? require("fs").readdirSync("/tmp/saybis-report-dl") : [];
  check("보고서 파일 저장 버튼 → md 파일 생김", files.some(f => f.endsWith(".md")), files.join(","));
  if (files.length) { const c = require("fs").readFileSync("/tmp/saybis-report-dl/" + files[0], "utf8"); check("저장된 보고서 파일 내용", c.includes("주간 보고서") && c.includes("기록한 날"), c.slice(0, 80)); }
  await ev("document.getElementById('themeBtn').click()");
  check("어두운 화면에서도 보고서 표시", (await ev("document.documentElement.getAttribute('data-theme')")) === "dark" && (await ev("document.getElementById('reportStats').innerText")).includes("기록한 날"));
  await ev("document.getElementById('themeBtn').click()");
  check("모바일 가로 넘침 없음", await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"), await ev("document.documentElement.scrollWidth + '/' + window.innerWidth"));
  await ev("document.getElementById('reportCard').scrollIntoView()"); await sleep(300);
  const shot = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(DIR + "/screenshot_report.png", Buffer.from(shot.result.data, "base64"));
  const errs = events.filter(e => e.method === "Runtime.exceptionThrown");
  check("JS 오류 없음", errs.length === 0, errs.map(e => e.params.exceptionDetails.text + " " + ((e.params.exceptionDetails.exception||{}).description || "")).join(" ;; "));
  await ev("localStorage.clear()");
  console.log(results.join("\n"));
  ws.close(); chrome.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); process.exit(1); });
