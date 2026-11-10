import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { PetState } from '../types'
import { allFrames, petSvg } from './sprite'

const PANE = 'yang-babi'
const TITLE = '🐾 양바비'

/** 이보다 짧게 끝난 작업은 완료 알림음을 울리지 않는다. */
const QUIET_MS = 30_000
/** 같은 상태가 이어져도 이 간격마다 기록을 새로 써서, 창이 "살아 있음"을 알게 한다. */
const BEAT_MS = 60_000

const petState = atom({ plugin: 'yang-babi', key: 'petState' } as const, 'idle' as PetState)
const soundOn = atom({ plugin: 'yang-babi', key: 'soundOn' } as const, true)

const LABEL: Record<PetState, string> = {
  idle: '쉬는 중',
  working: '작업 중… 딸깍딸깍',
  waiting: '확인이 필요해요!',
  done: '끝났어! 꼬리 살랑살랑',
}

let turnStartedAt = 0
let lastWriteAt = 0

/** 바탕화면 창이 쓰는 폴더(Windows 전용). 버전이 바뀌어도 그대로인 곳. */
const homeDir = async ($: EngineInterface): Promise<string | undefined> => {
  const profile = await $.env.get('USERPROFILE')
  return profile ? `${profile.replaceAll('\\', '/')}/yang-babi` : undefined
}

/** 이 세션의 상태를 세션별 파일에 적는다. 창은 모든 세션 파일을 모아 하나를 고른다. */
const writeSession = async ($: EngineInterface, state: PetState | 'ended', sessionId?: string) => {
  const dir = await homeDir($)
  if (!dir) return
  const now = await $.clock.now()
  const id = sessionId ?? (await $.session.id())
  await $.fs.write(`${dir}/sessions/${id}.json`, JSON.stringify({ state, at: now })).catch(() => undefined)
  lastWriteAt = now
}

const setPet = async ($: EngineInterface, next: PetState, options?: { quiet?: boolean }) => {
  const prev = await read($, petState)
  if (prev === next) {
    if ((await $.clock.now()) - lastWriteAt > BEAT_MS) await writeSession($, next)
    return
  }
  await update($, petState, () => next)
  await writeSession($, next)
  if (options?.quiet || !(await read($, soundOn))) return
  if (next === 'done') void $.audio.play({ asset: 'sounds/done.wav' }).catch(() => undefined)
  if (next === 'waiting') void $.audio.play({ asset: 'sounds/wait.wav' }).catch(() => undefined)
}

/** 그림 데이터와 창 프로그램을 고정 폴더에 최신으로 맞춰 두고, 창 프로그램 경로를 돌려준다. */
const installViewer = async ($: EngineInterface): Promise<string | undefined> => {
  const dir = await homeDir($)
  if (!dir) return undefined
  await $.fs.write(`${dir}/frames.json`, JSON.stringify(allFrames())).catch(() => undefined)
  const source = await $.fs.read(`${$.plugin.root}/viewer/babi.ps1`).catch(() => undefined)
  if (source === undefined) return undefined
  const current = await $.fs.read(`${dir}/babi.ps1`).catch(() => undefined)
  if (current !== source) await $.fs.write(`${dir}/babi.ps1`, source).catch(() => undefined)
  return `${dir}/babi.ps1`.replaceAll('/', '\\')
}

/** 바탕화면 창을 띄운다. 이미 떠 있으면 창 프로그램이 스스로 끝난다. */
const openWindow = async ($: EngineInterface): Promise<boolean> => {
  const script = await installViewer($)
  if (!script) return false
  const ran = await $.process
    .run(['cmd', '/c', 'start', '""', 'conhost.exe', '--headless', 'powershell.exe', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script])
    .catch(() => undefined)
  return ran?.exitCode === 0
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'yang-babi', description: '양바비 펫 창 열기' })
    await $.command.register({ name: 'yang-babi-sound', description: '양바비 알림음 켜기/끄기' })
    await $.command.register({ name: 'yang-babi-window', description: '바탕화면에 양바비 띄우기 (Windows)' })
    await $.command.register({ name: 'yang-babi-auto', description: '세션 시작 때 바탕화면 양바비 자동으로 띄우기 켜기/끄기' })
    const storedSound = await $.store.get('soundOn')
    if (typeof storedSound === 'boolean') await update($, soundOn, () => storedSound)
    await update($, petState, () => 'idle' as PetState)
    await writeSession($, 'idle')
    const auto = (await $.store.get('autoWindow')) !== false
    void (async () => {
      if (auto) await openWindow($)
      else await installViewer($)
    })().catch(() => undefined)
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    await writeSession($, 'ended', e.sessionId)
    return next(e)
  })

  on('command.run', { command: 'yang-babi' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    return { text: '양바비 등장! 🐾' }
  })

  on('command.run', { command: 'yang-babi-sound' }, async $ => {
    const now = !(await read($, soundOn))
    await update($, soundOn, () => now)
    await $.store.set('soundOn', now)
    return { text: now ? '🔔 알림음 켜짐' : '🔕 알림음 꺼짐' }
  })

  on('command.run', { command: 'yang-babi-auto' }, async $ => {
    const now = (await $.store.get('autoWindow')) === false
    await $.store.set('autoWindow', now)
    return { text: now ? '🐾 세션을 시작하면 바탕화면 양바비가 자동으로 떠요' : '💤 자동으로 띄우지 않아요 (/yang-babi-window 로 직접 띄우기)' }
  })

  on('command.run', { command: 'yang-babi-window' }, async $ => {
    await writeSession($, await read($, petState))
    if (!(await openWindow($))) return { text: '바탕화면 양바비는 Windows에서만 띄울 수 있어요.' }
    return { text: '바탕화면에 양바비 등장! 🐾 (우클릭 → 크기·위치·닫기)' }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      turnStartedAt = await $.clock.now()
      await setPet($, 'working')
    }
    return next(e)
  })

  on('classic.PermissionRequest', async ($, e, next) => {
    await setPet($, 'waiting')
    return next(e)
  })

  on('classic.Notification', async ($, e, next) => {
    if (e.notification_type === 'permission_prompt') await setPet($, 'waiting')
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const asks = e.tool === 'AskUserQuestion' || e.tool === 'ExitPlanMode'
    await setPet($, asks ? 'waiting' : 'working')
    const res = await next(e)
    // 승인·답변이 끝났으면 "확인해줘!"를 바로 내린다
    if ((await read($, petState)) === 'waiting') await setPet($, 'working')
    return res
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      const took = (await $.clock.now()) - turnStartedAt
      await setPet($, e.reason === 'answer' ? 'done' : 'idle', { quiet: took < QUIET_MS })
    }
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const state = await read($, petState)
    const sound = await read($, soundOn)
    const toggle = async () => {
      await update($, soundOn, () => !sound)
      await $.store.set('soundOn', !sound)
    }

    if (e.surface === 'terminal') {
      const { Box, Text, Button } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          <Text>🐶 양바비 · {LABEL[state]}</Text>
          <Button key="sound" label={sound ? '🔔 소리 끄기' : '🔕 소리 켜기'} onPress={toggle} />
        </Box>
      )
    }

    const { Box, Text, Button, Svg } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" alignItems="center" gap={1}>
        <Svg key="pet" source={petSvg(state)} alt={`양바비: ${LABEL[state]}`} width={280} />
        <Text bold>{LABEL[state]}</Text>
        <Button key="sound" label={sound ? '🔔 소리 끄기' : '🔕 소리 켜기'} onPress={toggle} />
      </Box>
    )
  })
}
