#!/usr/bin/env node
"use strict";
/**
 * native-bridge.js regression tests with a mock Capacitor runtime.
 * Synthetic health data only.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const SRC = fs.readFileSync(path.join(__dirname, "native-bridge.js"), "utf8");

function loadBridge(opts) {
  const listeners = [];
  const files = new Map();
  const vibrateCalls = [];
  const hapticsCalls = [];
  const shareCalls = [];
  const deleted = [];
  let exitCount = 0;
  let readyState = opts.readyState || "interactive";

  const App = {
    addListener(event, fn) {
      listeners.push({ event, fn });
      return { remove() {} };
    },
    exitApp() {
      exitCount++;
    }
  };
  const Filesystem = {
    async writeFile({ path: p, data, directory }) {
      files.set(directory + ":" + p, data);
      return { uri: "file:///cache/" + p };
    },
    async getUri({ path: p, directory }) {
      return { uri: "content://bodylog/cache/" + p };
    },
    async deleteFile({ path: p, directory }) {
      deleted.push(directory + ":" + p);
      files.delete(directory + ":" + p);
    }
  };
  const Share = {
    async share(payload) {
      shareCalls.push(payload);
      if (opts.shareReject) throw opts.shareReject;
      return { activityType: "mock" };
    }
  };
  const Haptics = {
    async impact(x) {
      hapticsCalls.push({ type: "impact", ...x });
    },
    async vibrate(x) {
      hapticsCalls.push({ type: "vibrate", ...x });
    }
  };

  const document = {
    readyState,
    addEventListener(type, fn) {
      if (type === "DOMContentLoaded") document._dcl = fn;
    },
    getElementById() {
      return null;
    }
  };

  let historyBacks = 0;
  const sandbox = {
    window: {},
    document,
    setTimeout: global.setTimeout,
    clearTimeout: global.clearTimeout,
    navigator: {
      vibrate(p) {
        vibrateCalls.push(p);
        return true;
      }
    },
    Capacitor: {
      isNativePlatform() {
        return true;
      },
      Plugins: { App, Filesystem, Share, Haptics }
    },
    console
  };
  sandbox.window = sandbox;
  sandbox.window.Capacitor = sandbox.Capacitor;
  sandbox.window.document = document;
  sandbox.window.navigator = sandbox.navigator;
  sandbox.window.history = {
    back() {
      historyBacks++;
    }
  };
  sandbox.window.setTimeout = global.setTimeout;
  sandbox.window.clearTimeout = global.clearTimeout;

  vm.runInNewContext(SRC, sandbox, { filename: "native-bridge.js" });
  return {
    BodyLogNative: sandbox.window.BodyLogNative,
    listeners,
    files,
    deleted,
    vibrateCalls,
    hapticsCalls,
    shareCalls,
    exitCount: () => exitCount,
    historyBacks: () => historyBacks,
    fireDCL() {
      if (document._dcl) document._dcl();
    },
    setShareReject(err) {
      opts.shareReject = err;
    }
  };
}

function test(name, fn) {
  try {
    fn();
    console.log("PASS " + name);
  } catch (e) {
    console.error("FAIL " + name + " :: " + (e && e.stack ? e.stack : e));
    process.exitCode = 1;
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    console.log("PASS " + name);
  } catch (e) {
    console.error("FAIL " + name + " :: " + (e && e.stack ? e.stack : e));
    process.exitCode = 1;
  }
}

(async () => {
  test("뒤로가기 리스너는 interactive+defer 경로에서 한 번만 등록", () => {
    const ctx = loadBridge({ readyState: "interactive" });
    // Simulate deferred script: readyState already interactive, then DCL fires
    ctx.fireDCL();
    assert.strictEqual(ctx.listeners.length, 1, "listeners=" + ctx.listeners.length);
  });

  test("뒤로가기: 루트에서 첫 입력은 종료 대기, 둘째는 exitApp", () => {
    const ctx = loadBridge({ readyState: "complete" });
    assert.strictEqual(ctx.listeners.length, 1);
    ctx.listeners[0].fn({ canGoBack: false });
    assert.strictEqual(ctx.exitCount(), 0);
    ctx.listeners[0].fn({ canGoBack: false });
    assert.strictEqual(ctx.exitCount(), 1);
  });

  test("뒤로가기: canGoBack이면 history.back만", () => {
    const ctx = loadBridge({ readyState: "complete" });
    ctx.listeners[0].fn({ canGoBack: true });
    assert.strictEqual(ctx.exitCount(), 0);
    assert.strictEqual(ctx.historyBacks(), 1);
  });

  await testAsync("공유 취소는 canceled 결과 (실패 throw 아님)", async () => {
    const ctx = loadBridge({
      readyState: "complete",
      shareReject: Object.assign(new Error("Share canceled"), { message: "Share canceled" })
    });
    const res = await ctx.BodyLogNative.download("selfcare_backup_2026-12-30.json", '{"days":{}}', "application/json");
    assert.ok(res && res.canceled, "expected canceled result");
  });

  await testAsync("공유 실제 오류는 throw", async () => {
    const ctx = loadBridge({
      readyState: "complete",
      shareReject: new Error("disk full")
    });
    let threw = false;
    try {
      await ctx.BodyLogNative.download("x.csv", "a,b\n", "text/csv");
    } catch (e) {
      threw = true;
      assert.match(String(e.message || e), /disk full/);
    }
    assert.ok(threw);
  });

  await testAsync("공유 후 캐시 파일 삭제 + share 하위 경로 사용", async () => {
    const ctx = loadBridge({ readyState: "complete" });
    await ctx.BodyLogNative.download("selfcare_log_2026-12-30.csv", "날짜\n", "text/csv");
    assert.ok(ctx.shareCalls.length === 1);
    assert.match(ctx.shareCalls[0].url, /bodylog-share/);
    assert.ok(ctx.deleted.some((p) => p.includes("bodylog-share")), "deleted=" + JSON.stringify(ctx.deleted));
  });

  await testAsync("진동: navigator.vibrate에 원본 패턴 전달", async () => {
    const ctx = loadBridge({ readyState: "complete" });
    const pattern = [300, 120, 300, 120, 500];
    await ctx.BodyLogNative.vibrate(pattern);
    assert.deepStrictEqual(ctx.vibrateCalls[0], pattern);
    assert.strictEqual(ctx.hapticsCalls.length, 0);
  });

  await testAsync("진동: 짧은 카운터 15도 원본 전달", async () => {
    const ctx = loadBridge({ readyState: "complete" });
    await ctx.BodyLogNative.vibrate(15);
    assert.strictEqual(ctx.vibrateCalls[0], 15);
  });

  console.log(process.exitCode ? "DONE with failures" : "DONE all pass");
})();
