const { spawn } = require("child_process");
const DIR = "/workspace/saybis/2026-12-17/tracker-app";
const PORT = 9337;
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof5", "about:blank"], { stdio: "ignore" });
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
  const stored = async () => JSON.parse(await ev("localStorage.getItem('saybis_selfcare_v1') || '{}'"));
  const pick = (i) => ev("document.getElementById('mealMenu').value='" + i + "'; document.getElementById('mealMenu').dispatchEvent(new Event('change'))");

  check("식사 카드 있음", await ev("!!document.getElementById('mealCard')"));
  check("메뉴 카드 10개 + 간식 3개 + 직접 입력", (await ev("document.getElementById('mealMenu').options.length")) === 14, await ev("document.getElementById('mealMenu').options.length"));
  await setDate("2026-12-17");
  await pick(0);
  check("메뉴 고르면 가운데 칼로리 자동 입력 (순두부찌개 500~650 → 575)", (await ev("document.getElementById('mealKcal').value")) === "575", await ev("document.getElementById('mealKcal').value"));
  await ev("document.getElementById('mealWhen').value='점심'; document.getElementById('mealAdd').click()");
  let st = await stored();
  check("식사 추가 → 그날 기록에 저장", st.days["2026-12-17"] && st.days["2026-12-17"].meals.length === 1 && st.days["2026-12-17"].meals[0].name === "순두부찌개 백반", JSON.stringify(st.days["2026-12-17"]));
  await ev("document.getElementById('mealWhen').value='아침'"); await pick(7);
  await ev("document.getElementById('mealAdd').click()");
  let total = await ev("document.getElementById('mealTotal').innerText");
  check("합계 표시 (575 + 350 = 925)", total.includes("925") && total.includes("2개"), total.replace(/\n/g, " | "));

  // 직접 입력
  await pick("__custom");
  check("직접 입력이면 이름 칸 보임", !(await ev("document.getElementById('mealCustomWrap').hidden")));
  await ev("document.getElementById('mealAdd').click()");
  st = await stored();
  check("직접 입력 이름 비면 추가 안 함", st.days["2026-12-17"].meals.length === 2, st.days["2026-12-17"].meals.length);
  await ev("document.getElementById('mealCustom').value='김밥 1줄'; document.getElementById('mealKcal').value='300'; document.getElementById('mealWhen').value='저녁'; document.getElementById('mealAdd').click()");
  st = await stored();
  check("직접 입력 식사 추가", st.days["2026-12-17"].meals.length === 3 && st.days["2026-12-17"].meals[2].name === "김밥 1줄", JSON.stringify(st.days["2026-12-17"].meals));
  await ev("document.getElementById('mealCustom').value='이상값'; document.getElementById('mealKcal').value='9999'; document.getElementById('mealAdd').click()");
  st = await stored();
  check("칼로리 범위 밖이면 추가 안 함", st.days["2026-12-17"].meals.length === 3, st.days["2026-12-17"].meals.length);

  // 하루 기록 저장해도 식사 유지
  await ev("document.getElementById('memo').value='식사 기록 후 저장'; document.getElementById('saveBtn').click()");
  st = await stored();
  check("하루 기록 저장 후에도 식사 기록 유지", st.days["2026-12-17"].meals && st.days["2026-12-17"].meals.length === 3, JSON.stringify(st.days["2026-12-17"]));

  await reload(); await setDate("2026-12-17");
  check("새로고침 후 식사 기록 유지", (await ev("document.querySelectorAll('#mealList li [data-meal-del]').length")) === 3);

  // 다른 날짜
  await setDate("2026-12-18");
  check("다른 날짜는 식사 기록 따로", (await ev("document.getElementById('mealList').innerText")).includes("아직 식사 기록이 없어"), await ev("document.getElementById('mealDate').innerText"));

  // 지우기
  await setDate("2026-12-17");
  await ev("document.querySelector('#mealList [data-meal-del=\"2\"]').click()");
  st = await stored();
  check("식사 하나 지우기", st.days["2026-12-17"].meals.length === 2, JSON.stringify(st.days["2026-12-17"].meals));

  // CSV
  const csv = await ev("window.SelfcareApp && window.SelfcareApp.toCSV ? window.SelfcareApp.toCSV() : (typeof toCSV==='function' ? toCSV() : '')");
  check("CSV 식사기록 열", typeof csv === "string" && csv.split(/\r?\n/)[0].includes("식사기록") && csv.includes("점심|순두부찌개 백반|575"), String(csv).slice(0, 300));

  check("모바일 가로 넘침 없음", await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"), await ev("document.documentElement.scrollWidth + '/' + window.innerWidth"));
  const errs = events.filter(e => e.method === "Runtime.exceptionThrown");
  check("JS 오류 없음", errs.length === 0, errs.map(e => e.params.exceptionDetails.text + " " + ((e.params.exceptionDetails.exception||{}).description || "")).join(" ;; "));
  await ev("localStorage.clear()");
  console.log(results.join("\n"));
  ws.close(); chrome.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); process.exit(1); });
