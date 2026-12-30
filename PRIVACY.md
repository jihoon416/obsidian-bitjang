# Privacy Policy / 개인정보처리방침

## English

**Bitjang (plugin for Obsidian) and Bitjang for Obsidian (Android helper app)**
Effective date: 2026-12-29
Developer: Jihoon Seo. Contact: open an issue at <https://github.com/jihoon416/obsidian-bitjang/issues> with the bug report form, also for questions (do not put private information in a public issue). For security problems, use the private report form at <https://github.com/jihoon416/obsidian-bitjang/security/advisories/new>.

Unofficial software. Not affiliated with, endorsed by, or sponsored by Obsidian.

### Summary
Bitjang and its Android helper app do not collect, transmit, share or sell any data. Neither has network access code, an account, ads, analytics or telemetry. The Android helper app does not hold the internet permission.

### What the Obsidian plugin stores (on your own device and vault only)
- In the plugin's `data.json` inside your vault: a salted password hash (`password`, format `pbkdf2-sha256$600000$salt$hash`; not the password itself), the auto-lock time (`autoLockMinutes`), the mobile relock grace time (`relockGraceSeconds`) and a layout version (`v`). If you use a sync service for your vault, this file is synced by that service, not by us.
- In Obsidian's per-device local storage (never in the vault, not synced): `bitjang-helper` (the helper app's public key and an enabled flag), `bitjang-helper-pending` (a one-time random request number and its time), `bitjang-inflight` (a marker while a check is running), `bitjang-device-times` (per-device lock times), `bitjang-linux-fingerprint` (an on/off flag), `bitjang-device-auth` (set while Touch ID or Windows Hello is turned off), `bitjang-startup-css-done` (a marker that the start-up style was turned on or chosen), `bitjang-attempts` (the number of wrong passwords, the time of the last one, and the salt of that password).
- On Android the plugin creates `snippets/bitjang-mobile-startup.css` (a small style sheet, no personal data) in your vault's config folder if it is missing, and turns it on once when a password is set (you can turn it off). Turning it on or off changes Obsidian's `appearance.json`. These files stay after you remove the plugin, and a sync service may sync them.
- On desktop the plugin asks the operating system for Touch ID, Windows Hello or fprintd. On Linux it passes your user name to `fprintd-list`. The operating system keeps your fingerprint data; the plugin never receives it.

