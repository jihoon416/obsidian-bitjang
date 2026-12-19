# Threat model / 위협 모델

Source of truth for the claims in `README.md` and `SECURITY.md`. The rows rest on the code in this repository, its tests, or a check noted in the row (see "Evidence"). Keep this file and the README tables in sync.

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
| Anyone who can disable the plugin: Restricted mode, deleting the plugin folder, developer tools | No | Documented in the README. |
| Another running plugin while unlocked, `obsidian://` links, CLI, widgets, Local REST API | No | These do not go through the lock screen. |
| The moment before the plugin loads | Partly | Desktop: start-up snapshot blanked by `styles.css`, depends on undocumented behavior. Phone: only with `bitjang-mobile-startup.css` turned on. Measured in a Linux container; the author confirmed it on a Mac, a Windows PC and an Android phone with builds before 0.1.1. |
| Android recent-apps preview while unlocked | No | Reproduced on an emulator. The OS controls the preview. |
| Whoever holds the Sync account or `data.json` | Hash exposed | The password hash can be attacked offline. Minimum length is 4 printable ASCII characters, so short passwords are weak against this. |
| Whoever can change the password on any device | No | The old password is not asked for (`src/settings.ts`); the change reaches every synced device. |
| Guessing the password at the lock screen | No limit | No delay or lockout exists today (no attempt counter in `src`). Verification is PBKDF2-SHA256, 600,000 iterations, one at a time. |
| Another Android app that handles `bitjang-helper://` links | Partly | The key is pasted by hand, not delivered by link. The 6-digit check code is about 20 bits and does not stop a deliberate attack. What protects pairing is the test signature, which only the real private key can produce. An app chooser during pairing means another app handles the link; the README says to stop. The plugin cannot prove the helper app is genuine. |
| iOS: an app that claims `bitjang-helper://` or `obsidian://` (helper app, experimental; on a device only ordinary use has been tried, none of the attacks here) | Partly | iOS has no way to name the receiver of a link and names the caller only to apps of the same team. **Pairing:** if the user pastes an impostor's key (copied from a fake app, or swapped on the clipboard with a matching 6-digit code, which does not stop a deliberate attack), an impostor that receives `bitjang-helper://` passes the test signature and can then sign without Face ID; unlike Android, no app chooser appears. Needs a malicious app installed that wins the scheme. After pairing with the real key, an impostor helper cannot sign, but can fail the check or ask for the backup password. An impostor Obsidian can receive the answer, a signature over one nonce and vault name that the plugin accepts once within two minutes. Any app, or a web page after Safari's confirmation, can raise the helper's Face ID prompt. Whether adding a Face ID alternate appearance ends the key is unknown. See `ios/README.md`. |
| iOS app switcher while unlocked | **Not verified, assume no** | The plugin covers the notes when the page is reported hidden. iOS takes the switcher picture as the app goes to the background and may not repaint in time; while the switcher is opened over a running app, the plugin gets no such event. Only a device can show what is visible. |
| Lost phone with the helper app | Not handled | The key lives only on that phone, and the plugin cannot revoke it remotely. Rely on the phone's screen lock and remote wipe, and change the password. |
| A `password` entry in `data.json` that cannot be read (damaged, or a format of a newer version) | Stays locked | The lock stays on, no password opens it, and only Touch ID, Windows Hello, or the helper fingerprint can, where set up. The lock screen shows the recovery steps (restore or delete `data.json`, update the plugin, device authentication). The entry is never rewritten and a newer file is never overwritten. An absent or `null` password in a file of the current layout still means "no password set". A file of a newer layout version (`v` above 1) with no password this version can read is treated the same way as an unreadable one, because the newer version may keep the password under another key. |
| `data.json` that is empty or not valid JSON, or any unexpected error while the plugin starts, locks, or locks again (for example password checking or the cover not working, or reading `data.json` failing) | Fails open (known limitation) | By design, a lock that cannot be opened is worse (for example on Android with the vault in the app's private storage). The plugin does not lock, or removes the cover, and shows a notice. With invalid JSON there is no way to tell whether a password was set. Not changed for now, a documented limitation (the author's decision). Whoever can edit the vault files can also delete `data.json` (same effect), so this is no new gap for that attacker; the real exposure is accidental: a file cut off by Sync or by a crash while writing, seen at start-up, opens the vault once. A save never overwrites such a file while a lock is on, except to set a new password. |
| The plugin does not run (Restricted mode, turned off, or it fails to load, for example after an Obsidian update) | No | There is no lock, and Bitjang cannot show a notice. |
| Linux fingerprint (`fprintd`, experimental, on by default when a finger is enrolled) | Not tested on hardware | Runs `fprintd-list` and `fprintd-verify -f any` from fixed absolute paths (never `PATH`; files not owned by root or writable by group or others are refused), no shell, an environment of only `LC_ALL=C` and `LANG=C` (nothing inherited, so `DBUS_SYSTEM_BUS_ADDRESS` and `HOME` cannot redirect them), 10 s and 30 s time limits. Success needs exit code 0 and a last line of exactly `Verify result: verify-match (done)`. Any finger enrolled for the OS user opens the vault, including one enrolled later by someone who knows the account password. There is no system dialog: the sensor is shared with `sudo` and the screen lock and is held while waiting; leaving, hiding, or closing the window stops the wait, but a crash of Obsidian may leave the program waiting until a finger touches the sensor. No retry limit of its own. Users who turned it on and then off in an earlier version have it on again. Sensor quality differs by device. Only tested with stand-in programs. A fingerprint is a weaker method than the password. |

