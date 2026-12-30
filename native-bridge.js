/* Capacitor native helpers for BodyLog Android wrapper.
 * Loaded only when window.Capacitor is present (native WebView injects it).
 * Web/PWA path stays unchanged.
 */
(function () {
  "use strict";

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

  async function nativeDownload(name, text, mime) {
    var P = plugins();
    if (!P.Filesystem || !P.Share) throw new Error("filesystem/share missing");
    var path = name;
    await P.Filesystem.writeFile({
      path: path,
      data: text,
      directory: "CACHE",
      encoding: "utf8",
      recursive: true
    });
    var uriRes = await P.Filesystem.getUri({ path: path, directory: "CACHE" });
    await P.Share.share({
      title: name,
      text: name,
      url: uriRes.uri,
      dialogTitle: name
    });
  }

  async function nativeVibrate(pattern) {
    var P = plugins();
    if (P.Haptics && P.Haptics.impact) {
      var style = "Medium";
      if (Array.isArray(pattern) && pattern.length && pattern[0] < 20) style = "Light";
      try { await P.Haptics.impact({ style: style }); return; } catch (e) {}
    }
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
  }

  function setupBackButton() {
    var P = plugins();
    if (!P.App || !P.App.addListener) return;
    P.App.addListener("backButton", function (ev) {
      if (ev && ev.canGoBack) {
        window.history.back();
        return;
      }
      // Stay in app on root: do not exit immediately; second pattern = exit
      if (window.__bodylogBackArmed) {
        P.App.exitApp();
        return;
      }
      window.__bodylogBackArmed = true;
      setTimeout(function () { window.__bodylogBackArmed = false; }, 2000);
      if (typeof window.bodylogToast === "function") {
        window.bodylogToast("한 번 더 누르면 종료돼");
      } else {
        var m = document.getElementById("msg");
        if (m) {
          m.textContent = "한 번 더 누르면 종료돼";
          m.classList.add("show");
          setTimeout(function () { m.classList.remove("show"); }, 2000);
        }
      }
    });
  }

  window.BodyLogNative = {
    isNative: isNative,
    download: nativeDownload,
    vibrate: nativeVibrate,
    setupBackButton: setupBackButton
  };

  if (isNative()) {
    document.addEventListener("DOMContentLoaded", function () {
      setupBackButton();
    });
    if (document.readyState !== "loading") setupBackButton();
  }
})();
