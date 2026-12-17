
const { spawn } = require("child_process");
const fs = require("fs");
const DIR = "/workspace/saybis/2026-12-17/tracker-app";
const PORT = 9334, HTTP = 8765;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const srv = spawn("python3", ["-m", "http.server", String(HTTP), "--bind", "127.0.0.1", "--directory", DIR], { stdio: "ignore" });
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/saybis-chrome-prof2", "about:blank"], { stdio: "ignore" });
async function getWs() { for (let i = 0; i < 40; i++) { try { const l = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const p = l.find(t => t.type === "page"); if (p) return p.webSocketDebuggerUrl; } catch (e) {} await sleep(250); } throw new Error("no chrome"); }
(async () => {
  const ws = new WebSocket(await getWs()); await new Promise(r => ws.onopen = r);
  let id = 0; const pending = {};
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending[d.id]) { pending[d.id](d); delete pending[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) return "EXC " + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description); return r.result.result.value; };
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  const out = [];
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/index.html" }); await sleep(1500);
  out.push("SW 등록: " + await ev("navigator.serviceWorker.ready.then(r => r.active && r.active.scriptURL)"));
  const man = await send("Page.getAppManifest");
  out.push("매니페스트 오류: " + JSON.stringify((man.result.errors || []).map(e => e.message)) + " / url=" + man.result.url);
  out.push("앱 제목 렌더: " + await ev("document.querySelector('h1').textContent + ' / 루틴칸=' + document.getElementById('routine').innerText.length"));
  const cached = await ev("caches.open('saybis-selfcare-v1').then(c => c.keys()).then(ks => ks.map(k => new URL(k.url).pathname).join(','))");
  out.push("캐시된 파일: " + cached);
  // 오프라인으로 전환하고 다시 열기
  await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  srv.kill(); await sleep(300);
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/index.html" }); await sleep(1500);
  out.push("오프라인 재접속: " + await ev("(document.querySelector('h1') ? document.querySelector('h1').textContent : '없음') + ' / 앱동작=' + (!!window.SelfcareApp) + ' / online=' + navigator.onLine"));
  console.log(out.join("\n"));
  ws.close(); chrome.kill(); srv.kill();
})().catch(e => { console.error("ERROR", e); chrome.kill(); srv.kill(); process.exit(1); });
