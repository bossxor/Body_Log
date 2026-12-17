const { spawn } = require("child_process");
const DIR = "/workspace/saybis/2026-12-17/tracker-app";
const PORT = 9336;
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof4", "about:blank"], { stdio: "ignore" });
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
  await reload(); await ev("localStorage.clear()"); await reload();
  const setDate = (d) => ev("document.getElementById('date').value='" + d + "'; document.getElementById('date').dispatchEvent(new Event('change'))");
  const save = async (d, morning, evening, memo) => { await setDate(d); await ev("document.getElementById('morning').value='" + (morning||"") + "'; document.getElementById('evening').value='" + (evening||"") + "'; document.getElementById('memo').value='" + (memo||"") + "'; document.getElementById('saveBtn').click()"); };
  const streak = () => ev("document.getElementById('streakStats').innerText.replace(/\\n/g,' | ')");

  check("연속 기록 칸 있음", await ev("!!document.getElementById('streakStats')"));
  let s = await streak();
  check("빈 기록이면 0일", s.includes("연속 기록 | 0일") && s.includes("연속 운동 | 0일"), s);

  // 12/15, 12/16, 12/17 연속 기록, 12/13은 떨어져 있음
  await save("2026-12-13", "A", "", "");
  await save("2026-12-15", "A", "걷기", "");
  await save("2026-12-16", "A", "근력", "");
  await save("2026-12-17", "", "휴식", "메모만 있는 휴식일");
  await setDate("2026-12-17");
  s = await streak();
  check("12/17 기준 연속 기록 3일 (휴식일 포함)", s.includes("연속 기록 | 3일"), s);
  check("12/17 휴식일이라 연속 운동은 전날까지 2일", s.includes("연속 운동 | 2일"), s);
  check("최장 연속 기록 3일", s.includes("최장 연속 기록 | 3일"), s);

  await setDate("2026-12-18");
  s = await streak();
  check("아직 안 적은 12/18은 전날부터 세서 연속 기록 3일", s.includes("연속 기록 | 3일"), s);

  await setDate("2026-12-16");
  s = await streak();
  check("12/16 기준 연속 기록 2일, 연속 운동 2일", s.includes("연속 기록 | 2일") && s.includes("연속 운동 | 2일"), s);

  await reload(); await setDate("2026-12-17");
  s = await streak();
  check("새로고침 뒤에도 연속 기록 유지", s.includes("연속 기록 | 3일"), s);
  check("모바일 가로 넘침 없음", await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"), await ev("document.documentElement.scrollWidth + '/' + window.innerWidth"));
  const errs = events.filter(e => e.method === "Runtime.exceptionThrown");
  check("JS 오류 없음", errs.length === 0, errs.map(e => e.params.exceptionDetails.text).join(" ;; "));
  await ev("localStorage.clear()");
  console.log(results.join("\n"));
  ws.close(); chrome.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); process.exit(1); });
