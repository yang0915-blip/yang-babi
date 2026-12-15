import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { PetState } from '../types'
import { asText, compose, dayOf, tasksIn } from './briefing'
import type { Task } from './briefing'
import { describe, destination, flatten, inspect, isRisky, parseList } from './guard'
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
/** "확인해줘!" 대신 보여 줄 말. 경비견이 짖는 동안만 채워진다. */
let say = ''
/** 사용자가 "이 세션 동안 허용"을 고른 곳. */
const allowed = new Set<string>()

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
  await $.fs.write(`${dir}/sessions/${id}.json`, JSON.stringify({ state, at: now, ...(say && state === 'waiting' ? { say } : {}) })).catch(() => undefined)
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

const NAMES_HELP = `# 양바비 보안 경비견 명단 (이 PC에만 있는 파일)
# 협력사 이름을 한 줄에 하나씩 적고 저장하면 바로 적용돼요. # 으로 시작하는 줄은 무시해요.
`
const FOLDERS_HELP = `# 양바비 아침 브리핑 폴더 (이 PC에만 있는 파일)
# 업무 폴더들이 모여 있는 상위 폴더를 한 줄에 하나씩 적으세요.
# 그 아래 폴더마다 진행현황.md 의 "다음 할 일"을 읽어요.
`

/** 개인 목록 파일을 읽는다. 없으면 안내만 적힌 파일을 만들어 둔다. */
const readList = async ($: EngineInterface, file: string, help: string): Promise<string[]> => {
  const dir = await homeDir($)
  if (!dir) return []
  const path = `${dir}/${file}`
  if (!(await $.fs.exists(path))) {
    await $.fs.write(path, help)
    return []
  }
  return parseList(await $.fs.read(path))
}

/** 양바비가 짖고 사용자에게 묻는다. 창을 닫거나 다른 말을 적으면 멈춤으로 본다. */
const bark = async ($: EngineInterface, question: string, key: string): Promise<boolean> => {
  const once = '이번만 허용'
  const always = '이 세션 동안 허용'
  say = '멍! 실명 있어!'
  try {
    await setPet($, 'waiting')
    await writeSession($, 'waiting')
    const answer = await $.ui
      .ask(question, { header: '보안 경비견', options: ['멈추기', once, always] })
      .catch(() => '멈추기')
    if (answer === always) allowed.add(key)
    return answer === once || answer === always
  } finally {
    say = ''
    await setPet($, 'working')
  }
}

const TEXT_FILE = /\.(html?|md|txt|csv|tsv|json|js|ts|css|svg|xml)$/i
const SEALED_FILE = /\.(xlsx?|xlsm|docx?|pptx?|pdf|hwpx?|zip)$/i

/** 파일 경로만 넘기는 도구(페이지 올리기 등)는 그 파일 내용까지 본다. */
const filesIn = async ($: EngineInterface, input: string): Promise<{ text: string; sealed: boolean }> => {
  const paths = [...input.matchAll(/^(?:path|file_path|file_paths|files): ((?:[A-Za-z]:|\/).+)$/gm)].map(m => (m[1] ?? '').trim())
  let text = ''
  for (const path of paths) {
    if (TEXT_FILE.test(path)) text += `\n${await $.fs.read(path)}`
  }
  return { text, sealed: paths.some(p => SEALED_FILE.test(p)) }
}

/** 업무 폴더를 훑어 오늘 브리핑을 만들고, 바탕화면 창이 읽을 파일로 남긴다. */
const makeBriefing = async ($: EngineInterface): Promise<string | undefined> => {
  const roots = await readList($, 'folders.txt', FOLDERS_HELP)
  const dir = await homeDir($)
  if (!dir || roots.length === 0) return undefined
  const now = await $.clock.now()
  const tasks: Task[] = []
  for (const raw of roots) {
    const root = raw.replaceAll('\\', '/').replace(/\/$/, '')
    for (const entry of await $.fs.list(root).catch(() => [])) {
      if (entry.kind !== 'dir') continue
      const text = await $.fs.read(`${root}/${entry.name}/진행현황.md`).catch(() => undefined)
      if (text !== undefined) tasks.push(...tasksIn(text, entry.name, dayOf(now)))
    }
  }
  const briefing = compose(tasks, now)
  await $.fs.write(`${dir}/briefing.json`, JSON.stringify(briefing))
  return asText(briefing)
}

