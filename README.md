# 놀화상기 (NolVisualizer)

교실용 USB 실물화상기 및 웹캠 프로그램입니다. 카메라 영상은 외부 서버로 전송하지 않습니다.

[놀화상기 공식 웹](https://webcam.knolquiz.com/)은 `production/`의 화면을 사용합니다. `node production/build-worker.mjs`로 화면을 제공하는 Worker 모듈을 출력할 수 있습니다.

## Windows 무설치 EXE
[공식 Windows x64 다운로드](https://webcam.knolquiz.com/downloads/knolcam-windows-x64.exe)에서 놀캠.exe를 받아 실행합니다. 업데이트할 때는 이전 앱을 종료하고 새 파일을 실행하세요. 수업 도구는 오프라인에서 작동하며 외부 서비스 연결에는 인터넷이 필요합니다.

## 자료 활용

**수업 허브**에서 **사진 불러오기**로 25MiB 이하, 6400만 화소 이하 JPG, PNG, WebP를 엽니다. 긴 변은 최대 4096픽셀로 맞춥니다. 카메라를 끄고 사진을 표시하며, 칠판과 화이트보드는 따로 유지합니다. 촬영과 사진 전환 전에는 필요한 필기를 저장하세요.

**공유하기**는 현재 수업 화면과 필기를 합친 PNG 한 장을 기기 공유창에 전달합니다. 지원하지 않거나 공유가 차단되면 복사 또는 PNG 저장을 제공합니다. **바로 인쇄**는 현재 수업 화면만 인쇄창에 표시합니다. 카메라 화면의 여백은 흰색으로 출력합니다.

## 개발과 릴리스

Node.js 22 이상에서 `npm ci`, `npm test`, `npm start` 순으로 확인합니다. 공식 웹과 Windows 앱은 production/sources.mjs에 등록한 파일과 공통 board.js, timer.js를 씁니다. 루트 index.html과 app.js는 이전 버전이며 배포 대상에서 제외합니다.

1. `npm run dist:win`으로 .web-build를 새로 생성하고 Windows x64 앱을 패키징합니다.
2. `npm run build:web -- --windows`로 실행 파일을 분할하고 `node production/build-worker.mjs > dist/knolcam-workspace.mjs`로 화면 Worker를 생성합니다. 이 단계 이후 일반 build:web을 실행하면 다운로드 조각이 빠집니다.
3. 배포 승인 후 `npx wrangler@4.156.0 deploy -c wrangler.toml`로 공통 리소스와 다운로드를 갱신하고 `npx wrangler@4.156.0 deploy -c wrangler.workspace.toml`로 웹 화면을 갱신합니다.
4. 운영 첫 페이지와 버전별 파일을 소스와 비교하고 공식 다운로드 SHA-256을 dist/놀캠.exe와 비교합니다. download-parts/manifest.json 직접 접근은 404여야 합니다.

## 참고
카메라는 Windows에서 정상 인식되는 UVC 장치여야 합니다. 자동초점·광학 줌·카메라 하드웨어 영점 보정은 포함되지 않습니다. Windows 보안 경고 및 학교 PC 실행 정책에 따라 무서명 EXE 실행이 제한될 수 있습니다. 실제 교실 장치에서 테스트가 필요합니다.

## 교실 미러링 (공식 웹 소스)

- **화면 확장**을 쓰는 PC에서는 상단 **미러링 → 수업 화면 새 창 열기**를 선택합니다. 새 창을 전자칠판으로 옮겨 두 번 클릭하면 전체화면으로 전환됩니다. 교사 쪽에서 다시 **미러링**을 열면 새 창을 앞에 가져오거나 닫을 수 있습니다.
- **화면 복제**나 휴대폰의 무선 전송은 기기의 화면 공유 기능으로 연결합니다. **미러링 → 도구 숨기고 크게 보기**를 누르고, **도구 보기** 또는 Esc로 복귀합니다. 전송 중에는 알림도 보일 수 있습니다. 전송 종료는 기기에서 합니다.
- 새 창은 카메라 스트림을 재사용합니다. 칠판·화이트보드·필기·캡처가 표시되고 교사 설정, 타이머, 기기 이름은 제외됩니다. 화면 복제에서는 운영체제 화면 전체가 공유됩니다. 이 기능은 별도 수신 서버나 기기 간 페어링을 제공하지 않습니다.

### 웹 변경 검증

저장소 루트에서 `node --experimental-test-coverage --test production/mirror.test.cjs`로 창 수명, 화면 전환, 모바일 안내, 팝업 차단과 Worker 경로를 검사합니다. `node production/build-worker.mjs > /tmp/knolcam-worker.mjs`로 생성한 모듈은 기존 KNOLCAM 서비스 바인딩에서 board.js, timer.js, 아이콘 및 Windows 다운로드를 받습니다.

실기기에서는 확장 화면으로 옮겨 전체화면 전환, USB 분리 후 재연결, 휴대폰 무선 전송 중 가로 회전·알림·전송 종료를 확인합니다. 웹 리소스를 변경할 때에는 캐시가 남지 않도록 index.html과 sources.mjs의 버전 경로를 함께 변경합니다.

## 수업 허브와 A2UI 구성

상단 수업 허브는 고정 화면으로 구성한다. 기존 카메라, 칠판, 화이트보드와 미러링 버튼은 도구를 거치지 않고 사용할 수 있다. 외부 메시지나 AI 런타임 없이 다음 부품을 사용한다.

| 구성 | 표시와 실행 |
| --- | --- |
| servicesPanel | 기본 dialog와 제목, 닫기 버튼. Tab으로 탐색하고 Esc로 닫는다. 열린 동안 수업 단축키를 막는다. PC는 3열, 500px 이하에서는 2열과 세로 스크롤을 쓴다. |
| hubActions | hub.js의 고정 목록에서만 기존 버튼을 실행한다. 열 때 현재 장면, 정지 여부, 타이머, 학생 창 상태를 읽는다. 카메라 전환으로 연결을 끄지 않는다. 이미 열린 타이머는 조작 버튼으로 초점을 옮긴다. |
| hub-link | 승인한 HTTPS 주소를 새 탭으로 열고 opener와 referrer를 차단한다. 캡처, 필기, 기기 정보를 넘기지 않는다. 서비스 추가 시 hub.test.cjs의 목적지 검사도 갱신한다. |
| mirrorDialog | PC 수업 창 실행, 운영체제 연결 방법, 도구 숨기기를 분리한다. 기기 연결 상태를 추정하지 않는다. |

검증은 저장소 루트에서 `node --experimental-test-coverage --test production/*.test.cjs`로 실행한다. 실제 화면에서는 타이머 진행 중에도 상단 허브와 미러링을 누를 수 있는지, 외부 탭을 열고 돌아와 판서가 유지되는지 확인한다.
