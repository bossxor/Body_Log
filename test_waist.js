const { spawn } = require("child_process");
const fs = require("fs");
const DIR = "/workspace/saybis/2026-12-17/tracker-app";
const PORT = 9340;
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof8", "about:blank"], { stdio: "ignore" });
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
  const save = async (d, waist) => { await setDate(d); await ev("document.getElementById('waist').value='" + waist + "'; document.getElementById('saveBtn').click()"); };
  const stored = async () => JSON.parse(await ev("localStorage.getItem('saybis_selfcare_v1') || '{}'"));
  await reload(); await ev("localStorage.clear()"); await reload();

  check("허리둘레 입력칸 있음", await ev("!!document.getElementById('waist')"));
  check("허리둘레 카드 있음", await ev("!!document.getElementById('waistCard')"));
  check("기록 없으면 안내 문구", (await ev("document.getElementById('waistChart').innerText")).includes("아직 허리둘레 기록이 없어"));

  await save("2026-12-17", "90.0");
  let st = await stored();
  check("허리둘레만 적어도 그날 기록 저장", st.days["2026-12-17"] && st.days["2026-12-17"].waist === 90, JSON.stringify(st.days["2026-12-17"]));
  await save("2026-12-20", "89.2");
  await save("2026-12-24", "88.5");
  await setDate("2026-12-24");
  const stats = await ev("document.getElementById('waistStats').innerText");
  check("최근 허리둘레 88.5cm", stats.includes("88.5cm"), stats.replace(/\n/g, " | "));
  check("첫 기록 대비 -1.5cm", stats.includes("-1.5cm"), stats.replace(/\n/g, " | "));
  check("기록한 날 3일", stats.includes("3일"), stats.replace(/\n/g, " | "));
  check("그래프 점 3개", (await ev("document.querySelectorAll('#waistChart circle').length")) === 3);

  await setDate("2026-12-20");
  check("날짜를 바꾸면 입력칸에 그날 허리둘레", (await ev("document.getElementById('waist').value")) === "89.2", await ev("document.getElementById('waist').value"));
  const stats2 = await ev("document.getElementById('waistStats').innerText");
  check("고른 날짜(12/20)까지의 기록만 계산 → 2일", stats2.includes("2일"), stats2.replace(/\n/g, " | "));

  await setDate("2026-12-21");
  await ev("document.getElementById('waist').value='300'; document.getElementById('saveBtn').click()");
  st = await stored();
  check("범위 밖(300cm)이면 저장 안 함", !(st.days["2026-12-21"] && st.days["2026-12-21"].waist), JSON.stringify(st.days["2026-12-21"] || null));

  await reload(); await setDate("2026-12-24");
  check("새로고침 후 허리둘레 유지", (await ev("document.getElementById('waist').value")) === "88.5");

  const csv = await ev("window.SelfcareApp.toCSV()");
  check("CSV 허리둘레 열", csv.split(/\r?\n/)[0].endsWith("허리둘레") && csv.includes(",88.5"), csv.split(/\r?\n/)[0]);
  await ev("localStorage.clear()");
  const imp = await ev("JSON.stringify(window.SelfcareApp.importCSV(" + JSON.stringify(csv) + ", false))");
  const back = await ev("JSON.stringify(window.SelfcareApp.getState().days)");
  const bd = JSON.parse(back);
  check("CSV 가져오기로 허리둘레 복원", bd["2026-12-17"] && bd["2026-12-17"].waist === 90 && bd["2026-12-24"].waist === 88.5, imp + " " + back.slice(0, 200));

  check("모바일 가로 넘침 없음", await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"), await ev("document.documentElement.scrollWidth + '/' + window.innerWidth"));
  await send("Runtime.evaluate", { expression: "document.getElementById('waistCard').scrollIntoView()" }); await sleep(300);
  const shot = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(DIR + "/screenshot_waist.png", Buffer.from(shot.result.data, "base64"));
  const errs = events.filter(e => e.method === "Runtime.exceptionThrown");
  check("JS 오류 없음", errs.length === 0, errs.map(e => e.params.exceptionDetails.text).join(" ;; "));
  await ev("localStorage.clear()");
  console.log(results.join("\n"));
  ws.close(); chrome.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); process.exit(1); });
