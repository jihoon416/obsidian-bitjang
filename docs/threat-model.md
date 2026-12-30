# Threat model / 위협 모델

Source of truth for the claims in `README.md`, `docs/details.md` and `SECURITY.md` (Korean: the `.ko.md` files). The rows rest on the code in this repository, its tests, or a check noted in the row (see "Evidence"). Keep this file and the README tables in sync.

## English

### What Bitjang is

A screen lock for the whole Obsidian window of one vault. It is not encryption. Notes stay plain files in the vault folder.

### Assumptions

- The attacker has no more than the access listed in the first column.
- Obsidian itself, the operating system, the Android Keystore and the iOS Secure Enclave work as documented.
- The user keeps the plugin enabled and does not run Obsidian in Restricted mode.

### Attackers

| Attacker | Stopped? | Evidence and notes |
|---|---|---|
| Person at a locked screen (keyboard, mouse, touch) | Yes | Cover over every window, rest of the UI inert, shortcuts captured (`src/lock-screen.ts`). The container test suite (`test/container`, run by hand, not part of CI) checks this. |
| Person reading files with another program, or copying the vault or disk | **No** | No encryption. Biggest source of misunderstanding; kept first in the README table. |
| Person at a computer left unlocked with the vault open, also after it woke from sleep or an OS screen lock was opened | Only after the auto-lock time | Sleep and the OS screen lock do not lock the vault. It locks once the auto-lock time has passed since the last input in Obsidian, checked every few seconds, when the window is back and at the first input (`checkIdle` in `src/main.ts`), and never with auto lock off. Input before that time has passed, from anyone, starts the count again. **Lock now** or the OS screen lock covers stepping away. |
| Anyone who can disable the plugin: Restricted mode, deleting the plugin folder, developer tools | No | Documented in the README. |
| Another running plugin while unlocked, `obsidian://` links, CLI, widgets, Local REST API | No | These do not go through the lock screen. |
| Person at a locked phone using Obsidian's own entry points from outside: Quick Settings tiles, `obsidian://new` | **No** | On an Android emulator, `obsidian://new` and the New note and Daily tiles created files behind the cover, and the Quick capture tile's setup screen (an Android screen of Obsidian, which a plugin cannot cover) listed folder and note names. |
| Person at a locked phone using the native controls of Obsidian 1.16 (bars, notices, menus, dialogs, sheets), drawn above the page | Partly | The cover asks Obsidian to hide its bars, new notices are kept in the page, and the rest is closed, on a timer and when a window opens (`src/platform/internals.ts`). All undocumented behavior. Checked on an Android 16 emulator: the bars can show for a moment while Obsidian starts, and a sheet opened in a new window for a few hundredths of a second. From the code, not measured: what only the timer reaches (menus, confirmation dialogs, a notice already on screen) can show for up to about 250 ms, and longer while the plugin has not yet loaded the password. On an iPhone, checked by hand: the bars and sidebars stay hidden, the quick switcher left open leaves nothing on top, no notice shows over the cover, and the bars return after unlocking. On an Android phone, from a screen recording of a cold start and an unlock: the bars showed for under half a second over an empty screen, stayed hidden while locked, and returned after unlocking. Tablets are not checked. |
| The moment before the plugin loads | Partly | Desktop: start-up snapshot blanked by `styles.css`, depends on undocumented behavior. Phone: only with `bitjang-mobile-startup.css` turned on. Measured in a Linux container and checked by the maintainer on real devices. |
| Phone previews while unlocked: Android recent apps, iOS app switcher | **No: the note is visible** | The OS takes the preview and the plugin does not hide the notes in it. Android: reproduced on an emulator. iOS: seen on an iPhone 16e. |
| Whoever holds the Sync account or `data.json` | Hash exposed | The password hash can be attacked offline. A new password needs at least 8 printable ASCII characters; ones of 4 to 7 set with an earlier version still work and are weak against this. There is no list of common passwords. |
| Someone at an unlocked vault who wants to change the password or connect a helper app | Partly | The settings ask for the current password or a new device authentication; having just unlocked does not count (`proofNeeded` in `src/logic.ts`, `proveOwner` in `src/main.ts`). A save is refused if the file holds another password than the proven one, and dropped if the vault locked during the check. Not asked: with no password, or with an unreadable one on a device without authentication of its own. The auto-lock and re-lock settings, turning off fingerprint or Face ID unlock, and turning on the Linux fingerprint (it needs a finger enrolled for the OS user) ask nothing. Whoever can disable the plugin, edit `data.json` or use developer tools is not stopped. A change reaches every synced device. |
| Guessing the password at the lock screen or in the settings | Slowed | 4 wrong passwords are free; the 5th starts a 30 s wait that doubles up to 5 min (`delayLeftMs` in `src/logic.ts`). No permanent lockout: the hash can be guessed offline anyway, and locking the owner out costs much. The count is kept per vault and device in local storage, is written before the hash is computed, and resets on the right password or a password change. Inputs under 4 characters or with non-ASCII characters are not counted. Device authentication is not delayed and does not reset it. Developer tools or clearing app data reset it; setting the clock forward shortens a wait. |
| A forged `obsidian://bitjang?op=offer` link (any app or web page) offering its own key | Mostly | Taken only while the connect dialog is open, and only after the user has picked, out of three, the code of that key and of the number sent with it. One pick per dialog: a wrong one or "None of these" ends it, and a second, different key before that ends the pairing with nothing connected. Reopening the dialog gives another pick. The helper draws the number anew (kept at most about 5 minutes), so knowing the public key from earlier does not prepare a key with the right code. Picking is weaker than typing: someone who taps a code without comparing accepts whatever was offered one time in three. The key must also pass the test signature, which an attacker's key does only if their app receives `bitjang-helper://`. Left: whoever sees the current offer can still search for a key and number with the same code (about a million tries, seconds of computing) and get it in first. The real helper sends to Obsidian's package only on Android; on iOS an app posing as Obsidian could see the offer. The pasted path still uses a code of the key alone. |
| Someone picking up the unlocked phone while the connect window is open | Partly | For up to 2 minutes from when the window was opened, with nothing connected yet, neither re-lock nor auto-lock applies, so that the user can fetch the code from the helper app: the vault is as open as when it was left, even with re-lock "immediately". It ends when the window is closed or a key is connected; leaving again or a link from outside does not extend it. Opening the window again starts a new 2 minutes, which needs an already open vault. |
| Someone picking up a phone with re-lock and auto-lock both off | **No** | The user's choice; the default re-locks after 1 minute. The vault is open as long as Obsidian keeps running, until **Lock now**. Both values are synced unless the device uses its own. |
| Someone who knows the computer's login password or Windows PIN | Only with the switch off | The Touch ID and Windows Hello dialogs accept them, and that check also allows setting a new backup password. **Unlock with Touch ID / Windows Hello** can be turned off per vault and device (on by default); turning it on again needs the typed backup password, while one is set. It covers this computer only: whoever can unlock another device that syncs the vault with that device's own authentication can set a new backup password there, and Sync brings it here. Offered anyway while the saved password cannot be read. Whoever can edit the vault or app files is not stopped. |
| Another Android app that handles `bitjang-helper://` links | Partly | The user picks (or, when pasting, compares) the 6-digit code shown in the helper app; the code is about 20 bits and does not stop a deliberate attack. The test signature only shows that whoever receives the `bitjang-helper://` call holds the private key of the offered key: it rejects a swapped key whose owner does not receive the call, not an impostor that does (next row). An app chooser during pairing means another app handles the link; the README says to stop. The plugin cannot prove the helper app is genuine. |
| An app that claims `bitjang-helper://` takes the link of the "Open Bitjang for Obsidian" button and poses as the helper | No (accepted) | It shows a look-alike screen with its own key; the user picks its code (comparing with the impostor's own screen), it passes the test signature, and can then sign without biometrics. Android may show an app chooser (not if the real helper is absent or a default is set); iOS shows none. The harm needs the malicious app installed and someone with the phone at the lock screen. Out of scope by the author's decision: Bitjang is a screen lock against someone who picks up the phone, the notes are not encrypted, and an attacker who can plant an app aimed at this plugin is beyond what it defends. Opening the helper from the home screen or app list avoids this way in. |
| iOS: an app that claims `bitjang-helper://` or `obsidian://` (helper app; on a device only ordinary use has been tried, none of the attacks here) | Partly | iOS cannot name the receiver of a link and names the caller only to apps of the same team. **Pairing:** an impostor that receives `bitjang-helper://` and gets its key picked or pasted (by the open button, from a fake app, or swapped with a matching code) passes the test signature and can then sign without Face ID; no app chooser appears. After pairing with the real key, an impostor helper cannot sign, but can fail the check or ask for the backup password. An impostor Obsidian can receive the answer, a signature over one nonce and vault name that the plugin accepts once within two minutes. Any app, or a web page after Safari's confirmation, can raise the helper's Face ID prompt. Whether adding a Face ID alternate appearance ends the key is unknown. See `ios/README.md`. |
| Lost phone with the helper app | Not handled | The key lives only on that phone, and the plugin cannot revoke it remotely. Rely on the phone's screen lock and remote wipe, and change the password. |
| A `password` entry in `data.json` that cannot be read (damaged, or a format of a newer version) | Stays locked | No password opens it; only a device check that is set up can (Touch ID, Windows Hello, Face ID, helper or Linux fingerprint). The lock screen shows the recovery steps. The entry is never rewritten and a newer file is never overwritten. A file of a newer layout version (`v` above 1) with no password this version can read is treated the same way. An absent or `null` password in a file of the current layout still means "no password set". |
| `data.json` that is empty or not valid JSON, or any unexpected error while the plugin starts, locks, or locks again (for example password checking or the cover not working, or reading `data.json` failing) | Fails open (known limitation) | By design (the maintainer's decision): a lock that cannot be opened is worse, for example on Android with the vault in the app's private storage. The plugin does not lock, or removes the cover, and shows a notice. Whoever can edit the vault files can delete `data.json` to the same effect; the real exposure is a file cut off by Sync or a crash while writing, which opens the vault once at start-up. While a lock is on, a save overwrites such a file only to set a new password. |
| The plugin does not run (Restricted mode, turned off, or it fails to load, for example after an Obsidian update) | No | There is no lock, and Bitjang cannot show a notice. |
| Linux fingerprint (`fprintd`, experimental, on by default when a finger is enrolled) | Not tested on hardware | Runs `fprintd-list` and `fprintd-verify -f any` from fixed absolute paths (never `PATH`; files not owned by root or writable by group or others are refused), no shell, an environment of only `LC_ALL=C` and `LANG=C` (so nothing inherited such as `DBUS_SYSTEM_BUS_ADDRESS` can redirect them), 10 s and 30 s time limits. Success needs exit code 0 and a last result line of exactly `Verify result: verify-match (done)`. Any finger enrolled for the OS user opens the vault, including one enrolled later by someone who knows the account password; a fingerprint is weaker than the password. No system dialog: the sensor is shared with `sudo` and the screen lock and held while waiting; leaving, hiding, or closing the window stops the wait, but a crash of Obsidian may leave the program waiting until a finger touches the sensor. No retry limit of its own. Sensor quality differs by device. Only tested with stand-in programs. |

### Password record

`data.json` holds `pbkdf2-sha256$600000$<salt>$<hash>` in a single string, so a Sync merge cannot split salt and hash. The password is never stored. Android helper key: an EC P-256 signing key (SHA256withECDSA) in the Android Keystore, signs only after a strong-biometric prompt, invalidated when a fingerprint is added (`setInvalidatedByBiometricEnrollment`). iOS helper key (that the key ends when fingers or Face ID change, and that the passcode is refused, have not been checked): an EC P-256 key in the Secure Enclave, `biometryCurrentSet`, no passcode fallback.

### Out of scope for this project

Encrypting notes, protecting against a compromised operating system, protecting against malware with the user's privileges, and protecting Sync accounts.

### Evidence

- Code: `src/` (the `lock-screen.ts`, `logic.ts`, `main.ts`, `settings.ts`, `platform/internals.ts`, `phone-helper.ts`, `helper-auth.ts`).
- Tests: `test/` unit tests and `test/container/` Linux container run.
- The maintainer checks released versions on real Windows, macOS, iOS and Android devices. That is ordinary use: the attacks in the table were not tried there, and Linux is not checked on a device.
- The Android pairing flow was reviewed within the project, by AI agents. There has been no independent third-party security audit. To report a problem, see [SECURITY.md](../SECURITY.md).

## 한국어

### Bitjang이 무엇인가

보관함 하나의 Obsidian 창 전체를 덮는 화면 잠금입니다. 암호화가 아닙니다. 노트는 보관함 폴더 안의 일반 파일로 남습니다.

### 가정

- 공격자가 가진 접근 권한은 표의 첫 열에 적힌 것까지입니다.
- Obsidian, 운영체제, Android Keystore, iOS Secure Enclave는 문서대로 동작합니다.
- 사용자는 플러그인을 켜 두고 Obsidian을 제한 모드로 실행하지 않습니다.

### 공격자별 표

| 공격자 | 막는가 | 근거와 메모 |
|---|---|---|
| 잠긴 화면 앞의 사람(키보드·마우스·터치) | 예 | 모든 창을 덮고 나머지 화면은 비활성, 단축키 가로챔(`src/lock-screen.ts`). 컨테이너 자동 시험(`test/container`, CI가 아니라 손으로 실행)이 이 동작을 확인합니다. |
| 다른 프로그램으로 파일을 읽거나 보관함·디스크를 복사하는 사람 | **아니오** | 암호화가 없습니다. 가장 큰 오해 지점이라 README 표 맨 위에 둡니다. |
| 보관함을 연 채 잠그지 않고 둔 컴퓨터 앞의 사람(절전에서 깨우거나 OS 화면 잠금을 푼 뒤 포함) | 자동 잠금 시간이 지난 뒤에만 | 절전과 OS 화면 잠금은 보관함을 잠그지 않습니다. Obsidian에서 마지막으로 입력한 때부터 자동 잠금 시간이 지나면 잠기며, 몇 초마다, 창으로 돌아올 때, 첫 입력에서 확인합니다(`src/main.ts`의 `checkIdle`). 그 시간이 지나기 전의 입력은 누가 했든 시간을 다시 잽니다. 자동 잠금을 끄면 잠기지 않습니다. 자리를 비울 때는 **지금 잠그기**나 OS 화면 잠금을 쓰세요. |
| 플러그인을 끌 수 있는 사람(제한 모드, 폴더 삭제, 개발자 도구) | 아니오 | README에 적혀 있습니다. |
| 잠금이 풀린 상태의 다른 플러그인, `obsidian://`, CLI, 위젯, Local REST API | 아니오 | 잠금 화면을 거치지 않습니다. |
| 잠긴 휴대폰에서 Obsidian의 바깥 진입점(빠른 설정 타일, `obsidian://new`)을 쓰는 사람 | **아니오** | Android 에뮬레이터에서 `obsidian://new`와 New note·Daily 타일이 덮개 뒤에서 파일을 만들었고, 빠른 캡처 타일의 설정 화면(Obsidian의 Android 화면이라 플러그인이 덮을 수 없음)에 폴더·노트 이름이 나열되었습니다. |
| 잠긴 휴대폰에서 페이지 위에 그려지는 Obsidian 1.16의 네이티브 컨트롤(막대·알림·메뉴·확인 창·시트)을 쓰는 사람 | 일부 | 덮개가 Obsidian에 막대를 숨기게 하고, 새 알림은 페이지 안에 두며, 나머지는 주기적으로 그리고 창이 열릴 때 닫습니다(`src/platform/internals.ts`). 모두 문서화되지 않은 동작입니다. Android 16 에뮬레이터에서 확인: 시작하는 동안 막대가, 새 창으로 열리는 시트는 0.0몇 초 동안 보일 수 있습니다. 코드에 근거한 판단이며 재지는 않음: 주기적 확인으로만 닿는 것(메뉴, 확인 창, 이미 떠 있던 알림)은 최대 약 0.25초, 플러그인이 비밀번호를 아직 읽지 못한 동안에는 더 오래 보일 수 있습니다. iPhone에서 직접 확인: 막대와 사이드바가 숨겨진 채이고, 열어 둔 빠른 전환기가 위에 남지 않으며, 알림이 덮개 위에 뜨지 않고, 해제하면 막대가 돌아옵니다. Android 휴대폰에서는 콜드 스타트와 해제를 녹화한 영상으로 확인: 빈 화면 위에 막대가 0.5초 미만 보인 뒤 잠긴 동안 숨겨졌고, 해제하면 돌아왔습니다. 태블릿은 확인하지 않았습니다. |
| 플러그인 로드 전 순간 | 일부 | 컴퓨터: `styles.css`가 시작 스냅샷을 비움(비공개 동작에 의존). 휴대폰: `bitjang-mobile-startup.css`를 켠 경우만. Linux 컨테이너에서 측정했고, 메인테이너가 실제 기기에서 확인합니다. |
| 잠금이 풀린 상태의 휴대폰 미리보기: Android 최근 앱, iOS 앱 전환기 | **아니오: 노트가 보임** | 미리보기는 OS가 만들며 플러그인이 그 안의 노트를 가리지 못합니다. Android는 에뮬레이터에서 재현, iOS는 iPhone 16e에서 확인. |
| Sync 계정이나 `data.json`을 가진 사람 | 해시 노출 | 비밀번호 해시를 오프라인으로 공격할 수 있습니다. 새 비밀번호는 출력 가능한 ASCII 8자 이상입니다. 이전 버전에서 정한 4~7자는 계속 쓸 수 있고 약합니다. 흔한 비밀번호 차단 목록은 없습니다. |
| 잠금이 풀린 보관함 앞에서 비밀번호를 바꾸거나 도우미 앱을 연결하려는 사람 | 일부 | 설정이 현재 비밀번호나 새 기기 인증을 요구하며, 방금 열었다는 것은 인정하지 않습니다(`src/logic.ts`의 `proofNeeded`, `src/main.ts`의 `proveOwner`). 파일에 확인한 것과 다른 비밀번호가 있으면 저장하지 않고, 확인 중에 잠기면 버립니다. 비밀번호가 없거나, 읽을 수 없는 비밀번호이고 기기 인증도 없으면 묻지 않습니다. 자동 잠금·재잠금 설정, 지문·Face ID 해제 끄기, Linux 지문 켜기(OS 계정에 등록된 지문이 필요)는 묻지 않습니다. 플러그인을 끄거나 `data.json`을 고치거나 개발자 도구를 쓸 수 있으면 막지 못합니다. 바뀐 값은 모든 동기화 기기로 퍼집니다. |
| 잠금 화면이나 설정에서 비밀번호 추측 | 느려짐 | 4번까지는 지연이 없고, 5번째부터 30초이며 두 배씩 늘어 최대 5분입니다(`src/logic.ts`의 `delayLeftMs`). 영구 잠금은 없습니다. 해시는 어차피 오프라인으로 대입할 수 있고 주인이 갇히는 비용이 크기 때문입니다. 횟수는 보관함·기기별 로컬 저장소에 두고, 해시를 계산하기 전에 기록하며, 맞는 비밀번호나 비밀번호 변경 때 0이 됩니다. 4자 미만이거나 ASCII가 아닌 입력은 세지 않습니다. 기기 인증은 지연 대상이 아니고 횟수를 초기화하지 않습니다. 개발자 도구나 앱 데이터 삭제로 초기화할 수 있고, 시계를 앞으로 돌리면 대기가 줄어듭니다. |
| 자기 키를 내미는 위조 `obsidian://bitjang?op=offer` 링크(어떤 앱·웹 페이지든) | 대부분 | 연결 창이 열려 있고, 사용자가 그 키와 함께 온 숫자의 코드를 세 개 중에서 골라야만 받습니다. 고르는 기회는 창마다 한 번이며, 틀리게 고르거나 "여기에 없음"을 누르면 끝납니다. 그 전에 다른 키가 하나 더 오면 아무것도 연결하지 않고 끝냅니다. 창을 다시 열면 기회가 새로 생깁니다. 도우미는 숫자를 새로 뽑으므로(길어야 약 5분 유지) 예전에 본 공개키만으로는 맞는 코드의 키를 준비할 수 없습니다. 고르기는 입력보다 약해서, 비교하지 않고 아무 코드나 누르면 3분의 1로 내밀어진 키가 받아들여집니다. 키는 시험 서명도 통과해야 하며, 공격자의 키는 그 앱이 `bitjang-helper://`까지 받아야 통과합니다. 남는 것: 지금 보내는 링크를 보는 쪽은 같은 코드가 나오는 키와 숫자를 찾아(약 백만 번, 계산으로 몇 초) 먼저 넣을 수 있습니다. 진짜 도우미는 Android에서 Obsidian 패키지로만 보내지만, iOS에서는 Obsidian을 흉내 낸 앱이 링크를 볼 수 있습니다. 붙여넣기 경로는 여전히 키만으로 만든 코드를 씁니다. |
| 연결 창이 열린 채로 잠금 해제된 휴대폰을 다른 사람이 집는 경우 | 일부 | 연결 전이면 창을 연 때부터 최대 2분 동안 재잠금과 자동 잠금이 적용되지 않습니다(도우미 앱에서 코드를 가져올 시간). 재잠금이 "즉시"여도 보관함은 두고 간 그대로 열려 있습니다. 창을 닫거나 키가 연결되면 끝나고, 다시 벗어나거나 바깥에서 링크가 와도 늘어나지 않습니다. 창을 다시 열면 새로 2분이지만, 그러려면 보관함이 이미 열려 있어야 합니다. |
| 재잠금과 자동 잠금을 모두 끈 휴대폰을 다른 사람이 집는 경우 | **아니오** | 사용자가 고른 설정입니다. 기본값은 1분 뒤 재잠금입니다. Obsidian이 켜져 있는 동안은 "지금 잠그기"를 쓰기 전까지 열려 있습니다. 기기별 값을 쓰지 않으면 두 값은 동기화됩니다. |
| 컴퓨터의 로그인 암호나 Windows PIN을 아는 사람 | 스위치를 끈 경우만 | Touch ID와 Windows Hello 창이 그것을 받으며, 그 인증으로 예비 비밀번호도 새로 정할 수 있습니다. **Touch ID / Windows Hello로 열기**는 보관함·기기별로 끌 수 있고(기본 켬), 예비 비밀번호가 있는 동안에는 다시 켜려면 그것을 입력해야 합니다. 이 컴퓨터에만 적용됩니다. 같은 보관함을 동기화하는 다른 기기를 그 기기의 인증으로 열 수 있는 사람은 거기서 새 예비 비밀번호를 정할 수 있고, Sync로 여기에 옵니다. 저장된 비밀번호를 읽을 수 없는 동안에는 꺼 두었어도 나타납니다. 보관함이나 앱 파일을 고칠 수 있으면 막지 못합니다. |
| `bitjang-helper://` 링크를 처리하는 다른 Android 앱 | 일부 | 사용자는 도우미에 보이는 6자리 코드를 고르거나(붙여넣기는 비교) 합니다. 코드는 약 20비트라 의도적 공격을 막지 못합니다. 시험 서명은 `bitjang-helper://` 호출을 받는 쪽이 내밀어진 키의 개인키를 가졌다는 것만 보여 줍니다. 호출을 받지 못하는 쪽이 바꿔 넣은 키는 걸러지지만, 호출을 받는 가짜는 걸러지지 않습니다(다음 행). 연결 중 앱 선택창이 뜨면 다른 앱이 링크를 처리한다는 뜻이며 README는 중단하라고 안내합니다. 도우미 앱이 진짜인지 플러그인이 증명할 수는 없습니다. |
| `bitjang-helper://`를 자기 것이라 하는 앱이 "Obsidian용 빗장 열기" 버튼의 링크를 받아 도우미인 척함 | 아니오(수용) | 자기 키를 담은 닮은 화면을 띄우고, 사용자가 그 코드를(가짜의 화면과 비교해) 고르면 시험 서명을 통과해 이후 생체 인증 없이 서명할 수 있습니다. Android는 앱 선택창이 뜰 수 있고(진짜 도우미가 없거나 기본 앱이 정해져 있으면 안 뜸), iOS는 뜨지 않습니다. 피해에는 악성 앱 설치와 잠금 화면 앞의 휴대폰 소지자가 필요합니다. 작성자 판단으로 범위 밖입니다. Bitjang은 휴대폰을 집어 든 사람을 막는 화면 잠금이고 노트는 암호화하지 않으므로, 이 플러그인을 노린 앱을 심을 수 있는 공격자는 방어 대상이 아닙니다. 홈 화면이나 앱 목록에서 직접 열면 이 경로는 없습니다. |
| iOS: `bitjang-helper://`나 `obsidian://`를 자기 것이라 하는 앱(도우미 앱. 기기에서는 정상 사용만 시험했고 이 공격들은 시험 안 함) | 일부 | iOS는 링크를 받을 앱을 지정할 수 없고, 호출한 앱은 같은 개발 팀의 앱에만 알려 줍니다. **연결할 때:** `bitjang-helper://`를 받는 가짜의 키를 사용자가 고르거나 붙여넣으면(열기 버튼, 가짜 앱, 코드를 맞춘 채 바꿔치기) 시험 서명을 통과하고 이후 Face ID 없이 서명할 수 있으며 앱 선택창은 뜨지 않습니다. 진짜 키로 연결한 뒤에는 가짜 도우미가 서명하지 못하지만 확인을 실패시키거나 예비 비밀번호를 물을 수 있습니다. Obsidian을 흉내 낸 앱은 답(논스·보관함 이름 하나에 대한 서명, 플러그인은 2분 안에 한 번만 받음)을 받을 수 있습니다. 어떤 앱이든, 또는 Safari 확인을 거친 웹 페이지든 도우미의 Face ID 창을 띄울 수 있습니다. Face ID 대체 외모를 추가할 때 키가 무효가 되는지는 알 수 없습니다. `ios/README.md` 참고. |
| 도우미 앱이 있는 휴대폰 분실 | 다루지 않음 | 키는 그 폰에만 있고 플러그인이 원격으로 폐기할 수 없습니다. 폰의 화면 잠금과 원격 초기화에 의존하고 비밀번호를 바꾸세요. |
| `data.json`의 읽을 수 없는 `password` 항목(손상 또는 더 새 버전의 형식) | 잠금 유지 | 어떤 비밀번호도 열지 못하며, 설정된 기기 인증(Touch ID, Windows Hello, Face ID, 도우미·Linux 지문)만 열 수 있습니다. 잠금 화면이 복구 방법을 보여 줍니다. 그 항목은 고쳐 쓰지 않고 더 새 파일은 덮어쓰지 않습니다. 더 새 형식(`v`가 1보다 큼)의 파일에 이 버전이 읽을 수 있는 비밀번호가 없어도 같게 다룹니다. 현재 형식의 파일에서 항목이 없거나 `null`이면 여전히 "비밀번호 없음"입니다. |
| 비어 있거나 JSON으로 읽히지 않는 `data.json`, 또는 플러그인이 시작·잠금·재잠금하는 동안의 예상하지 못한 오류(예: 비밀번호 확인·덮개가 동작하지 않음, `data.json` 읽기 실패) | 잠그지 않음(알려진 한계) | 열 수 없는 잠금이 더 나쁘다는 설계입니다(메인테이너의 결정. 예: 보관함이 Android 앱 전용 저장소에 있을 때). 잠그지 않거나 덮개를 걷고 알림을 띄웁니다. 보관함 파일을 고칠 수 있는 사람은 `data.json`을 지워도 같은 결과이며, 실제 노출은 Sync나 쓰는 도중의 강제 종료로 잘린 파일이 있는 채 시작해 한 번 열리는 경우입니다. 잠금이 켜져 있으면 새 비밀번호를 정할 때만 그런 파일을 덮어씁니다. |
| 플러그인이 실행되지 않음(제한 모드, 끔, 또는 Obsidian 업데이트 등으로 로드 실패) | 아니오 | 잠금이 없고 Bitjang은 알림도 띄울 수 없습니다. |
| Linux 지문(`fprintd`, 실험적, 지문이 등록되어 있으면 기본 켜짐) | 기기에서 시험 안 함 | 고정 절대 경로의 `fprintd-list`와 `fprintd-verify -f any`를 실행합니다(`PATH` 안 씀, root 소유가 아니거나 그룹·다른 사용자가 쓸 수 있는 파일은 거부). 셸 없음, 환경 변수는 `LC_ALL=C`와 `LANG=C`뿐(`DBUS_SYSTEM_BUS_ADDRESS` 같은 것을 물려받지 않아 돌려 놓을 수 없음), 시간 제한 10초·30초. 성공은 종료 코드 0이고 마지막 결과 줄이 정확히 `Verify result: verify-match (done)`일 때뿐입니다. OS 사용자 계정에 등록된 지문은 무엇이든 열 수 있으며, 계정 비밀번호를 아는 사람이 나중에 등록한 지문도 포함됩니다. 지문은 비밀번호보다 약합니다. 시스템 창이 없어 센서를 `sudo`·화면 잠금과 나눠 쓰고 대기 중에는 점유합니다. 창을 벗어나거나 숨기거나 닫으면 대기를 멈추지만, Obsidian이 비정상 종료되면 손가락이 닿을 때까지 프로그램이 남을 수 있습니다. 자체 시도 횟수 제한은 없습니다. 센서 품질은 기기마다 다릅니다. 대역 프로그램으로만 시험했습니다. |

### 프로젝트 범위 밖

노트 암호화, 침해된 운영체제에 대한 방어, 사용자 권한으로 도는 악성코드에 대한 방어, Sync 계정 보호.

### 비밀번호 기록

`data.json`에는 `pbkdf2-sha256$600000$<salt>$<hash>`를 문자열 하나로 저장하므로 Sync 병합이 salt와 해시를 갈라놓을 수 없습니다. 비밀번호는 저장하지 않습니다. Android 도우미 키: Android Keystore의 EC P-256 서명 키(SHA256withECDSA)로, 강한 생체인증 창을 통과해야만 서명하고 지문이 새로 등록되면 무효가 됩니다(`setInvalidatedByBiometricEnrollment`). iOS 도우미 키(지문·Face ID를 바꾸면 키가 끝나는지, 암호를 거부하는지는 확인하지 않음): Secure Enclave의 EC P-256 키, `biometryCurrentSet`, 암호 대체 없음.

### 근거

- 코드: `src/`(`lock-screen.ts`, `logic.ts`, `main.ts`, `settings.ts`, `platform/internals.ts`, `phone-helper.ts`, `helper-auth.ts`).
- 시험: `test/` 단위 시험과 `test/container/` Linux 컨테이너 시험.
- 메인테이너는 릴리스한 버전을 Windows, macOS, iOS, Android 실제 기기에서 확인합니다. 이는 일반 사용 확인이며, 표의 공격들을 기기에서 시험한 것은 아닙니다. Linux는 기기에서 확인하지 않습니다.
- Android 연결 절차는 프로젝트 안에서 AI 에이전트가 검토했습니다. 독립된 제3자의 보안 감사는 받지 않았습니다. 문제 신고는 [SECURITY.md](../SECURITY.md)를 보세요.