### What the Android helper app stores
- One private key in the Android Keystore (alias `gate-v1`, EC P-256). It cannot be exported, and every signature needs a strong biometric (fingerprint) check. The app stores no notes, no fingerprint data, no files and no settings, and it cannot read your vault. Android backup is off for the app.
- The public key goes to Obsidian when you press "Connect with this code" in the helper app, or to the clipboard when you press "Copy public key". It is not a secret. The connect window in Obsidian and the helper app have links to github.com (the helper app's is to this policy) that your browser opens only if you select them.

### Permissions
The Android app requests one permission: `USE_BIOMETRIC` (to show the fingerprint prompt). It has no internet permission.

### Data sharing, retention, deletion
Nothing is sent to us or to anyone. Uninstalling the helper app removes its key. Removing the plugin and its `data.json` removes the plugin's data.

### Children
The software is not directed at children and collects no data.

### Changes
Changes to this policy will be published at the same address with a new effective date.

### iOS helper app (added 2026-12-19)
The iOS helper in `ios/`, which you build yourself, follows the same rule: no data is collected or sent, and it has no network code. It keeps one record in the device Keychain (the wrapped Secure Enclave key, its public key, and a value from iOS about the enrolled face or fingers, used to notice that they changed). iOS does the Face ID or Touch ID check; the app never receives biometric data. The public key goes to Obsidian when you tap "Connect with this code", or to the clipboard when you tap "Copy public key". Whether deleting the app removes the Keychain record has not been checked.

---

## 한국어

**Bitjang(빗장, Obsidian 플러그인)과 Obsidian용 빗장(Android 도우미 앱)**
시행일: 2026-12-29
개발자: Jihoon Seo. 연락처: <https://github.com/jihoon416/obsidian-bitjang/issues>에 버그 신고 양식으로 이슈를 열어 주세요. 질문도 같은 양식을 씁니다(공개 이슈에 개인 정보를 적지 마세요). 보안 문제는 비공개 신고 양식 <https://github.com/jihoon416/obsidian-bitjang/security/advisories/new>를 쓰세요.

비공식 소프트웨어입니다. Obsidian과 제휴·후원·승인 관계가 없습니다.

### 요약
Bitjang과 Android 도우미 앱은 어떤 데이터도 수집·전송·공유·판매하지 않습니다. 네트워크 접근 코드, 계정, 광고, 분석, 원격 측정이 없습니다. Android 앱에는 인터넷 권한이 없습니다.

### Obsidian 플러그인이 저장하는 것 (사용자의 기기와 보관함에만)
- 보관함 안 플러그인의 `data.json`: 소금 친 비밀번호 해시(`password`, 형식 `pbkdf2-sha256$600000$소금$해시`, 비밀번호 자체가 아님), 자동 잠금 시간(`autoLockMinutes`), 모바일 재잠금 유예 시간(`relockGraceSeconds`), 파일 형식 버전(`v`). 보관함을 동기화 서비스로 쓰면 이 파일은 그 서비스가 동기화하며, 저희는 받지 않습니다.
- Obsidian의 기기별 로컬 저장소(보관함에 없고 동기화되지 않음): `bitjang-helper`(도우미 앱 공개키와 사용 여부), `bitjang-helper-pending`(일회용 무작위 요청 번호와 시각), `bitjang-inflight`(확인 중 표시), `bitjang-device-times`(기기별 잠금 시간), `bitjang-linux-fingerprint`(켬/끔 표시), `bitjang-device-auth`(Touch ID·Windows Hello를 끈 동안의 표시), `bitjang-startup-css-done`(시작 스타일을 켰거나 선택했다는 표시), `bitjang-attempts`(틀린 비밀번호 횟수, 마지막 시도 시각, 그 비밀번호의 salt).
- Android에서는 `snippets/bitjang-mobile-startup.css`(작은 스타일 파일, 개인 정보 없음)가 없으면 보관함의 설정 폴더에 만들고, 비밀번호가 설정되면 한 번 켭니다(끌 수 있음). 켜고 끄면 Obsidian의 `appearance.json`이 바뀝니다. 이 파일들은 플러그인을 지워도 남으며 동기화 서비스가 동기화할 수 있습니다.
- 데스크톱에서는 운영체제에 Touch ID, Windows Hello, fprintd를 요청합니다. Linux에서는 사용자 이름을 `fprintd-list`에 넘깁니다. 지문 정보는 운영체제가 보관하며 플러그인은 받지 않습니다.

### Android 도우미 앱이 저장하는 것
- Android Keystore의 개인키 하나(별칭 `gate-v1`, EC P-256). 밖으로 꺼낼 수 없고 서명할 때마다 강한 생체인증(지문)이 필요합니다. 노트·지문 정보·파일·설정을 저장하지 않고 보관함을 읽지 못합니다. 앱의 Android 백업은 꺼져 있습니다.
- 공개키는 도우미 앱에서 "이 코드로 연결하기"를 누르면 Obsidian으로 가고, "공개키 복사"를 누르면 클립보드로 갑니다. 비밀이 아닙니다. Obsidian의 연결 창과 도우미 앱에는 누를 때만 브라우저에서 열리는 github.com 링크가 있습니다(도우미 앱의 링크는 이 방침입니다).

### 권한
Android 앱의 권한은 `USE_BIOMETRIC`(지문 확인 창 표시) 하나이며 인터넷 권한이 없습니다.

### 공유·보관·삭제
저희나 제3자에게 보내는 것이 없습니다. 도우미 앱을 지우면 키가 사라지고, 플러그인과 `data.json`을 지우면 플러그인 데이터가 사라집니다.

### 아동
아동을 대상으로 하지 않으며 데이터를 수집하지 않습니다.

### 변경
정책이 바뀌면 같은 주소에 새 시행일로 게시합니다.

### iOS 도우미 앱 (2026-12-19 추가)
직접 빌드하는 `ios/`의 도우미 앱도 같습니다. 어떤 데이터도 수집하거나 보내지 않고 네트워크 코드가 없습니다. 기기 Keychain에 기록 하나(감싼 Secure Enclave 키, 공개키, 바뀌었는지 알아보기 위한, 등록된 얼굴·지문에 관한 iOS의 값)를 둡니다. Face ID·Touch ID 확인은 iOS가 하며 앱은 생체 정보를 받지 않습니다. 공개키는 "이 코드로 연결하기"를 누르면 Obsidian으로 가고, "공개키 복사"를 누르면 클립보드로 갑니다. 앱을 지울 때 Keychain 기록도 지워지는지는 확인하지 않았습니다.
