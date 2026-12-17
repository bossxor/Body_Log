const { spawn, execFileSync } = require("child_process");
const DIR = "/workspace/saybis/2026-12-17/tracker-app";
const PORT = 9344;
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof12", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getWs() { for (let i = 0; i < 40; i++) { try { const l = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const p = l.find(t => t.type === "page"); if (p) return p.webSocketDebuggerUrl; } catch (e) {} await sleep(250); } throw new Error("no chrome"); }
// daily_checkin.py --phase 2 출력에서 비교할 값 뽑기
function py(d) {
  const t = execFileSync("python3", ["daily_checkin.py", "--phase", "2", "--date", d], { cwd: DIR + "/..", encoding: "utf-8" });
  const sec = (name) => { const m = t.split("\n## ").find(s => s.startsWith(name)); return m ? m.split("\n").slice(1) : []; };
  const am = sec("아침")[1] || "", pm = sec("퇴근 후"), meal = sec("오늘 식단 예시"), night = sec("밤");
  const easy = (pm.find(l => l.includes("쉬운 버전:")) || "").split("쉬운 버전:")[1];
  const phone = ((night.join("\n").match(/(\d\d:\d\d) 전에 폰/)) || [])[1];
  return {
    aplus: am.includes("A+"), morning: am.replace("- [ ] ", "").trim(),
    evening: (pm[0] || "").replace("- [ ] ", "").trim(), easy: easy ? easy.trim() : null,
    meals: meal.filter(l => l.startsWith("- ")).map(l => l.replace(/^- (아침|점심|저녁): /, "")),
    phone, day: ((t.match(/(\d+)일째 \/ 21일/)) || [])[1], week: ((t.match(/2단계 (\d)주차/)) || [])[1]
  };
}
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
  // details 접힘과 상관없이 전체 텍스트를 보도록 textContent 사용
  const routine = () => ev("document.getElementById('routine').textContent");
  const week = () => ev("document.getElementById('routineWeek').textContent");
  await reload(); await ev("localStorage.clear()"); await reload();

  for (const d of ["2027-01-07", "2027-01-09", "2027-01-10", "2027-01-12", "2027-01-14", "2027-01-20", "2027-01-23", "2027-01-27"]) {
    const p = py(d);
    await setDate(d);
    const t = await routine(), w = await week();
    check(d + " 2단계 표시", t.includes("쉬운 버전:") && (await ev("!!document.getElementById('phase2Box')")));
    check(d + " 주차·일째 일치", w.includes("2단계 " + p.week + "주차") && w.includes(p.day + "일째"), w);
    check(d + " 아침 일치", p.aplus ? t.includes("A+ 아침 7분") : t.includes(p.morning), p.morning);
    check(d + " 퇴근 후 일치", t.includes(p.evening), p.evening);
    check(d + " 쉬운 버전 일치", t.includes("퇴근 후 " + (p.easy || p.evening)), p.easy);
    check(d + " 수면 목표 일치", !!p.phone && t.includes(p.phone + " 전에 폰 내려놓기"), p.phone);
    const ml = await ev("(document.getElementById('phase2MealList')||{}).innerText || ''");
    check(d + " 식단 예시 일치", p.meals.length === 3 && p.meals.every(m => ml.includes(m)), p.meals.join(" / "));
    check(d + " 1단계 식단 상자 없음", !(await ev("!!document.getElementById('mealPlanBox')")));
  }
  // 근력 루틴+ 메뉴 (화요일)
  await setDate("2027-01-12");
  check("근력 루틴+ 메뉴에 버드독", (await routine()).includes("버드독 좌우 8회"));
  // 기간 밖은 기존 동작
  await setDate("2027-01-06");
  let t = await routine();
  check("01/06 은 1단계 그대로", !t.includes("2단계") && t.includes("3주 돌아보기") && !(await ev("!!document.getElementById('phase2Box')")));
  await setDate("2027-01-28");
  t = await routine();
  check("01/28 은 기존 요일 계획(기간 밖)", !(await ev("!!document.getElementById('phase2Box')")) && (await week()).includes("기간 밖"), await week());
  await setDate("2026-12-17");
  check("12/17 1단계 계단 + 걷기", (await routine()).includes("계단 + 걷기") && (await week()).includes("1주차"));
  await setDate("2027-01-14");
  check("모바일 가로 넘침 없음", await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"));
  const errs = events.filter(e => e.method === "Runtime.exceptionThrown");
  check("JS 오류 없음", errs.length === 0, errs.map(e => e.params.exceptionDetails.text).join(" ;; "));
  console.log(results.join("\n"));
  ws.close(); chrome.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); process.exit(1); });