### Password record

`data.json` holds `pbkdf2-sha256$600000$<salt>$<hash>` in a single string, so a Sync merge cannot split salt and hash. The password is never stored. Android helper key: an EC P-256 signing key (SHA256withECDSA) in the Android Keystore, signs only after a strong-biometric prompt, invalidated when a fingerprint is added (`setInvalidatedByBiometricEnrollment`). iOS helper key (on a device, only key creation and signing after Face ID have been seen): an EC P-256 key in the Secure Enclave, `biometryCurrentSet`, no passcode fallback.

### Out of scope for this project

Encrypting notes, protecting against a compromised operating system, protecting against malware with the user's privileges, and protecting Sync accounts.

### Evidence

- Code: `src/` (the `lock-screen.ts`, `logic.ts`, `main.ts`, `settings.ts`, `platform/internals.ts`, `phone-helper.ts`, `helper-auth.ts`).
- Tests: `test/` unit tests and `test/container/` Linux container run.
- Real-device checks (Mac, Windows, Android) were done by the author, on builds before 0.1.1.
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
| 잠긴 화면 앞의 사람(키보드·마우스·터치) | 예 | 모든 창을 덮고 나머지 화면은 비활성, 단축키 가로챔(`src/lock-screen.ts`). 컨테이너 자동 시험(`test/container`)이 이 동작을 확인합니다. |
| 다른 프로그램으로 파일을 읽거나 보관함·디스크를 복사하는 사람 | **아니오** | 암호화가 없습니다. 가장 큰 오해 지점이라 README 표 맨 위에 둡니다. |
| 플러그인을 끌 수 있는 사람(제한 모드, 폴더 삭제, 개발자 도구) | 아니오 | README에 적혀 있습니다. |
| 잠금이 풀린 상태의 다른 플러그인, `obsidian://`, CLI, 위젯, Local REST API | 아니오 | 잠금 화면을 거치지 않습니다. |
| 플러그인 로드 전 순간 | 일부 | 컴퓨터: `styles.css`가 시작 스냅샷을 비움(비공개 동작에 의존). 휴대폰: `bitjang-mobile-startup.css`를 켠 경우만. Linux 컨테이너에서 측정했고, 작성자가 0.1.1 이전 빌드로 Mac·Windows·Android 실기에서 확인했습니다. |
| 잠금이 풀린 상태의 Android 최근 앱 미리보기 | 아니오 | 에뮬레이터에서 재현. 미리보기는 OS가 정합니다. |
| Sync 계정이나 `data.json`을 가진 사람 | 해시 노출 | 비밀번호 해시를 오프라인으로 공격할 수 있습니다. 최소 4자 ASCII이므로 짧은 비밀번호는 약합니다. |
| 어느 기기에서든 비밀번호를 바꿀 수 있는 사람 | 아니오 | 이전 비밀번호를 묻지 않고(`src/settings.ts`) 바뀐 값이 모든 동기화 기기로 퍼집니다. |
| 잠금 화면에서 비밀번호 추측 | 제한 없음 | 현재 지연·잠김이 없습니다(`src`에 시도 횟수 카운터 없음). 검증은 PBKDF2-SHA256 600,000회, 한 번에 하나. |
| `bitjang-helper://` 링크를 처리하는 다른 Android 앱 | 일부 | 키는 링크가 아니라 직접 붙여넣습니다. 6자리 확인 코드는 약 20비트라 의도적 공격을 막지 못합니다. 연결을 지키는 것은 진짜 개인키만 만들 수 있는 시험 서명입니다. 연결 중 앱 선택창이 뜨면 다른 앱이 링크를 처리한다는 뜻이며 README는 중단하라고 안내합니다. 도우미 앱이 진짜인지 플러그인이 증명할 수는 없습니다. |
| iOS: `bitjang-helper://`나 `obsidian://`를 자기 것이라 하는 앱(도우미 앱, 실험적. 기기에서는 정상 사용만 시험했고 이 공격들은 시험 안 함) | 일부 | iOS는 링크를 받을 앱을 지정할 수 없고, 호출한 앱은 같은 개발 팀의 앱에만 알려 줍니다. **연결할 때:** 사용자가 가짜의 키를 붙여넣으면(가짜 앱에서 복사했거나, 6자리 코드를 맞춘 채 클립보드가 바뀐 경우. 코드는 의도적 공격을 못 막음) `bitjang-helper://`를 받는 가짜가 시험 서명을 통과하고 이후 Face ID 없이 서명할 수 있습니다. Android와 달리 앱 선택창이 뜨지 않습니다. 스킴을 가져간 악성 앱이 설치돼 있어야 합니다. 진짜 키로 연결한 뒤에는 가짜 도우미가 서명하지 못하지만 확인을 실패시키거나 예비 비밀번호를 물을 수 있습니다. Obsidian을 흉내 낸 앱은 답(논스·보관함 이름 하나에 대한 서명, 플러그인은 2분 안에 한 번만 받음)을 받을 수 있습니다. 어떤 앱이든, 또는 Safari 확인을 거친 웹 페이지든 도우미의 Face ID 창을 띄울 수 있습니다. Face ID 대체 외모를 추가할 때 키가 무효가 되는지는 알 수 없습니다. `ios/README.md` 참고. |
| 잠금이 풀린 상태의 iOS 앱 전환기 | **확인 안 됨, 가려지지 않는다고 가정** | 플러그인은 화면이 숨겨졌다고 알려질 때 노트를 가립니다. iOS는 백그라운드로 갈 때 전환기 그림을 찍으며 그 전에 다시 그려지지 않을 수 있고, 실행 중인 앱 위로 전환기를 열 때는 플러그인에 그런 신호가 오지 않습니다. 실제 기기에서만 확인할 수 있습니다. |
| 도우미 앱이 있는 휴대폰 분실 | 다루지 않음 | 키는 그 폰에만 있고 플러그인이 원격으로 폐기할 수 없습니다. 폰의 화면 잠금과 원격 초기화에 의존하고 비밀번호를 바꾸세요. |
| `data.json`의 읽을 수 없는 `password` 항목(손상 또는 더 새 버전의 형식) | 잠금 유지 | 잠금을 유지하고 어떤 비밀번호도 열지 못하며, 설정된 Touch ID, Windows Hello, 도우미 지문만 엽니다. 잠금 화면이 복구 방법(`data.json` 복원·삭제, 플러그인 업데이트, 기기 인증)을 보여 줍니다. 그 항목은 고쳐 쓰지 않고 더 새 파일은 덮어쓰지 않습니다. 현재 형식의 파일에서 항목이 없거나 `null`이면 여전히 "비밀번호 없음"입니다. 더 새 형식(`v`가 1보다 큼)의 파일에 이 버전이 읽을 수 있는 비밀번호가 없으면 읽을 수 없는 항목과 같게 다룹니다. 더 새 버전이 비밀번호를 다른 키에 둘 수 있기 때문입니다. |
| 비어 있거나 JSON으로 읽히지 않는 `data.json`, 또는 플러그인이 시작·잠금·재잠금하는 동안의 예상하지 못한 오류(예: 비밀번호 확인·덮개가 동작하지 않음, `data.json` 읽기 실패) | 잠그지 않음(알려진 한계) | 열 수 없는 잠금이 더 나쁘다는 설계 때문입니다(예: 보관함이 Android 앱 전용 저장소에 있을 때). 잠그지 않거나 덮개를 걷고 알림을 띄웁니다. JSON이 깨졌으면 비밀번호가 있었는지 알 수 없습니다. 지금은 바꾸지 않는 문서화된 한계입니다(작성자 판단). 보관함 파일을 고칠 수 있는 사람은 `data.json`을 지워도 같은 결과이므로 그에게는 새 틈이 아닙니다. 실제 노출은 우발적인 경우입니다. Sync나 쓰는 도중의 강제 종료로 잘린 파일이 있는 채 시작하면 보관함이 한 번 열립니다. 잠금이 켜져 있으면 저장은 그런 파일을 덮어쓰지 않으며, 새 비밀번호를 정할 때만 예외입니다. |
| 플러그인이 실행되지 않음(제한 모드, 끔, 또는 Obsidian 업데이트 등으로 로드 실패) | 아니오 | 잠금이 없고 Bitjang은 알림도 띄울 수 없습니다. |
| Linux 지문(`fprintd`, 실험적, 지문이 등록되어 있으면 기본 켜짐) | 기기에서 시험 안 함 | 고정 절대 경로의 `fprintd-list`와 `fprintd-verify -f any`를 실행합니다(`PATH` 안 씀, root 소유가 아니거나 그룹·다른 사용자가 쓸 수 있는 파일은 거부). 셸 없음, 환경 변수는 `LC_ALL=C`와 `LANG=C`뿐(물려받는 것이 없어 `DBUS_SYSTEM_BUS_ADDRESS`·`HOME`으로 돌려 놓을 수 없음), 시간 제한 10초·30초. 성공은 종료 코드 0이고 마지막 줄이 정확히 `Verify result: verify-match (done)`일 때뿐입니다. OS 사용자 계정에 등록된 지문은 무엇이든 열 수 있으며, 계정 비밀번호를 아는 사람이 나중에 등록한 지문도 포함됩니다. 시스템 창이 없어, 센서를 `sudo`·화면 잠금과 나눠 쓰고 대기 중에는 점유합니다. 창을 벗어나거나 숨기거나 닫으면 대기를 멈추지만, Obsidian이 비정상 종료되면 손가락이 닿을 때까지 프로그램이 남을 수 있습니다. 자체 시도 횟수 제한은 없습니다. 이전 버전에서 켰다가 끈 사용자는 다시 켜집니다. 센서 품질은 기기마다 다릅니다. 대역 프로그램으로만 시험했습니다. 지문은 비밀번호보다 약한 수단입니다. |

