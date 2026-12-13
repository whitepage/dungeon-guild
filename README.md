# Dungeon Guild for Orca

Orca의 봇과 에이전트가 픽셀 RPG 영웅이 되어, 일하는 동안 오크·스켈레톤·슬라임과 싸웁니다.
[Office Tycoon for Orca](https://github.com/palulabs/orca-tycoon)와 같은 방식(`orca worktree ps --json`)으로 데이터를 읽습니다.

## 누가 무엇을 하나

- **봇은 길드장(♛)**: 봇마다 원정대가 하나씩 있고, 봇이 만든 워크스페이스의 에이전트가 파티원이 됩니다. 일반 저장소의 에이전트는 저장소 이름의 파티로 묶입니다.
- **직업**은 이름으로 정해집니다: 기사(검·방패), 마법사(화염구), 궁수(화살), 도적(빠른 연속 공격), 성직자(빛의 기둥).
- **몬스터는 사용 중인 도구에 따라**: Edit/Write → 오크, Bash → 스켈레톤, Read/Grep → 슬라임, Web → 박쥐, Task → 고블린.
- **연합군**: 소속과 상관없이 동시에 작업 중인 영웅이 2명 이상이면 맨 위 연합군 하나로 합쳐져 2배 크기 보스와 싸웁니다. 파티원을 지켜보는 봇은 깃발을 든 지휘관으로 뒤에 섭니다.
- **핸드오프 동맹**: 다른 세션에서 일을 넘겨받은 기록(`From: ORCA_SESSION_ID:… (handoff)`)이 있으면, 한쪽이 싸우는 동안 다른 쪽도 지원군으로 연합에 들어오고 머리 위로 점선이 이어집니다. 이 관계는 마지막으로 본 뒤 24시간 동안 기억됩니다.
- **서브에이전트는 소환수**: 영웅 곁을 떠다니며 불꽃을 쏩니다.

| 상태 | 화면 |
| --- | --- |
| working | 몬스터와 전투, 데미지 숫자, 처치 시 골드·XP, 레벨 업 |
| monitoring | 좌우를 살피며 경계 |
| waiting | 몬스터가 멈추고 머리 위에 노란 `?`, 카드 테두리가 깜박임 |
| blocked | 해골왕에게 쓰러져 붉은 `!` |
| done | 보물상자를 열고 CLEAR! (30초) → 밤 캠프 모닥불에서 휴식 |
| idle / asleep | 모닥불 앞에서 졸거나, 불 꺼진 캠프에서 잠 |

카드를 누르면 상세 정보와 **Orca에서 열기** 버튼이 나옵니다. 처치 수·골드·XP는 패널의 localStorage에 남습니다.

## 개발

```sh
orca plugin validate .
orca plugin dev load .            # 출력된 --approve 로 다시 실행
orca plugin open local.dungeon-guild --panel guild
```

Orca 없이 애니메이션만 보려면 `src/`를 정적 서버로 띄우고 `panel.html?demo`를 여세요.

모든 스프라이트는 `src/sprites.js`에 문자열 픽셀로 그려져 있어 에셋이나 네트워크 요청이 없습니다.

## License

[MIT](LICENSE). 워커가 Orca CLI로 에이전트를 읽는 방식은 [Office Tycoon for Orca](https://github.com/palulabs/orca-tycoon)(MIT)를 참고했습니다.
Dungeon Guild for Orca는 커뮤니티 플러그인이며 Orca나 Stably와 관계가 없습니다.
