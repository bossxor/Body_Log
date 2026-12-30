/* Capacitor native helpers for BodyLog Android wrapper.
 * Loaded only when window.Capacitor is present (native WebView injects it).
 * Web/PWA path stays unchanged.
 */
(function () {
  "use strict";

  var SHARE_DIR = "bodylog-share";
  var backHooked = false;

  function isNative() {
    try {
      return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
    } catch (e) {
      return false;
    }
  }

  function plugins() {
    return (window.Capacitor && Capacitor.Plugins) || {};
  }

  function sharePath(name) {
    return SHARE_DIR + "/" + String(name || "export.txt").replace(/^\/+/, "");
  }

  function isShareCanceled(err) {
    var msg = "";
    if (!err) return false;
    if (typeof err === "string") msg = err;
    else msg = String(err.message || err.errorMessage || err);
    return /cancel/i.test(msg);
  }

  async function nativeDownload(name, text, mime) {
    var P = plugins();
    if (!P.Filesystem || !P.Share) throw new Error("filesystem/share missing");
    var path = sharePath(name);
    await P.Filesystem.writeFile({
      path: path,
      data: text,
      directory: "CACHE",
      encoding: "utf8",
      recursive: true
    });
    var uriRes = await P.Filesystem.getUri({ path: path, directory: "CACHE" });
    var result = { canceled: false, mime: mime || null };
    try {
      await P.Share.share({
        title: name,
        text: name,
        url: uriRes.uri,
        dialogTitle: name
      });
    } catch (e) {
      if (isShareCanceled(e)) {
        result.canceled = true;
      } else {
        throw e;
      }
    } finally {
      try {
        await P.Filesystem.deleteFile({ path: path, directory: "CACHE" });
      } catch (e2) {}
    }
    return result;
  }

  async function nativeVibrate(pattern) {
    // Prefer Web Vibration API so timer patterns ([300,120,...]) stay intact.
    try {
      if (navigator.vibrate) {
        navigator.vibrate(pattern);
        return;
      }
    } catch (e) {}
    var P = plugins();
    if (P.Haptics && P.Haptics.vibrate) {
      var duration = 40;
      if (typeof pattern === "number") duration = pattern;
      else if (Array.isArray(pattern) && pattern.length) {
        duration = 0;
        for (var i = 0; i < pattern.length; i += 2) duration += Number(pattern[i]) || 0;
      }
      try {
        await P.Haptics.vibrate({ duration: Math.max(1, Math.min(duration, 1000)) });
        return;
      } catch (e) {}
    }
    if (P.Haptics && P.Haptics.impact) {
      var style = "Medium";
      if (typeof pattern === "number" && pattern < 20) style = "Light";
      if (Array.isArray(pattern) && pattern.length && pattern[0] < 20) style = "Light";
      if (Array.isArray(pattern) && pattern.length >= 5) style = "Heavy";
      try {
        await P.Haptics.impact({ style: style });
      } catch (e) {}
    }
  }

  function setupBackButton() {
    if (backHooked) return;
    var P = plugins();
    if (!P.App || !P.App.addListener) return;
    backHooked = true;
    P.App.addListener("backButton", function (ev) {
      if (ev && ev.canGoBack) {
        try {
          window.history.back();
        } catch (e) {}
        return;
      }
      if (window.__bodylogBackArmed) {
        P.App.exitApp();
        return;
      }
      window.__bodylogBackArmed = true;
      setTimeout(function () {
        window.__bodylogBackArmed = false;
      }, 2000);
      if (typeof window.bodylogToast === "function") {
        window.bodylogToast("한 번 더 누르면 종료돼");
      } else {
        var m = document.getElementById("msg");
        if (m) {
          m.textContent = "한 번 더 누르면 종료돼";
          m.classList.add("show");
          setTimeout(function () {
            m.classList.remove("show");
          }, 2000);
        }
      }
    });
  }

  window.BodyLogNative = {
    isNative: isNative,
    download: nativeDownload,
    vibrate: nativeVibrate,
    setupBackButton: setupBackButton,
    shareDir: SHARE_DIR
  };

  if (isNative()) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", setupBackButton);
    } else {
      setupBackButton();
    }
  }
})();