/** 그날 처음 한 번만 브리핑한다. */
const briefOncePerDay = async ($: EngineInterface) => {
  if ((await $.store.get('briefOn')) === false) return
  const today = dayOf(await $.clock.now())
  if ((await $.store.get('briefedDay')) === today) return
  if ((await makeBriefing($)) !== undefined) await $.store.set('briefedDay', today)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'yang-babi', description: '양바비 펫 창 열기' })
    await $.command.register({ name: 'yang-babi-sound', description: '양바비 알림음 켜기/끄기' })
    await $.command.register({ name: 'yang-babi-window', description: '바탕화면에 양바비 띄우기 (Windows)' })
    await $.command.register({ name: 'yang-babi-auto', description: '세션 시작 때 바탕화면 양바비 자동으로 띄우기 켜기/끄기' })
    await $.command.register({ name: 'yang-babi-brief', description: '오늘 챙길 일 브리핑 다시 보기' })
    await $.command.register({ name: 'yang-babi-brief-auto', description: '아침 브리핑 켜기/끄기' })
    await $.command.register({ name: 'yang-babi-guard', description: '보안 경비견 켜기/끄기' })
    const storedSound = await $.store.get('soundOn')
    if (typeof storedSound === 'boolean') await update($, soundOn, () => storedSound)
    await update($, petState, () => 'idle' as PetState)
    await writeSession($, 'idle')
    const auto = (await $.store.get('autoWindow')) !== false
    void (async () => {
      if (auto) await openWindow($)
      else await installViewer($)
    })().catch(() => undefined)
    void readList($, 'names.txt', NAMES_HELP).catch(() => undefined)
    void briefOncePerDay($).catch(() => undefined)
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

  on('command.run', { command: 'yang-babi-brief' }, async $ => {
    const text = await makeBriefing($)
    return { text: text ?? '브리핑할 폴더가 없어요. 양바비 우클릭 → "브리핑 폴더 정하기"에서 폴더를 적어 주세요.' }
  })

  on('command.run', { command: 'yang-babi-brief-auto' }, async $ => {
    const now = (await $.store.get('briefOn')) === false
    await $.store.set('briefOn', now)
    return { text: now ? '🌅 아침 브리핑 켜짐' : '💤 아침 브리핑 꺼짐 (/yang-babi-brief 로 직접 보기)' }
  })

  on('command.run', { command: 'yang-babi-guard' }, async $ => {
    const now = (await $.store.get('guardOn')) === false
    await $.store.set('guardOn', now)
    const count = (await readList($, 'names.txt', NAMES_HELP)).length
    return { text: now ? `🐕 보안 경비견 켜짐 (명단 ${count}곳)` : '⚠️ 보안 경비견 꺼짐. 실명·단가를 막지 않아요.' }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      turnStartedAt = await $.clock.now()
      void briefOncePerDay($).catch(() => undefined)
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

  // 보안 경비견 ①: PC 밖으로 보내기 직전. 고장 나면 보내지 않는다.
  on('tool.call', { tool: /^(mcp__|Web|RemoteTrigger$|SendToProject)/ }, async ($, e, next) => {
    const to = destination(e.tool)
    if (to === undefined || allowed.has(to) || (await $.store.get('guardOn')) === false) return next(e)
    const { tool, tool_use_id: _id, ...args } = e as { tool: string; tool_use_id?: string }
    const input = flatten(args)
    const files = await filesIn($, input)
    const found = inspect(`${input}\n${files.text}`, await readList($, 'names.txt', NAMES_HELP))
    if (!isRisky(found, 'send') && !files.sealed) return next(e)
    const what = isRisky(found, 'send') ? describe(found) : '내용을 확인할 수 없는 문서 파일'
    const ok = await bark($, `멍! 밖으로 보내는 내용에 ${what}이(가) 있어요. 보낼까요? (도구: ${tool.replace(/^mcp__.+?__/, '')})`, to)
    if (ok) return next(e)
    return {
      deny: '보안 경비견: 사용자가 전송을 멈췄습니다. 협력사 실명·단가·품번을 A사·부품A·지수로 마스킹한 안을 사용자에게 먼저 보여주세요. 다른 도구로 우회해 보내지 마세요.',
    }
  }).catch(($, e, next) =>
    next.called || destination(e.tool) === undefined
      ? next(e)
      : { deny: '보안 경비견이 내용을 검사하지 못해 전송을 막았습니다. 사용자에게 알려주세요.' },
  )

  // 보안 경비견 ②: PC 자료가 Claude에게 전달되기 직전.
  on('tool.call', { tool: /^(Read|Bash|PowerShell|Grep)$/ }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny !== undefined || allowed.has('read') || (await $.store.get('guardOn')) === false) return ran
    const found = inspect(flatten(ran.result), await readList($, 'names.txt', NAMES_HELP))
    if (!isRisky(found, 'read')) return ran
    if (await bark($, `멍! Claude가 읽으려는 자료에 ${describe(found)}이(가) 함께 있어요. 읽게 할까요?`, 'read')) return ran
    return { deny: '보안 경비견: 사용자가 이 자료를 읽지 못하게 했습니다. 마스킹한 사본을 요청하세요. 다른 방법으로 다시 읽지 마세요.' }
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