### 프로젝트 범위 밖

노트 암호화, 침해된 운영체제에 대한 방어, 사용자 권한으로 도는 악성코드에 대한 방어, Sync 계정 보호.

### 비밀번호 기록

`data.json`에는 `pbkdf2-sha256$600000$<salt>$<hash>`를 문자열 하나로 저장하므로 Sync 병합이 salt와 해시를 갈라놓을 수 없습니다. 비밀번호는 저장하지 않습니다. Android 도우미 키: Android Keystore의 EC P-256 서명 키(SHA256withECDSA)로, 강한 생체인증 창을 통과해야만 서명하고 지문이 새로 등록되면 무효가 됩니다(`setInvalidatedByBiometricEnrollment`). iOS 도우미 키(기기에서는 키 생성과 Face ID 뒤 서명만 확인): Secure Enclave의 EC P-256 키, `biometryCurrentSet`, 암호 대체 없음.

### 근거

- 코드: `src/`(`lock-screen.ts`, `logic.ts`, `main.ts`, `settings.ts`, `platform/internals.ts`, `phone-helper.ts`, `helper-auth.ts`).
- 시험: `test/` 단위 시험과 `test/container/` Linux 컨테이너 시험.
- 실기기 확인(Mac, Windows, Android)은 작성자가 0.1.1 이전 빌드로 했습니다.
- Android 연결 절차는 프로젝트 안에서 AI 에이전트가 검토했습니다. 독립된 제3자의 보안 감사는 받지 않았습니다. 문제 신고는 [SECURITY.md](../SECURITY.md)를 보세요.
