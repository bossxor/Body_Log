const { spawn } = require("child_process");
const DIR = "/workspace/saybis/2026-12-17/tracker-app";
const PORT = 9339;
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof7", "about:blank"], { stdio: "ignore" });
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
  const theme = () => ev("document.documentElement.getAttribute('data-theme')");
  const bg = () => ev("getComputedStyle(document.body).backgroundColor");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await reload(); await ev("localStorage.clear()"); await reload();

  check("어두운 화면 버튼 있음", await ev("!!document.getElementById('themeBtn')"));
  check("처음엔 밝은 화면", (await theme()) === "light", await theme());
  const lightBg = await bg();
  await ev("document.getElementById('themeBtn').click()");
  check("버튼 누르면 어두운 화면", (await theme()) === "dark", await theme());
  const darkBg = await bg();
  check("배경색이 바뀜", lightBg !== darkBg, lightBg + " -> " + darkBg);
  check("버튼 글자가 '밝게'로 바뀜", (await ev("document.getElementById('themeBtn').textContent")).includes("밝게"));
  check("설정에 저장", (await ev("JSON.parse(localStorage.getItem('saybis_selfcare_v1')).settings.theme")) === "dark");
  await reload();
  check("새로고침 후 어두운 화면 유지", (await theme()) === "dark", await theme());
  check("어두운 화면에서 입력칸 배경도 어두움", await ev("(function(){const c=getComputedStyle(document.getElementById('memo')).backgroundColor;return c!=='rgb(255, 255, 255)';})()"), await ev("getComputedStyle(document.getElementById('memo')).backgroundColor"));
  check("어두운 화면 모바일 가로 넘침 없음", await ev("document.documentElement.scrollWidth <= window.innerWidth + 1"));
  await send("Page.captureScreenshot", { format: "png" }).then(r => require("fs").writeFileSync(DIR + "/screenshot_dark.png", Buffer.from(r.result.data, "base64")));
  await ev("document.getElementById('themeBtn').click()");
  check("다시 누르면 밝은 화면", (await theme()) === "light", await theme());
  await reload();
  check("밝은 화면도 새로고침 후 유지", (await theme()) === "light");

  await ev("localStorage.clear()");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await reload();
  check("고른 적 없으면 기기 설정(어두움)을 따름", (await theme()) === "dark", await theme());

  const errs = events.filter(e => e.method === "Runtime.exceptionThrown");
  check("JS 오류 없음", errs.length === 0, errs.map(e => e.params.exceptionDetails.text).join(" ;; "));
  await ev("localStorage.clear()");
  console.log(results.join("\n"));
  ws.close(); chrome.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); process.exit(1); });
