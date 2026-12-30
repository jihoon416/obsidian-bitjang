// 한국어. 키는 en.ts와 같아야 한다(컴파일러가 확인한다).
import type { Messages } from './en.ts';

export const ko: Messages = {
	'cmd.lockNow': '지금 잠그기',
	'ribbon.lockNow': '지금 잠그기',

	'lock.checking': '확인 중…',
	'lock.title': '잠겨 있습니다',
	'lock.minimizeWindow': '창 최소화',
	'lock.closeWindow': '창 닫기',
	'lock.passwordLabel': '비밀번호',
	'lock.unlock': '잠금 해제',
	'lock.reconnect': '열고 다시 연결',
	'lock.reconnectNote':
		'직접 등록한 지문이 아니면 먼저 휴대폰 설정에서 지우고 화면 잠금(PIN 등)을 바꾸세요. 비밀번호를 입력하고 "열고 다시 연결"을 누르면 연결 창과 도우미 앱이 열립니다. 도우미 앱에서 새 키를 만들고 "이 코드로 연결하기"를 누른 뒤, 연결 창에서 같은 코드를 누르세요.',
	'lock.forgotSummary': '비밀번호를 잊었다면',
	'lock.forgot.device':
		'Touch ID, Windows Hello, 지문으로 열 수 있다면 그것으로 연 뒤 플러그인 설정에서 현재 비밀번호 칸을 비워 두고 새 예비 비밀번호를 정하세요.',
	'lock.forgot.otherDevice':
		'Touch ID, Windows Hello, 지문으로 열 수 있는 다른 기기에서 새로 정해도 됩니다. 그 기기에서도 잠금이 풀려 있는 것만으로는 바꿀 수 없습니다. 동기화되면 이 기기에도 적용됩니다.',
	'lock.waitOver': '이제 다시 시도할 수 있습니다.',
	'lock.wait': '비밀번호를 여러 번 틀렸습니다. {n}초 뒤에 다시 시도하세요.',
	'lock.forgot.folder': '컴퓨터에서는 Obsidian을 완전히 종료한 뒤 플러그인 폴더({path})를 삭제하세요.',
	'lock.forgot.warning': '주의: 이 폴더나 data.json을 지우면 동기화되는 모든 기기의 잠금도 풀립니다.',
	'lock.unreadable.title': '저장된 비밀번호를 읽을 수 없어 잠금을 유지합니다.',
	'lock.unreadable.why':
		'플러그인 데이터(data.json)가 손상되었거나 더 새 버전의 빗장이 쓴 것입니다. 비교할 비밀번호가 없습니다.',
	'lock.unreadable.intro': '다시 들어가는 방법:',
	'lock.unreadable.device':
		'이 기기에 Touch ID, Windows Hello, 지문이 설정되어 있다면 그것으로 연 뒤 플러그인 설정에서 새 예비 비밀번호를 정하세요.',
	'lock.unreadable.update': '이 기기의 빗장을 최신 버전으로 업데이트하세요.',
	'lock.unreadable.file':
		'Obsidian을 완전히 종료한 뒤 플러그인 폴더({path})의 data.json을 정상 사본으로 되돌리거나 삭제하세요. 삭제하면 동기화되는 모든 기기의 잠금이 풀립니다.',
	'lock.unreadable.android':
		'Android에서 보관함이 Obsidian 앱 전용 저장소에 있으면 이 파일들을 고칠 수 없으므로 지문만이 유일한 길입니다.',
	'lock.nativeDenied': '인증이 완료되지 않았습니다. 다시 시도하거나 비밀번호를 사용하세요.',
	'lock.nativeUnavailable': '이 기기에서는 사용할 수 없습니다. 비밀번호를 입력하세요.',
	'lock.checkFailed': '확인 중 오류가 났습니다. 다시 시도하세요.',
	'lock.wrongPassword': '비밀번호가 맞지 않습니다.',
	'lock.hidePassword': '비밀번호 숨기기',
	'reveal.show': '입력한 비밀번호 보기',
	'reveal.hide': '입력한 비밀번호 가리기',
	'lock.usePassword': '비밀번호 사용',

	'native.touchIdReason': '보관함 잠금 해제',
	'native.helloReason': 'Obsidian 잠금 해제',
	'native.touchIdButton': 'Touch ID 또는 Mac 암호로 해제',
	'native.helloButton': 'Windows Hello로 해제',
	'native.fprintdButton': '지문으로 해제',
	'native.fprintdWaiting': '지문 센서에 손가락을 대세요…',
	'native.fprintdDenied': '지문이 맞지 않거나 시간이 지났거나 확인이 중단되었습니다. 다시 시도하거나 비밀번호를 사용하세요.',
	'native.fprintdBusy':
		'다른 프로그램(sudo, 화면 잠금 등)이 지문 센서를 사용 중입니다. 다시 시도하거나 비밀번호를 사용하세요.',
	'native.fprintdUnavailable':
		'이 기기에서는 지문 확인(fprintd)을 쓸 수 없거나 등록된 지문이 없습니다. 비밀번호를 입력하세요.',

	'notice.setPasswordFirst': 'Bitjang: 예비 비밀번호를 먼저 정하세요.',
	'notice.failedOpen': 'Bitjang: 오류로 잠금을 해제했습니다.',
	'notice.noPasswordYet': 'Bitjang: 설정에서 예비 비밀번호를 정하면 잠금이 켜집니다.',
	'notice.dataNewer':
		'Bitjang: data.json을 더 새 버전의 플러그인이 썼습니다. 플러그인을 업데이트하세요. 그때까지 바꾼 내용을 저장할 수 없습니다.',
	'notice.passwordUnreadable':
		'Bitjang: 저장된 비밀번호를 읽을 수 없어 잠금을 유지합니다. 잠금 화면의 안내를 따르세요.',
	'notice.saveFailed': '저장하지 못했습니다. 다시 시도하세요.',
	'notice.saved': '저장했습니다. 잠금이 켜져 있습니다.',
	'notice.fingerprintOff': 'Bitjang: 지문으로 열기를 껐습니다. 도우미 앱은 직접 지울 수 있습니다.',
	'notice.fingerprintOn': 'Bitjang: 이 휴대폰에서 지문으로 열기를 켰습니다.',

	'settings.status.name': '잠금 상태',
	'settings.status.on': '켜짐. Obsidian을 열 때 인증을 요구합니다.',
	'settings.status.off': '꺼짐. 아래에서 예비 비밀번호를 정하면 켜집니다.',
	'settings.status.newer': '설정을 바꿀 수 없습니다. data.json을 더 새 버전의 빗장이 썼습니다. 플러그인을 업데이트하세요.',
	'settings.status.unreadable':
		'켜짐. 하지만 저장된 비밀번호를 읽을 수 없습니다(손상되었거나 더 새 버전이 썼습니다). 아래에서 새 예비 비밀번호를 정하거나 플러그인을 업데이트하세요.',
	'settings.autoLock.name': '자동 잠금',
	'settings.autoLock.desc':
		'Obsidian에 입력이 없는 시간이 지나면 잠급니다. 이 기기만 다른 값을 쓰도록 위 스위치를 켜지 않으면 모든 기기에서 같이 씁니다(동기화).',
	'settings.autoLock.off': '끔',
	'settings.autoLock.minutes': '{n}분',
	'settings.relock.name': '앱을 떠났다 돌아오면 다시 잠금 (휴대폰·태블릿)',
	'settings.relock.desc':
		'휴대폰이나 태블릿에서 Obsidian을 이 시간 넘게 떠났다 돌아오면 다시 잠급니다. "끔"이면 돌아왔다는 이유로는 잠그지 않지만, 자동 잠금은 떠나 있던 시간도 셉니다. 둘 다 끄면 Obsidian을 새로 시작할 때와 "지금 잠그기"로만 잠깁니다. 컴퓨터에서는 아무 영향이 없습니다. 이 기기만 다른 값을 쓰도록 위 스위치를 켜지 않으면 모든 기기에서 같이 씁니다(동기화). 지문 도우미 앱을 연결할 때는, 연결 창을 연 뒤 최대 2분 동안 이 재잠금과 자동 잠금이 멈춥니다.',
	'settings.relock.now': '즉시',
	'settings.relock.off': '끔',
	'settings.relock.seconds': '{n}초',
	'settings.device.name': '이 기기에서만 다른 값 사용',
	'settings.device.desc':
		'자동 잠금과 다시 잠금 시간은 기본적으로 모든 기기에 동기화됩니다(data.json에 저장). 이 스위치를 켜면 이 기기에서만 따로 정한 값을 씁니다. 이 스위치와 아래 값은 이 기기에만 저장되고 동기화되지 않습니다. 비밀번호는 항상 공유됩니다.',
	'settings.linuxFp.name': '실험적: Linux 지문',
	'settings.linuxFp.noProgram': '이 컴퓨터에서는 쓰지 않음: fprintd를 찾지 못했습니다.',
	'settings.linuxFp.noFinger':
		'이 컴퓨터에서는 쓰지 않음: 내 계정의 지문이 등록된 지문 센서를 찾지 못했습니다. 등록한 뒤 Obsidian을 다시 시작하세요.',
	'settings.linuxFp.desc':
		'fprintd가 설치되어 있고 지문이 등록되어 있으면 잠금 화면에서 지문을 씁니다. 내 사용자 계정에 등록된 지문은 무엇이든 보관함을 열 수 있고, 지문은 비밀번호보다 약한 수단입니다. Obsidian이 기다리는 동안(최대 30초)에는 sudo와 화면 잠금이 센서를 쓸 수 없으며, 창을 벗어나면 대기를 멈춥니다. 실제 기기에서 시험되지 않았고 Flatpak 안에서는 쓸 수 없습니다. 기본은 켜짐이며, 문제가 있으면 끄세요. 비밀번호는 항상 쓸 수 있습니다. 이 스위치는 이 기기에서만 적용되며 동기화되지 않습니다.',
	'settings.touchId.name': 'Touch ID로 열기 (이 컴퓨터)',
	'settings.touchId.desc':
		'Touch ID 창은 Mac 로그인 암호도 받으므로, 그 암호를 아는 사람은 보관함을 열 수 있습니다. 끄면 예비 비밀번호로만 엽니다. 그때는 이 컴퓨터에서 잊은 비밀번호를 Touch ID로 새로 정할 수 없습니다. 바꾸려면 예비 비밀번호를 정하고, 그 비밀번호를 먼저 입력하세요. 이 기기에만 저장되고 동기화되지 않습니다.',
	'settings.hello.name': 'Windows Hello로 열기 (이 컴퓨터)',
	'settings.hello.desc':
		'Windows Hello는 Windows PIN도 받으므로, PIN을 아는 사람은 보관함을 열 수 있습니다. 끄면 예비 비밀번호로만 엽니다. 그때는 이 컴퓨터에서 잊은 비밀번호를 Windows Hello로 새로 정할 수 없습니다. 바꾸려면 예비 비밀번호를 정하고, 그 비밀번호를 먼저 입력하세요. 이 기기에만 저장되고 동기화되지 않습니다.',
	'settings.password.name': '예비 비밀번호',
	'settings.password.desc':
		'Touch ID, Windows Hello, 지문(Android)을 쓸 수 없을 때 씁니다. 정해야 잠금이 켜집니다. Sync를 쓰면 플러그인 데이터를 받고 Bitjang을 켠 기기에도 적용됩니다. 파일은 암호화되지 않습니다.',
	'settings.password.current': '현재 예비 비밀번호',
	'settings.password.proof':
		'바꾸려면 현재 비밀번호를 입력하거나, 그 칸을 비워 두고 Touch ID, Windows Hello, 지문으로 확인하세요.',
	'settings.password.new': '새 예비 비밀번호',
	'settings.password.confirm': '새 예비 비밀번호 확인',
	'settings.password.rules':
		'{min}자 이상이며 영문, 숫자, 기호(ASCII)만 쓸 수 있습니다. 동기화하는 모든 기기에서 같은 비밀번호를 입력할 수 있어야 하기 때문입니다.',
	'settings.password.androidStorage':
		'Android: 이 보관함이 Obsidian 앱 전용 저장소에 있으면 플러그인 폴더를 지워도 잊은 비밀번호를 초기화할 수 없고, 앱 데이터를 지우면 동기화하지 않은 노트가 사라집니다. 비밀번호를 잘 보관하고 먼저 동기화를 설정하세요.',
	'settings.save': '저장',
	'settings.fingerprint.name': '지문으로 열기 (이 휴대폰)',
	'settings.fingerprint.desc': '지문 도우미 앱이 지문을 확인합니다. 휴대폰마다 따로 연결하며 동기화되지 않습니다.',
	'settings.connect': '연결',
	'settings.turnOff': '끄기',
	'startupCss.name': '시작할 때 노트 가리기',
	'startupCss.desc':
		'CSS 스니펫 bitjang-mobile-startup.css로, Obsidian이 시작되는 동안 마지막 노트가 잠깐 보이지 않게 합니다. 비밀번호가 설정되면 한 번 자동으로 켜지며, 끌 수 있습니다. 다음에 시작할 때부터 적용됩니다.',
	'startupCss.pointer':
		'Bitjang 설정의 "{name}"가 Obsidian이 시작되는 동안 마지막 노트가 보이지 않게 합니다.',
	'startupCss.tip':
		'Obsidian이 시작되는 동안 마지막 노트가 잠깐 보이지 않게 하려면, README의 CSS 스니펫을 {folder}에 bitjang-mobile-startup.css로 저장하고 설정 → 모양 → CSS 스니펫에서 켜세요.',

	'password.notAscii': '영문, 숫자, 기호(ASCII)만 쓸 수 있습니다. 다른 문자는 기기에 따라 입력할 수 없을 수 있습니다.',
	'password.tooShort': '{min}자 이상 입력하세요.',
	'password.mismatch': '두 값이 다릅니다.',
	'password.notConfirmed': '확인이 끝나지 않아 바꾸지 않았습니다. 다시 시도하거나 현재 예비 비밀번호를 입력하세요.',
	'password.typeCurrent': '현재 예비 비밀번호를 먼저 입력하세요.',
	'password.changedElsewhere': '그사이 비밀번호가 다른 곳에서 바뀌어 저장하지 않았습니다. 다시 시도하세요.',

	'helper.button': '지문으로 열기',
	'helper.waiting': '지문 확인을 기다리는 중…',
	'helper.unfinished': '지문 확인이 끝나지 않았습니다. 다시 누르거나 비밀번호를 입력하세요.',
	'helper.notOpened': '지문 도우미 앱이 열리지 않았습니다. 설치를 확인하거나 비밀번호를 입력하세요.',
	'helper.notOpenedShort': '지문 도우미 앱이 열리지 않았습니다. 설치를 확인하세요.',
	'helper.retryPair': '지문 확인이 끝나지 않았습니다. "같습니다"를 눌러 다시 시도하세요.',
	'helper.err.cancel': '지문 확인을 취소했습니다. 다시 누르거나 비밀번호를 입력하세요.',
	'helper.err.lockout': '지문을 여러 번 틀려 잠시 쓸 수 없습니다. 비밀번호를 입력하세요.',
	'helper.err.none_enrolled': '휴대폰에 등록된 지문이 없습니다. 비밀번호를 입력하세요.',
	'helper.err.no_key':
		'지문 도우미 앱에 키가 없습니다. 앱을 열어 키를 만들고, 비밀번호로 연 뒤 설정에서 지문을 끄고 다시 연결하세요.',
	'helper.err.key_invalidated':
		'지문이 새로 등록되어 키를 더 쓸 수 없습니다. 잠금 화면의 "열고 다시 연결"을 쓰거나, 설정에서 지문을 끄고 다시 연결하세요. 도우미 앱에서 새 키를 만들어야 합니다.',
	'helper.err.version': '지문 도우미 앱과 플러그인의 버전이 맞지 않습니다. 둘 다 새 버전으로 바꾸고 비밀번호를 입력하세요.',
	'helper.err.unsupported': '지문 도우미 앱이 서명하지 못했습니다. 비밀번호를 입력하세요.',
	'helper.err.bad_answer': '지문 도우미 앱의 서명이 맞지 않습니다. 비밀번호로 연 뒤 설정에서 지문을 끄고 다시 연결하세요.',
	'helper.modal.title': '지문으로 열기 연결',
	'helper.modal.intro':
		'지문 도우미 앱은 따로 설치하는 Android 앱으로, 지문을 확인하고 서명해 알려 줍니다. 플러그인은 앱을 내려받거나 설치하지 않습니다.',
	'helper.modal.how': '아래 버튼이나 홈 화면에서 도우미 앱을 열어 보이는 6자리 코드를 기억하고 "이 코드로 연결하기"를 누르세요. 여기에서 같은 코드를 누릅니다.',
	'helper.modal.codes': '고를 코드',
	'helper.modal.open': 'Obsidian용 빗장 열기',
	'helper.modal.openHint': '버튼을 눌러도 아무것도 열리지 않으면 홈 화면에서 앱을 직접 여세요(버튼은 도우미 앱 1.8부터).',
	'helper.modal.received': '키를 받았습니다. 도우미 앱에 보이는 코드를 누르세요. 없으면 "여기에 없음"을 누르세요.',
	'helper.modal.codeNone': '여기에 없음',
	'helper.modal.codeWrong': '연결하지 않았습니다. 다시 하려면 이 창을 닫고 다시 여세요.',
	'helper.modal.conflict': '서로 다른 키가 두 개 도착해 연결하지 않았습니다. 이 창을 닫고 다시 열어 처음부터 하세요. 또 그러면 이런 링크를 보낼 수 있는 다른 앱을 지우세요.',
	'helper.modal.noDialog': 'Bitjang: 연결하지 않았습니다. Bitjang 설정에서 "연결"을 연 뒤 도우미 앱의 "이 코드로 연결하기"를 다시 누르세요.',
	'helper.modal.retry': '다시 시도',
	'helper.modal.offerRetry': '지문 확인이 끝나지 않았습니다. "다시 시도"를 누르세요.',
	'helper.modal.getApp': '도우미 앱 받기 (GitHub 릴리스)',
	'helper.modal.paste': '공개키를 직접 붙여넣기',
	'helper.modal.pasteHow': '앱에 "이 코드로 연결하기" 버튼이 없거나 여기서 반응이 없으면, 앱에서 "공개키 복사"(새 버전은 "연결 버튼이 동작하지 않을 때" 안에 있음)를 눌러 아래에 붙여넣고 코드가 같은지 확인하세요.',
	'helper.modal.chooser':
		'연결하거나 시험하는 중에 앱을 고르라는 선택창이 뜨면 중단하고, bitjang-helper 링크를 처리하는 다른 앱을 지우세요.',
	'helper.modal.lockoutWarning': '지문을 여러 번 틀리면 휴대폰 자체가 잠길 수 있습니다.',
	'helper.modal.keyLabel': '공개키',
	'helper.modal.keyPlaceholder': '공개키 붙여넣기',
	'helper.modal.showCode': '확인 코드 보기',
	'helper.modal.notAKey': '공개키가 아닙니다. 도우미 앱에서 다시 복사해 붙여넣으세요.',
	'helper.modal.codeQuestion': '확인 코드 {code} — 도우미 앱 화면의 코드와 같습니까?',
	'helper.modal.same': '같습니다',
	'helper.modal.different': '다릅니다',
	'helper.modal.notPaired': '연결하지 않았습니다. 도우미 앱에서 공개키를 다시 복사하세요.',

	// The same texts on iOS (platform-text.ts).
	'lock.reconnectNote.ios':
		'Face ID·Touch ID를 직접 바꾼 것이 아니면 먼저 iOS 설정을 확인하고 기기 암호를 바꾸세요. 비밀번호를 입력하고 "열고 다시 연결"을 누르면 연결 창과 도우미 앱이 열립니다. 도우미 앱에서 새 키를 만들고 "이 코드로 연결하기"를 누른 뒤, 연결 창에서 같은 코드를 누르세요.',
	'lock.forgot.device.ios': 'Face ID나 Touch ID가 아직 되면 그것으로 열고 플러그인 설정에서 현재 비밀번호 칸을 비워 두고 새 예비 비밀번호를 정하세요.',
	'settings.password.proof.ios': '바꾸려면 현재 비밀번호를 입력하거나, 그 칸을 비워 두고 Face ID나 Touch ID로 확인하세요.',
	'lock.unreadable.device.ios': '이 기기에 Face ID나 Touch ID가 연결돼 있으면 그것으로 열고, 플러그인 설정에서 새 예비 비밀번호를 정하세요.',
	'notice.fingerprintOff.ios': 'Bitjang: Face ID 해제를 껐습니다. 도우미 앱은 직접 삭제할 수 있습니다.',
	'notice.fingerprintOn.ios': 'Bitjang: 이 기기에서 Face ID 해제를 켰습니다.',
	'settings.relock.desc.ios': '휴대폰·태블릿에서 Obsidian을 벗어난 시간이 이만큼 되면 돌아올 때 다시 잠급니다. "끔"이면 돌아왔다는 이유로는 잠그지 않지만, 자동 잠금은 떠나 있던 시간도 셉니다. 둘 다 끄면 Obsidian을 새로 시작할 때와 "지금 잠그기"로만 잠깁니다. 컴퓨터에서는 아무 일도 하지 않습니다. 이 기기에서만 다른 값을 쓰지 않으면(위 스위치) 모든 기기에 동기화됩니다. 도우미 앱을 연결할 때는, 연결 창을 연 뒤 최대 2분 동안 이 재잠금과 자동 잠금이 멈춥니다.',
	'settings.password.desc.ios': 'Face ID, Touch ID, Windows Hello, 지문을 쓸 수 없을 때 씁니다. 정해야 잠금이 켜집니다. Sync를 쓰면 플러그인 데이터를 받고 Bitjang을 켠 기기에도 적용됩니다. 파일은 암호화되지 않습니다.',
	'settings.fingerprint.name.ios': 'Face ID·Touch ID로 열기 (이 기기)',
	'settings.fingerprint.desc.ios': '직접 빌드한 도우미 앱이 얼굴이나 지문을 확인합니다. 기기마다 따로 설정하며 동기화되지 않습니다.',
	'helper.button.ios': 'Face ID로 열기',
	'helper.waiting.ios': 'Face ID를 기다리는 중…',
	'helper.unfinished.ios': 'Face ID 확인이 끝나지 않았습니다. 버튼을 다시 누르거나 비밀번호를 입력하세요.',
	'helper.notOpened.ios': '도우미 앱이 열리지 않았습니다. 설치돼 있고 열리는지 확인하거나(무료 Apple ID로 서명한 빌드는 7일 뒤 열리지 않음) 비밀번호를 입력하세요.',
	'helper.notOpenedShort.ios': '도우미 앱이 열리지 않았습니다. 설치돼 있고 열리는지 확인하세요.',
	'helper.retryPair.ios': 'Face ID 확인이 끝나지 않았습니다. "같습니다"를 눌러 다시 시도하세요.',
	'helper.err.cancel.ios': 'Face ID 확인을 취소했습니다. 버튼을 다시 누르거나 비밀번호를 입력하세요.',
	'helper.err.lockout.ios': '시도가 너무 많아 Face ID·Touch ID가 꺼졌습니다. 기기를 잠갔다가 암호를 입력하거나, 여기에 비밀번호를 입력하세요.',
	'helper.err.none_enrolled.ios': '이 기기에 Face ID·Touch ID가 설정돼 있지 않습니다. 비밀번호를 입력하세요.',
	'helper.err.no_key.ios': '도우미 앱에 키가 없습니다. 앱을 열어 키를 만든 뒤, 비밀번호로 열고 설정에서 Face ID 해제를 껐다가 다시 연결하세요.',
	'helper.err.key_invalidated.ios': 'Face ID·Touch ID를 다시 설정했거나 바꿔서 키를 더 쓸 수 없습니다. 잠금 화면의 "열고 다시 연결"을 쓰거나, 설정에서 Face ID 해제를 껐다가 다시 연결하세요. 도우미 앱에서 새 키를 만들어야 합니다.',
	'helper.err.unsupported.ios': '도우미 앱이 서명하지 못했습니다. 앱의 Face ID 사용이 허용돼 있는지 확인하거나 비밀번호를 입력하세요.',
	'helper.modal.title.ios': 'Face ID 해제 설정',
	'helper.modal.intro.ios': '도우미 앱은 얼굴이나 지문을 확인하고 결과에 서명하는 별도의 iOS 앱입니다. App Store에 없으며 Mac의 Xcode로 직접 빌드합니다. 이 플러그인은 앱을 내려받거나 설치하지 않습니다.',
	'helper.modal.offerRetry.ios': 'Face ID 확인이 끝나지 않았습니다. "다시 시도"를 누르세요.',
	'helper.modal.how.ios': '아래 버튼이나 홈 화면에서 도우미 앱을 열어 보이는 6자리 코드를 기억하고 "이 코드로 연결하기"를 누르세요. 여기에서 같은 코드를 누릅니다.',
	'helper.modal.getApp.ios': '도우미 앱을 빌드해 설치하는 방법 (Mac 필요)',
	'helper.modal.chooser.ios': 'iOS는 링크를 어느 앱이 받는지 알려 주거나 고르게 하지 않습니다. bitjang-helper 링크를 처리하는 다른 앱을 설치하지 말고, 도우미 앱에는 비밀번호를 입력하지 마세요.',
	'helper.modal.lockoutWarning.ios': '여러 번 실패하면 iOS가 기기 암호를 입력할 때까지 Face ID·Touch ID를 끕니다.',
};
