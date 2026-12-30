# 바디로그 v0.2.0 — Android APK

작성: 2026-12-30 (KST)

오프라인으로 동작하는 바디로그 웹앱을 Capacitor로 감싼 **설치용 Android APK** 첫 릴리즈입니다.  
기존 웹 ZIP 릴리즈(v0.1.0)와 태그·자산은 그대로 둡니다.

## 설치 방법

1. 아래 `BodyLog-0.2.0.apk`를 내려받습니다.
2. (선택) `BodyLog-0.2.0.apk.sha256`으로 체크섬을 확인합니다.
3. Android 기기에서 APK를 열어 설치합니다.  
   - “알 수 없는 앱” / “이 출처 허용”이 뜨면, 파일을 받은 앱(파일 관리자·브라우저)에만 일시 허용하면 됩니다.
4. 홈 화면에 **바디로그** 아이콘이 생기면 실행합니다. 인터넷 없이 동작합니다.

패키지 ID: `com.bossxor.bodylog`  
최소 Android: 6.0 (API 23)

## 웹 버전 기록을 APK로 옮기는 방법

웹/PWA와 APK는 저장 공간이 다릅니다. 기록을 옮기려면 백업 파일을 사용하세요.

1. **웹에서 내보내기**
   - 전체 유지: `전체 백업(JSON)` → `selfcare_backup_YYYY-MM-DD.json`
   - 표 형태: `CSV 내보내기` → `selfcare_log_YYYY-MM-DD.csv`
2. 파일을 폰으로 보냅니다(이메일, 클라우드, USB, 메신저 등).
3. **APK에서 가져오기**
   - JSON: `백업 불러오기(JSON)`으로 해당 파일 선택
   - CSV: `CSV 가져오기`로 선택  
     - 기본은 같은 날짜만 덮어씁니다.  
     - 전부 갈아끼우려면 「기존 기록을 모두 지우고 새로 넣기」를 켭니다.
4. APK에서 내보내면 시스템 공유 메뉴가 열립니다. 파일 앱·드라이브·메신저로 저장하면 됩니다.

## 이 버전에서 확인한 것

- 서명된 release APK 빌드 (`apksigner verify` 통과, 디버그 인증서 아님)
- 웹 헤드리스 테스트: 저장·CSV·타이머·카운터·테마·PWA 등 통과
- 권한: `VIBRATE`만 요청 (인터넷·저장소 런타임 권한 없음)
- 앱 표시 이름: 바디로그 / 기존 아이콘 사용

## 서명 안내 (중요)

- 이 APK는 **프로젝트용 release 키스토어**로 서명했습니다. Android Studio 기본 디버그 키가 아닙니다.
- 이후 같은 기기에 업데이트 설치하려면 **같은 키**로 다시 서명해야 합니다.
- 키스토어·비밀번호는 저장소에 넣지 않았습니다. CI에는 GitHub Secrets  
  (`BODYLOG_KEYSTORE_BASE64`, `BODYLOG_STORE_PASSWORD`, `BODYLOG_KEY_ALIAS`, `BODYLOG_KEY_PASSWORD`) **네 값이 모두** 필요합니다.
- **태그(`v*`) 빌드:** Secrets가 없거나 일부만 있으면 워크플로가 **실패**합니다(조용히 debug로 넘어가지 않음).
- **PR/수동 빌드:** Secrets가 없으면 debug APK로 CI 검증만 합니다. debug APK를 기존 릴리즈 APK 위에 덮어 설치하지 마세요.
- 태그 이름(`vX.Y.Z`)은 `android/app/build.gradle`의 `versionName`과 같아야 합니다. 다음 릴리즈 때는 versionCode·versionName·이 노트·태그를 함께 올리세요.
- 이미 게시한 `v0.1.0` / `v0.2.0` 릴리즈는 Actions가 다시 쓰지 않습니다.

## 확인하지 못한 항목

- 실제 물리 기기에서의 설치·진동·공유 시트 UX (에뮬레이터 `/dev/kvm` 없음 → 기기 실행 미검증)
- 웹 → APK 마이그레이션을 실제 폰에서 end-to-end로 누르며 확인하지는 않음 (코드 경로·웹 테스트로만 검증)
- Google Play 배포·AAB는 범위 밖

## 자산

- `BodyLog-0.2.0.apk`
- `BodyLog-0.2.0.apk.sha256`
