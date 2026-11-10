# 🐾 양바비 (Yang Babi)

Claude Code 옆에 사는 갈색 장모 닥스훈트 픽셀아트 펫.

| 상태 | 양바비 |
|---|---|
| 쉬는 중 | 혀 내밀고 눈 깜빡 |
| 작업 중 | 노트북 타닥타닥 |
| 확인 필요 | 앞발 들고 "확인해줘!" + 알림음 |
| 완료 | 꼬리 흔들며 "끝났어!" + 알림음 |

작업을 중간에 멈추면 완료 알림은 울리지 않아요. 30초 안에 끝난 짧은 작업도 조용히 넘어가요.

## 바탕화면 양바비 (Windows)

세션을 시작하면 바탕화면에 테두리 없는 양바비가 자동으로 떠요.

| 동작 | 결과 |
|---|---|
| 끌기 | 위치 이동 (다음에 켤 때도 그 자리) |
| 마우스 휠 | 크기 조절 |
| 우클릭 | 크기 · 항상 위에 표시 · 위치 초기화 · 바탕화면 아이콘 만들기 · 닫기 |

- 세션을 여러 개 열어도 한 마리만 뜨고, 가장 급한 상태(확인 필요 > 작업 중 > 완료)를 보여 줘요.
- "끝났어!"는 1분 뒤, 응답이 끊긴 "작업 중"은 15분 뒤 쉬는 모습으로 돌아가요.
- 프로그램과 설정은 `%USERPROFILE%\yang-babi` 폴더에 있어요.

## 설치

Claude Code 터미널에서:

```
/plugin install yang-babi --marketplace yang0915-blip/yang-babi
```

마켓플레이스 추가를 물으면 `y`, 그다음 설치 범위를 고르세요.

셸에서:

```
claude plugin install yang-babi --marketplace yang0915-blip/yang-babi
```

데스크톱 앱(`/plugin`이 안 되는 곳): 입력창 옆 **+** → **Plugins** → **Add marketplace**에 `yang0915-blip/yang-babi` 입력 → **Add plugin**.

## 명령어

- `/yang-babi` — 양바비 패널 열기
- `/yang-babi-sound` — 알림음 켜기/끄기
- `/yang-babi-window` — 바탕화면 양바비 직접 띄우기 (Windows)
- `/yang-babi-auto` — 세션 시작 때 자동으로 띄우기 켜기/끄기
