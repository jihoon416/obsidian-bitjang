# Bitjang

<p align="center"><img src="assets/bitjang-hero.png" width="160" alt="Bitjang 아이콘: 기와지붕 아래 두 문짝에 빗장을 지르고 거북 모양 둔테 두 개를 단 보라색 대문"></p>

Touch ID, Windows Hello, 지문으로 여는 Obsidian. 화면 잠금이며 암호화는 아닙니다.

빗장(Bitjang)은 Obsidian 보관함을 열 때 기기의 생체 인증이나 예비 비밀번호를 요구하는 플러그인입니다. 노트를 골라 잠그는 것이 아니라 보관함 창 전체를 잠급니다.

**화면을 덮는 잠금이며 암호화가 아닙니다.** 화면을 보는 사람이 노트를 읽지 못하게 Obsidian 창을 가립니다. 파일은 암호화하지 않으므로, 다른 프로그램으로 보관함 폴더를 열 수 있는 사람은 노트를 읽을 수 있습니다.

비공식 소프트웨어입니다. Obsidian과 제휴·후원·승인 관계가 없습니다.

[English](README.md) · [자세한 동작](docs/details.ko.md) · [위협 모델](docs/threat-model.md#한국어) · [개인정보](PRIVACY.md#한국어) · [보안](SECURITY.md)

> 상태: 초기(0.x) 공개판. 한 사람의 보관함용으로 만들었으며 [Obsidian 커뮤니티 디렉터리](https://community.obsidian.md/plugins/bitjang)에 올라 있습니다.
> 소스와 릴리스: <https://github.com/jihoon416/obsidian-bitjang>

## 플랫폼별 상태

메인테이너는 릴리스한 버전을 Windows, macOS, iOS, Android 실제 기기에서 확인합니다. **Linux는 실제 기기에서 확인하지 않습니다.** 0.1.8의 도우미 앱 새 화면 중 Android의 키 준비 화면, 붙여넣기 예비 방법, 키 버리기 확인창은 메인테이너가 실제 휴대폰에서 확인했습니다. 키 준비 화면에서 연결한 뒤 지문으로 여는 것은 0.1.14에서 확인했습니다. iOS의 새 화면은 아직 시뮬레이터에서만 확인했습니다.

| 플랫폼 | 해제 방법 | 실제 기기 확인 |
|---|---|---|
| macOS | Touch ID(창은 Mac 로그인 암호도 받음, 끌 수 있음), 비밀번호 | 릴리스마다 확인. |
| Windows 11 | Windows Hello(창은 Windows PIN도 받음, 끌 수 있음), 비밀번호 | 릴리스마다 확인. |
| Android | [도우미 앱](#android-지문)을 통한 지문(선택), 비밀번호 | 릴리스마다 확인. |
| Linux | 비밀번호, fprintd 지문(실험적, 지문이 등록되어 있으면 기본 켜짐) | **없음.** 컨테이너 자동 시험만 했고 **지문 기능은 실제 기기에서 돌려 본 적이 없습니다.** |
| iOS | [직접 빌드하는 도우미 앱](#ios-face-id)을 통한 Face ID·Touch ID, 비밀번호 | iPhone에서 확인. iPad와 Touch ID는 시험하지 않음. |

Obsidian 1.13.0 이상이 필요하며, Android 도우미 앱은 Android 11 이상이 필요합니다.

## 보호하는 것과 보호하지 못하는 것

보관함이 잠긴 동안, 컴퓨터 앞에 앉았거나 휴대폰을 든 사람이 화면을 보거나 키보드·마우스·터치로 조작해 노트를 읽는 것을 막습니다. 모든 Obsidian 창을 덮고, 화면을 비활성화하며, 단축키를 막습니다.

### 보호하지 못하는 것

| 경우 | 막는가 | |
|---|---|---|
| 다른 프로그램으로 파일 읽기, 보관함·디스크 복사 | 아니오 | FileVault, BitLocker, 암호화 플러그인을 쓰세요. |
| 플러그인을 끄거나 지울 수 있는 사람 | 아니오 | 제한 모드, 플러그인 폴더 삭제, 개발자 도구, `data.json` 편집. |
| 다른 플러그인, `obsidian://` 링크, CLI, 위젯, 빠른 설정 타일, Local REST API | 아니오 | 잠긴 동안에도 동작합니다. 링크나 타일로 노트를 만들 수 있고, Obsidian의 빠른 캡처 타일(Android) 설정 화면에는 폴더와 노트 이름이 표시됩니다. |
| 플러그인이 로드되기 전의 시작 순간 | 일부 | [시작할 때 노트 가리기](#시작할-때-노트-가리기) 참고. |
| 잠금이 풀린 상태의 Android 최근 앱, iOS 앱 전환기 | 아니오 | 미리보기에 노트가 보입니다. |
| Sync 계정이나 `data.json`을 가진 사람 | 아니오 | 비밀번호 해시를 오프라인으로 공격할 수 있습니다. 짧거나 흔한 비밀번호는 약합니다. |
| 잠금 화면에서 비밀번호 추측 | 느려짐 | 4번 틀린 뒤부터 대기, 최대 5분. 영구 잠금은 없습니다. |
| 휴대폰에서 Obsidian 1.16의 네이티브 막대·메뉴·확인 창·알림(기본으로 켜짐) | 일부 | 숨기거나 닫거나 잠금 화면 아래에 둡니다. iPhone, Android 휴대폰, Android 에뮬레이터에서 확인했습니다. Android에서는 Obsidian이 시작하는 동안 막대가 잠깐 보일 수 있습니다. 문서화되지 않은 동작을 쓰므로 Obsidian 업데이트로 깨질 수 있습니다. **Bitjang 0.1.10 이하는 여기서 잠금을 우회할 수 있으니 업데이트하세요.** |

휴대폰의 악성 앱을 포함한 나머지 경우는 [위협 모델](docs/threat-model.md#한국어), 작은 한계는 [알려진 한계](docs/details.ko.md#알려진-한계)에 있습니다.

**일부러 열어 두는 경우가 둘 있습니다.** `data.json`이 올바른 JSON이 아니거나(예: 동기화가 중간에 끊김) 플러그인에서 예상하지 못한 오류가 나면, 열 수 없는 잠금이 더 나쁘므로 알림을 띄우고 잠그지 않습니다. 플러그인이 아예 실행되지 않으면 잠금도 알림도 없습니다. Obsidian이나 플러그인을 업데이트한 뒤에는 잠금 화면이 뜨는지 확인하세요.

## 설치

보관함과 기기마다 따로 설정합니다. 먼저 Sync를 쓰지 않는 시험용 보관함에서 써 보세요.

1. Obsidian의 설정 → 커뮤니티 플러그인에서 제한 모드를 끕니다.
2. **탐색**을 눌러 **Bitjang**을 검색해 설치하고 켭니다. 새로 올라온 플러그인은 앱에 보이기까지 24시간까지 걸릴 수 있습니다. 아직 안 보이면 아래처럼 직접 설치하세요.
3. Bitjang 설정에서 출력 가능한 ASCII 8자 이상의 비밀번호를 정합니다. 정하기 전에는 잠기지 않습니다. (이전의 4~7자 비밀번호는 계속 쓸 수 있습니다.)

**직접 설치하려면:**

1. [최신 릴리스](https://github.com/jihoon416/obsidian-bitjang/releases/latest)에서 `main.js`, `manifest.json`, `styles.css`를 받습니다([검증 방법](docs/details.ko.md#다운로드-검증)).
2. `<보관함>/<설정 폴더>/plugins/bitjang/`에 복사합니다(설정 폴더는 보통 `.obsidian`).
3. Obsidian의 설정 → 커뮤니티 플러그인에서 제한 모드를 끄고 **Bitjang**을 켭니다. 그다음 위 3번처럼 비밀번호를 정합니다.

휴대폰·태블릿에서는 설정 폴더가 숨김 폴더라 접근이 어려울 수 있습니다. 컴퓨터에서 파일을 복사하고 [Obsidian Sync](#obsidian-sync와-다른-기기)로 옮기세요. 휴대폰에서 직접 복사하는 방법은 시험하지 않았습니다.

**업데이트:** Obsidian의 설정 → 커뮤니티 플러그인에서 **업데이트 확인**을 눌러 Bitjang을 업데이트합니다. 직접 업데이트하려면 세 파일을 바꾸고 `data.json`은 둡니다. 어느 쪽이든 그다음 Obsidian을 완전히 닫았다 열어 잠금 화면을 확인하세요. 도우미 앱은 설치한 곳에서 업데이트하세요.

## 사용

- **해제.** macOS·Windows는 Obsidian을 시작할 때 생체 인증 창이 뜹니다. 끝나지 않으면 잠금 화면의 버튼을 누르세요. 비밀번호는 "비밀번호 사용"에 있습니다. 설정에서 Touch ID·Windows Hello를 끈 컴퓨터에서는 비밀번호만 묻습니다.
- **자동 잠금**은 10분 동안 입력이 없을 때입니다(변경·끄기 가능). **지금 잠그기**는 왼쪽 리본의 자물쇠 아이콘이나 **지금 잠그기** 명령입니다.
- **휴대폰·태블릿**은 1분 넘게 백그라운드에 있어도 다시 잠깁니다(즉시~5분, 또는 끔). 도우미 앱을 연결하는 동안에는 [최대 2분](docs/details.ko.md#도우미-앱을-연결하는-동안) 잠금을 멈춥니다.
- **비밀번호 변경**에는 현재 비밀번호나 새 생체 인증이 필요합니다.
- **틀린 비밀번호**는 5번째부터 기다려야 합니다. 생체 인증은 지연되지 않습니다.

기기별 값, Linux 지문 등은 [자세한 동작](docs/details.ko.md)에 있습니다.

### 시작할 때 노트 가리기

- **컴퓨터:** 자동입니다(새 버전 설치 직후 첫 시작에는 이전 화면이 한 번 보일 수 있음).
- **Android:** 비밀번호가 설정되면 플러그인이 아래 CSS 스니펫을 만들고 한 번 켭니다. Bitjang 설정에서 끌 수 있습니다.
- **iOS:** [`bitjang-mobile-startup.css`](bitjang-mobile-startup.css)를 `<보관함>/<설정 폴더>/snippets/`에 복사하고 설정, 모양, CSS 스니펫에서 켭니다.

Obsidian의 비공개 동작에 의존하므로 업데이트로 깨질 수 있습니다.

```css
/* Bitjang, phones: hide Obsidian's preview of the last note while plugins load.
   On Android the plugin adds this file to <vault>/.obsidian/snippets/ and turns it on once
   when a password is set. Turn it off or on in the Bitjang settings, or under Appearance. */
.app-container.mod-loading .workspace {
	visibility: hidden;
	opacity: 0;
}
```

## Android 지문

플러그인은 Android 생체 인증을 직접 부를 수 없어, 작은 도우미 앱 **Obsidian용 빗장**(`io.github.jihoon416.bitjang`, 소스는 `android/`)이 지문을 확인하고 요청에 서명합니다. 선택 사항입니다. **플러그인은 이 앱을 내려받거나 설치하지 않습니다.** 앱의 권한은 `USE_BIOMETRIC` 하나이고 인터넷 권한이 없습니다. Android가 강한 생체 인증으로 분류하는 지문만 됩니다(얼굴만 쓰는 잠금 해제나 기기 PIN은 안 됨).

### 1. 앱 받기

Google Play에는 비공개 테스트만 있어 아직 공개되지 않았고, F-Droid에는 없습니다. [GitHub 릴리스](https://github.com/jihoon416/obsidian-bitjang/releases)에서 APK를 받고 [서명 인증서를 확인](docs/details.ko.md#다운로드-검증)하세요. 다른 곳에서 받은 앱은 서명이 다를 수 있습니다. 지우고 다시 연결하세요.

### 2. APK 설치

휴대폰에서 APK를 열어 해당 출처의 설치를 허용하거나, `adb install -r bitjang-helper.apk`를 실행한 뒤 **USB 디버깅을 끄세요**(켜 두면 컴퓨터가 Obsidian을 조작해 잠금을 없앨 수 있습니다). Samsung은 설치하거나 업데이트할 때 Auto Blocker를 껐다가 다시 켭니다. 보안 폴더를 쓰면 Obsidian 옆에 설치합니다. 릴리스 APK의 패키지 이름과 서명 키는 Google의 [Android 개발자 인증](https://developer.android.com/developer-verification)에 등록되어 있습니다. Google은 등록된 앱의 설치 과정은 그대로라고 안내하므로, 이 인증 때문에 단계가 늘지는 않을 것입니다.

### 3. 연결

1. 휴대폰에 지문을 등록하고 플러그인 비밀번호를 정합니다.
2. Bitjang 설정의 "지문으로 열기 (이 휴대폰)"에 비밀번호를 입력하고 "연결"을 누릅니다.
3. 도우미 앱을 열고("Obsidian용 빗장 열기"나 앱 목록. 처음에는 "키 만들기") 6자리 코드를 확인한 뒤 "이 코드로 연결하기"를 누릅니다.
4. Obsidian에서 세 개 중 같은 코드를 누릅니다(없으면 "여기에 없음"). 센서를 한 번 터치합니다.

연결 창을 연 때부터 2분 안에 마치세요. 넘기면 잠금을 풀고 다시 시작합니다. 아무것도 도착하지 않거나 도우미가 1.8 미만이면 [붙여넣어 연결](docs/details.ko.md#연결-동작)하세요.

> **앱 선택창이 뜨면 중단하세요.** 다른 앱이 `bitjang-helper` 링크를 처리한다는 뜻입니다. 그 앱을 지우고 다시 연결하세요. 플러그인은 도우미가 진짜인지 증명하거나 흉내 낸 앱을 알아챌 수 없으므로 믿는 곳에서만 설치하세요. 도우미를 흉내 낸 앱은 "열기" 버튼의 링크를 가로챌 수 있고, 그 코드를 고르면 지문 없이 열 수 있게 됩니다. 앱 목록에서 직접 열면 피할 수 있습니다. ([위협 모델](docs/threat-model.md#한국어))

**연결한 뒤:** 지문을 여러 번 틀리면 휴대폰 자체가 잠길 수 있습니다. 새 지문 등록, 도우미 앱의 데이터 삭제·재설치는 키를 무효로 만듭니다([복구](#복구)). 새 지문을 등록한 뒤에는 잠금 화면에 **열고 다시 연결**이 나타납니다. 잃어버린 휴대폰의 키는 플러그인이 폐기할 수 없으니 원격 초기화를 하고 비밀번호를 바꾸세요.

## iOS Face ID

도우미 앱은 App Store에도 릴리스 첨부에도 없습니다. Mac의 Xcode와 본인 Apple ID로 [직접 빌드](ios/README.md#build-and-install)합니다. 무료 Apple ID는 7일 뒤 앱이 열리지 않아 다시 설치해야 하며, 비밀번호는 계속 쓸 수 있습니다. 플러그인 0.1.5 이상(코드로 연결은 0.1.6 이상)이 필요합니다.

연결은 Android와 같습니다. Bitjang 설정의 "Face ID·Touch ID로 열기 (이 기기)"에서 합니다.

**쓰기 전에 알아 두세요.** iOS는 앱 선택창을 띄우지 않으므로, 도우미를 흉내 낸 악성 앱이 연결되면 Face ID 없이 열 수 있습니다. Face ID에 대체 외모를 추가하면 키가 무효가 되는지는 알 수 없습니다. 진짜 도우미는 비밀번호를 묻지 않습니다. [자세히](ios/README.md#security-and-what-ios-does-not-allow).

## Obsidian Sync와 다른 기기

Sync가 무엇을 옮길지는 기기마다 정하므로 **각 기기의** 설정, Sync에서 맞추세요.

- **설치한 커뮤니티 플러그인 목록:** 켭니다. 플러그인 파일과 비밀번호 해시(`data.json`)가 옮겨집니다.
- **활성화한 커뮤니티 플러그인 목록:** 끄는 것을 권합니다. 켜면 한 기기에서 플러그인을 끌 때 모두 꺼집니다. 기기마다 직접 켭니다.

그 뒤 Obsidian을 다시 시작합니다. 새 기기는 동기화되고 플러그인을 켜기 전까지 잠기지 않습니다. 다른 잠금 플러그인을 함께 쓰면 두 번 잠깁니다.

## 복구

| 상황 | 방법 |
|---|---|
| 비밀번호를 잊었고 이 기기에서 생체 인증이 됨(Linux 포함) | 생체 인증으로 열고, 현재 비밀번호를 비워 둔 채 새로 정합니다. |
| 비밀번호를 잊음, 생체 인증 없는 컴퓨터(설정에서 끈 컴퓨터 포함) | `<설정 폴더>/plugins/bitjang/data.json`을 삭제합니다(아래 경고). |
| 비밀번호를 잊음, 생체 인증 없는 휴대폰 | 생체 인증이 되는 기기에서(또는 컴퓨터에서 `data.json`을 지운 뒤) 새로 정하면 Sync로 잠금 화면에 전달됩니다. |
| "저장된 비밀번호를 읽을 수 없습니다" | `data.json`이 손상되었거나 더 새 버전의 것이며, **보관함은 일부러 잠긴 채입니다.** 생체 인증으로 열어 새로 정하거나, 플러그인을 업데이트하거나, Obsidian을 종료하고 `data.json`을 복원·삭제합니다. |
| iOS 도우미가 열리지 않음(7일) | 비밀번호로 열고 [기존 앱 위에 다시 설치](ios/README.md#after-7-days-and-when-you-have-to-pair-again)합니다. |
| 새 지문 등록이나 Face ID 변경으로 키가 끝남 | 모르는 지문은 먼저 지웁니다. 잠금 화면에서 비밀번호를 입력하고 **열고 다시 연결**을 누른 뒤, 도우미 앱에서 새 키를 만들어 연결합니다. 버튼이 없으면(연결 창을 닫은 뒤 등) 설정에서 해제가 켜져 있으면 끄고 다시 연결합니다. |
| 도우미를 초기화·재설치함 | 도우미에서 새 키를 만들고, 비밀번호로 열어 설정에서 해제를 껐다가 다시 연결합니다. |
| Android, 위 방법이 모두 안 됨 | 보관함이 공유 저장소면 파일 관리자로 플러그인 폴더를 지웁니다. **보관함이 Obsidian 앱 전용 저장소에 있으면 앱 데이터를 지우는 방법뿐이며, 동기화하지 않은 노트는 사라집니다.** |
| 컴퓨터에서 플러그인이 고장 남 | Obsidian을 종료하고 `plugins/bitjang` 폴더를 지웁니다. |

**경고: `data.json`을 지우면 그 파일을 동기화하는 모든 기기에서 잠금이 사라집니다.** 새 비밀번호를 정할 때까지입니다.

## 공개 사항 (Disclosures)

Obsidian 개발자 정책에 따른 항목입니다.

- **네트워크:** 플러그인과 도우미 앱 모두 사용하지 않습니다. 원격 측정·광고·계정·결제가 없습니다. 휴대폰 연결 창과 도우미 앱의 github.com 링크는 누를 때만 브라우저에서 열립니다.
- **보관함 밖의 파일:** 플러그인은 내용을 읽지도 쓰지도 않습니다. Linux에서는 `fprintd-list`와 `fprintd-verify`를 실행하기 전에 종류·소유자·권한을 확인합니다. Windows에서는 PowerShell이 Windows Hello 코드를 컴파일하며 임시 파일을 만들 수 있습니다.
- **설정 폴더의 파일:** 자체 `data.json`, Android에서는 추가로 `snippets/bitjang-mobile-startup.css`(덮어쓰지 않음). 켠 기록은 Obsidian이 `appearance.json`에 남깁니다.
- **실행하는 프로그램:** Windows에서는 Windows Hello를 위해 고정 스크립트(`src/platform/hello-script.ts`)로 `powershell.exe`를 실행하며, Obsidian 환경 변수의 사본, 창 핸들, 대화상자 문구를 넘깁니다. 사용자 입력은 명령줄에 넣지 않습니다. Linux에서는 지문 스위치를 끄지 않으면 `fprintd-list`(인자는 사용자 이름)와 `fprintd-verify -f any`를 고정 시스템 경로에서 셸 없이 실행합니다([자세히](docs/threat-model.md#한국어)).
- **데스크톱 전용 코드:** 휴대폰 도우미 때문에 `isDesktopOnly`는 `false`입니다. Node·Electron 호출(`child_process`, `fs`, `os`, `window.electron.remote`를 통한 Touch ID)은 데스크톱 확인 뒤에만 실행됩니다.
- **Obsidian 비공개 동작:** 창 핸들, 설정 닫기, 새 창 찾기, 시작 화면, 창 제목, 스니펫 스위치에 씁니다([목록](docs/details.ko.md#obsidian-비공개-동작)).
- **저장하는 데이터:** `data.json`의 소금 친 PBKDF2 비밀번호 해시와 설정, 로컬 저장소의 기기 전용 값, 도우미 앱의 개인키([PRIVACY.md](PRIVACY.md#한국어)).
- **도우미 앱:** 별도 앱이며 사용자가 설치합니다. 플러그인은 내려받지 않습니다.
- **난독화:** 없습니다. 빌드에서 `main.js`를 minify합니다.

## 제거

1. Bitjang 설정에서 지문·Face ID 해제와 **시작할 때 노트 가리기**를 끕니다.
2. 플러그인을 끄고 삭제합니다(또는 `plugins/bitjang` 삭제).
3. 설정 폴더에 `snippets/bitjang-mobile-startup.css`가 있으면 지웁니다(Sync로 다른 기기에 갔을 수 있음).
4. 도우미 앱을 삭제합니다.

해롭지 않은 로컬 저장소 값은 남습니다. Android 도우미를 지우면 키도 지워지는 것이 표준 동작이지만 따로 확인하지는 않았고, iOS에서 앱을 지울 때 Keychain 기록이 지워지는지는 확인하지 않았습니다.

## 개발

Node 26(CI가 쓰는 LTS)과 [pnpm](https://pnpm.io/installation). [CONTRIBUTING.md](CONTRIBUTING.md) 참고.

```sh
pnpm install --frozen-lockfile
pnpm run lint
pnpm test
pnpm run build
```

Android 도우미는 `android/build.sh`로 빌드합니다. 통신 규약은 `src/helper-companion.ts`입니다.

## 누가 만들었나

Bitjang(코드, 문서, 아이콘)은 생성형 AI로 만들었습니다.

## 라이선스

MIT, `LICENSE` 참고. Windows Hello 코드는 Alex Paz의 [Fingerprint Lock](https://github.com/alexpazzy/obsidian-fingerprint)(MIT)을 고쳐 쓴 것입니다. [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 참고.
