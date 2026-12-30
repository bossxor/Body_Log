// 집 운동 20분 카드 점검 (세이비스, 2026-12-17) — home_workout_20min_cards.md 내용과 앱 화면을 대조
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const DIR = __dirname;
const MD_PATH = path.join(DIR, "fixtures", "home_workout_20min_cards.md");
const MD_FALLBACK = path.join(DIR, "..", "home_workout_20min_cards.md");
const MD_FILE = fs.existsSync(MD_PATH) ? MD_PATH : MD_FALLBACK;
if (!fs.existsSync(MD_FILE)) {
  console.log("SKIP test_workout_cards.js :: fixtures/home_workout_20min_cards.md 없음 (이 저장소 범위 밖 문서)");
  process.exit(0);
}
const MD = fs.readFileSync(MD_FILE, "utf-8");
const PORT = 9345;
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof13", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function getWs() { for (let i = 0; i < 40; i++) { try { const l = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const p = l.find(t => t.type === "page"); if (p) return p.webSocketDebuggerUrl; } catch (e) {} await sleep(250); } throw new Error("no chrome"); }

// ---- md 에서 기대값 뽑기 (앱과 따로 파싱) ----
const sec = (t) => { const i = MD.indexOf("\n## " + t); const j = MD.indexOf("\n## ", i + 4); return MD.slice(i, j > 0 ? j : undefined); };
const rows = (s) => s.split("\n").filter(l => l.startsWith("|")).map(l => l.trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim().replace(/\*\*/g, "")));
const moves = (t) => [...sec(t).matchAll(/^\d\. \*\*(.+?)\*\*/gm)].map(m => m[1]);
const ROUT = { A: moves("2. 루틴 A"), B: moves("3. 루틴 B"), C: moves("4. 루틴 C") };
const WEEKS = rows(sec("5. 주차별")).filter(r => /^\d$/.test(r[0])).map(r => ({ w: +r[0], start: r[1].split("~")[0], work: r[2].split("/")[0].trim(), rest: r[2].split("/")[1].trim(), rounds: r[3] }));
const DAYS = {}; rows(sec("8. 주간 배치")).filter(r => r[0].length === 1 && "일월화수목금토".includes(r[0])).forEach(r => DAYS[r[0]] = r[3]);
const CARDS = {}; sec("6. 동작 카드").split("\n### ").slice(1).forEach(b => {
  const name = b.split("\n")[0].replace(/[🔇🔈]/gu, "").trim();
  const pl = b.split("\n").find(l => l.startsWith("- 자세:")) || "";
  CARDS[name] = pl.replace("- 자세:", "").split(/[①②③]/).map(x => x.replace(/\*\*/g, "").trim()).filter(Boolean);
});
const cardFor = (n) => CARDS[n] || CARDS[Object.keys(CARDS).find(k => k.startsWith(n))];
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
function expected(d) {
  const dt = new Date(d + "T00:00:00"), wd = dt.getDay(), phase = (d >= "2027-01-07" && d <= "2027-01-27") ? 2 : 1;
  let raw = DAYS[DOW[wd]];
  if (raw.includes("1단계:")) raw = raw.split("/").map(s => s.trim()).find(s => s.startsWith(phase + "단계:")).replace(/^\d단계:\s*/, "");
  const letters = [...new Set((raw.match(/\b[ABC]\b/g) || []))];
  let n = Math.floor((dt - new Date("2026-12-17T00:00:00")) / 86400000 / 7) + 1; n = Math.max(1, Math.min(WEEKS.length, n));
  return { raw, letters, week: WEEKS[n - 1] };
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
  await reload(); await ev("localStorage.clear()"); await reload();

  check("md 파싱: 루틴 3개·동작 6개씩", ["A", "B", "C"].every(k => ROUT[k].length === 6), JSON.stringify(ROUT));
  check("md 파싱: 주차 6개", WEEKS.length === 6);
  check("md 파싱: 루틴 동작마다 카드 있음", Object.values(ROUT).flat().every(n => cardFor(n) && cardFor(n).length === 3));

  const dates = ["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-29", "2027-01-01", "2027-01-07", "2027-01-08", "2027-01-12", "2027-01-16", "2027-01-22", "2027-01-27", "2027-02-02"];
  for (const d of dates) {
    const e = expected(d);
    await setDate(d);
    const got = await ev(`(function(){var b=document.getElementById('homeWorkoutBox'); if(!b) return null;
      return { today: (document.getElementById('hwToday')||{}).textContent,
        routines: [].map.call(b.querySelectorAll('details.hw-routine'), function(x){ return { k: x.dataset.routine, open: x.open,
          week: (x.querySelector('.hw-week')||{}).textContent,
          moves: [].map.call(x.querySelectorAll('li.hw-move'), function(li){ return { name: li.querySelector('b').textContent,
            tipsOpen: (li.querySelector('details.hw-tips')||{}).open, tips: li.querySelector('details.hw-tips') ? li.querySelector('details.hw-tips').textContent : '' }; }) }; }) }; })()`);
    if (!got) { check(d + " 집 운동 칸 있음", false); continue; }
    check(d + " 요일 배치 일치", got.today === e.raw, got.today + " vs " + e.raw);
    check(d + " 루틴 일치", JSON.stringify(got.routines.map(r => r.k)) === JSON.stringify(e.letters), got.routines.map(r => r.k).join(",") + " vs " + e.letters.join(","));
    if (!e.letters.length) continue;
    const w = e.week;
    check(d + " 주차·운동/쉬기 일치", got.routines.every(r => r.week.includes(w.w + "주차") && r.week.includes("운동 " + w.work + " / 쉬기 " + w.rest) && r.week.includes(w.rounds + "라운드")), got.routines[0].week);
    check(d + " 펼쳐 보기(처음엔 접힘)", got.routines.every(r => r.open === false));
    check(d + " 동작 순서 md 와 같음", got.routines.every(r => JSON.stringify(r.moves.map(m => m.name)) === JSON.stringify(ROUT[r.k])));
    check(d + " 동작마다 자세 포인트(접힘) md 와 같음", got.routines.every(r => r.moves.every(m => m.tipsOpen === false && cardFor(m.name).every(p => m.tips.includes(p)))));
  }
  // 펼치면 보임
  await setDate("2026-12-22");
  await ev("var x=document.querySelector('details.hw-routine'); x.open=true; x.querySelector('details.hw-tips').open=true");
  check("펼치면 첫 동작 자세 포인트가 보임", (await ev("document.getElementById('routine').innerText")).includes(cardFor(ROUT.A[0])[0]));
  // 기존 루틴 그대로
  await setDate("2026-12-17");
  const t = await ev("document.getElementById('routine').innerText");
  check("기존 12/17 루틴 그대로", t.includes("계단 + 걷기") && t.includes("A 아침 5분 맨몸"));
  check("기존 식단 예시 그대로", await ev("!!document.getElementById('mealPlanBox')"));
  await setDate("2027-01-14");
  check("2단계 상자 안에 집 운동 칸", await ev("!!document.querySelector('#phase2Box #homeWorkoutBox')"));
  check("저장 형식 그대로(루틴 보기만으로 저장 안 함)", (await ev("localStorage.length")) === 0 || !(await ev("JSON.stringify(localStorage)")).includes("homeWorkout"));
  check("모바일 가로 넘침 없음", await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"));
  const errs = events.filter(e => e.method === "Runtime.exceptionThrown");
  check("JS 오류 없음", errs.length === 0, errs.map(e => e.params.exceptionDetails.text).join(" ;; "));
  console.log(results.join("\n"));
  ws.close(); chrome.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); process.exit(1); });
