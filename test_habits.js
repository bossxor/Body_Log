const { spawn } = require("child_process");
const DIR = "/workspace/saybis/2026-12-17/tracker-app";
const PORT = 9343;
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof11", "about:blank"], { stdio: "ignore" });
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
  const fs = require("fs");
  await reload(); await ev("localStorage.clear()"); await reload();

  // md 파일과 앱 데이터 대조
  const md = fs.readFileSync(DIR + "/../selfcare_habit_cards.md", "utf-8");
  const mdCards = md.split(/\n## 카드 \d+ · /).slice(1).map(b => { const lines = b.split("\n"); const items = []; for (const l of lines.slice(1)) { if (l.startsWith("## ") || l.startsWith("---")) break; if (l.startsWith("- ")) items.push(l.slice(2).trim()); } return { t: lines[0].trim(), i: items }; });
  const appCards = await ev("JSON.stringify(window.HabitCards ? window.HabitCards.cards : [])");
  check("md 카드 8장", mdCards.length === 8, mdCards.length);
  check("앱 카드 8장", JSON.parse(appCards).length === 8);
  check("md와 앱 카드 내용 일치", JSON.stringify(mdCards) === appCards);

  check("습관 카드 칸 있음", await ev("!!document.getElementById('habitCard')"));
  check("목록 8장 표시", (await ev("document.querySelectorAll('#habitList details.habit').length")) === 8);
  check("목록은 처음에 접혀 있음", (await ev("document.getElementById('habitBox').open")) === false);
  check("뽑기 전엔 뽑은 카드 숨김", (await ev("document.getElementById('habitPick').hidden")) === true);
  await ev("document.getElementById('habitBox').open = true; document.querySelector('#habitList details.habit').open = true");
  check("카드 1 펼치면 내용 보임", (await ev("document.querySelector('#habitList details.habit').innerText")).includes("스쿼트 10회 한 세트"));
  await ev("document.getElementById('habitPickBtn').click()");
  const t1 = await ev("document.getElementById('habitPick').innerText");
  check("뽑기 버튼 누르면 카드 한 장 표시", /카드 [1-8] · /.test(t1), t1.split("\n")[0]);
  check("목록에서 뽑은 카드 강조", (await ev("document.querySelectorAll('#habitList .habit.pick').length")) === 1);
  let diff = true;
  for (let k = 0; k < 5; k++) { const prev = await ev("document.getElementById('habitPick').innerText"); await ev("document.getElementById('habitPickBtn').click()"); if ((await ev("document.getElementById('habitPick').innerText")) === prev) diff = false; }
  check("다시 뽑으면 다른 카드", diff);
  await ev("window.HabitCards.pick(7)");
  check("카드 8 내용", (await ev("document.getElementById('habitPick').innerText")).includes("23:30~24:00 스트레칭 5분"));
  check("저장소에 습관 카드 키 없음(저장 형식 그대로)", await ev("(function(){var r=localStorage.getItem('saybis_selfcare_v1');return !r || !/habit/i.test(r);})()"));
  check("기존 오늘의 루틴 그대로", (await ev("document.getElementById('routine').innerText")).length > 0);

  // 어두운 화면 가독성
  await ev("document.documentElement.getAttribute('data-theme')==='dark' || document.getElementById('themeBtn').click()");
  check("어두운 화면 전환", (await ev("document.documentElement.getAttribute('data-theme')")) === "dark");
  await ev("document.getElementById('habitPickBtn').click()");
  const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const pc = JSON.parse(await ev("JSON.stringify((function(){var s=getComputedStyle(document.getElementById('habitPick'));return [s.color,s.backgroundColor];})())"));
  check("어두운 화면 뽑은 카드 글자 대비 4.5 이상", ratio(pc[0], pc[1]) >= 4.5, pc.join(" / ") + " = " + ratio(pc[0], pc[1]).toFixed(1));
  const lc = JSON.parse(await ev("JSON.stringify((function(){var s=getComputedStyle(document.querySelector('#habitList .habit'));return [s.color,getComputedStyle(document.getElementById('habitCard')).backgroundColor];})())"));
  check("어두운 화면 카드 목록 글자 대비 4.5 이상", ratio(lc[0], lc[1]) >= 4.5, lc.join(" / ") + " = " + ratio(lc[0], lc[1]).toFixed(1));
  check("모바일 가로 넘침 없음", await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"));

  const errs = events.filter(e => e.method === "Runtime.exceptionThrown");
  check("JS 오류 없음", errs.length === 0, errs.map(e => e.params.exceptionDetails.text).join(" ;; "));
  await ev("localStorage.clear()");
  console.log(results.join("\n"));
  ws.close(); chrome.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); process.exit(1); });
