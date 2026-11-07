import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { PetState } from '../types'
import { petFrames, petSvg } from './sprite'

const PANE = 'yang-babi'
const TITLE = '🐾 양바비'

const petState = atom({ plugin: 'yang-babi', key: 'petState' } as const, 'idle' as PetState)
const soundOn = atom({ plugin: 'yang-babi', key: 'soundOn' } as const, true)

const LABEL: Record<PetState, string> = {
  idle: '쉬는 중',
  working: '작업 중… 딸깍딸깍',
  waiting: '확인이 필요해요!',
  done: '끝났어! 꼬리 살랑살랑',
}

const setPet = async ($: EngineInterface, next: PetState) => {
  const prev = await read($, petState)
  if (prev === next) return
  await update($, petState, () => next)
  const sound = await read($, soundOn)
  await $.fs
    .write(`${$.plugin.root}/viewer/state.json`, JSON.stringify({ state: next, at: Date.now(), ...petFrames(next) }))
    .catch(() => undefined)
  if (!sound) return
  if (next === 'done') void $.audio.play({ asset: 'sounds/done.wav' }).catch(() => undefined)
  if (next === 'waiting') void $.audio.play({ asset: 'sounds/wait.wav' }).catch(() => undefined)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'yang-babi', description: '양바비 펫 창 열기' })
    await $.command.register({ name: 'yang-babi-sound', description: '양바비 알림음 켜기/끄기' })
    await $.command.register({ name: 'yang-babi-window', description: '바탕화면에 양바비 띄우기 (Windows)' })
    void $.ui.open({ id: PANE, title: TITLE })
    await update($, petState, () => 'working' as PetState)
    await setPet($, 'idle')
    return next(e)
  })

  on('command.run', { command: 'yang-babi' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    return { text: '양바비 등장! 🐾' }
  })

  on('command.run', { command: 'yang-babi-sound' }, async $ => {
    const now = !(await read($, soundOn))
    await update($, soundOn, () => now)
    return { text: now ? '🔔 알림음 켜짐' : '🔕 알림음 꺼짐' }
  })

  on('command.run', { command: 'yang-babi-window' }, async $ => {
    const state = await read($, petState)
    await $.fs
      .write(`${$.plugin.root}/viewer/state.json`, JSON.stringify({ state, at: Date.now(), ...petFrames(state) }))
      .catch(() => undefined)
    const script = `${$.plugin.root}/viewer/babi.ps1`.replaceAll('/', '\\')
    const ran = await $.process
      .run(['cmd', '/c', 'start', '""', 'powershell', '-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', script])
      .catch(() => undefined)
    if (!ran || ran.exitCode !== 0) return { text: '바탕화면 양바비는 Windows에서만 띄울 수 있어요.' }
    return { text: '바탕화면에 양바비 등장! 🐾 (우클릭 → 양바비 닫기)' }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await setPet($, 'working')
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
    if (e.tool === 'AskUserQuestion' || e.tool === 'ExitPlanMode') {
      await setPet($, 'waiting')
      const res = await next(e)
      await setPet($, 'working')
      return res
    }
    await setPet($, 'working')
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      await setPet($, e.reason === 'answer' ? 'done' : 'idle')
    }
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const state = await read($, petState)
    const sound = await read($, soundOn)
    const toggle = () => update($, soundOn, v => !v)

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
