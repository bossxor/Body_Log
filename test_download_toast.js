#!/usr/bin/env node
"use strict";
/** Static + mock checks: export/report toasts must not fire before download settles. */
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");

function test(name, fn) {
  try {
    fn();
    console.log("PASS " + name);
  } catch (e) {
    console.error("FAIL " + name + " :: " + e.message);
    process.exitCode = 1;
  }
}

test("보고서 다운로드는 toast를 download 인자로만 넘김 (즉시 toast 호출 없음)", () => {
  const m = html.match(/\$\("reportDownload"\)\.onclick = function \(\) \{[^}]+\}/);
  assert.ok(m, "reportDownload handler missing");
  assert.match(m[0], /"보고서 파일을 저장했어"\s*\)/);
  assert.doesNotMatch(m[0], /;\s*toast\(/);
});

test("CSV 내보내기는 toast를 download 인자로만 넘김", () => {
  const m = html.match(/\$\("exportBtn"\)\.onclick = function \(\) \{[^}]+\}/);
  assert.ok(m, "exportBtn handler missing");
  assert.match(m[0], /"CSV 파일을 만들었어"\s*\)/);
  assert.doesNotMatch(m[0], /;\s*toast\(/);
});

test("네이티브 download 경로는 canceled / ok / fail 메시지를 분기", () => {
  assert.match(html, /res && res\.canceled\) toast\("공유를 취소했어"\)/);
  assert.match(html, /toast\("파일 저장에 실패했어"\)/);
  assert.match(html, /return BodyLogNative\.download/);
});

test("네이티브에서는 서비스 워커 등록을 건너뜀", () => {
  assert.match(html, /isNativePlatform/);
  assert.match(html, /serviceWorker\.register\("sw\.js"\)/);
  assert.match(html, /if \(!__bodylogNative\)/);
});

console.log(process.exitCode ? "DONE with failures" : "DONE all pass");
