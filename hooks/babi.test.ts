import { expect, mock, test } from 'claude-code/testing'
import { compose, dayOf, tasksIn } from './briefing'
import { describe as summary, destination, flatten, inspect, isRisky, parseList } from './guard'

// 모두 지어낸 이름·숫자다. 실제 협력사 이름을 적지 않는다.
const NAMES = ['가나정밀', 'Acme Motor']
const NOW = Date.UTC(2026, 11, 15, 0, 0) // 한국 12/15 09:00

test('실명·단가·품번을 찾는다', async () => {
  expect(inspect('가나정밀 견적', NAMES).names.length).toBe(1)
  expect(inspect('from acme motor today', NAMES).names.length).toBe(1)
  expect(inspect('Acme Motorsport', NAMES).names.length).toBe(0)
  for (const t of ['단가 1,250원', '단가는 350원', '단가 $0.45', '단가: 1234', '품명|단가\n---|---\n커버|350', '품명,단가\n커버,350.5']) {
    expect(`${t} ${inspect(t, []).price}`).toBe(`${t} true`)
  }
  for (const t of ['단가 인상률 3.2%', '단가: 3%', '단가 협상 12월 15일', '단가 검토 2026-12-15']) {
    expect(`${t} ${inspect(t, []).price}`).toBe(`${t} false`)
  }
  expect(inspect('품번 99999-X9000', []).part).toBe(true)
  expect(inspect('99999X9000', []).part).toBe(true)
  expect(inspect('2026-12-15 afc531e6-2a23-4bb5', []).part).toBe(false)
})

test('읽기는 실명과 숫자가 함께일 때만, 보내기는 하나만 있어도 세운다', async () => {
  const only = inspect('가나정밀 방문', NAMES)
  expect(isRisky(only, 'read')).toBe(false)
  expect(isRisky(only, 'send')).toBe(true)
  expect(isRisky(inspect('가나정밀 단가 1,250원', NAMES), 'read')).toBe(true)
  expect(summary(only).includes('가나정밀')).toBe(false)
})

test('보내는 도구를 가린다', async () => {
  expect(destination('mcp__abc__notion-create-pages')).toBe('abc')
  expect(destination('mcp__abc__notion-search')).toBe(undefined)
  expect(destination('mcp__ccd_turn__wrap_up')).toBe(undefined)
  expect(destination('WebSearch')).toBe('WebSearch')
  expect(destination('Edit')).toBe(undefined)
  expect(flatten({ a: { 단가: 12 }, b: ['x'] })).toBe('단가: 12\nb: x')
  expect(parseList('\uFEFF# 안내\r\n가\r\n\r\n 나 ').join()).toBe('가,나')
})

test('다음 할 일에서 기한을 뽑는다', async () => {
  const md = `# 현황
## 현재 상태
- 12/15 이건 아님
## 다음 할 일 (12/7 기준)
- [ ] 자료 제출 12/15
- [x] 끝난 일 12/16
- [ ] 회신 12/18(금)까지
- 견적 요청 (1/18 납품)
1. 지난 일 12/11까지
2. 참고 12/7 갱신본 검토
3. 주간(12/7~12/11) 입력
   - 세부 12/15
| 일정 | 내용 |
|---|---|
| 12/17 | 점검 |
## 관련 파일
- 12/16 파일`
  const tasks = tasksIn(md, '업무A', dayOf(NOW))
  expect(tasks.length).toBe(7)
  const b = compose(tasks, NOW)
  expect(b.date).toBe('2026-12-15')
  expect(b.title).toBe('12/15(화) 오늘 챙길 일')
  expect(b.lines.map(l => l.text.split(']')[0]).join()).toBe('[4일 지남,[오늘,[D-2,[D-3')
  expect(b.footer).toBe('그 밖의 할 일 3건')
})

/** 엔진 대역: 경비견의 질문에 answer로 답한다(undefined면 창을 닫은 것). */
const engine = (on: any, answer: string | undefined, log: string[]) => {
  mock.store(on, {})
  mock.env(on, { USERPROFILE: 'C:\\u' })
  mock.clock(on, { now: NOW })
  on('session.id', () => ({ value: 's' }))
  on('fs.exists', () => ({ value: true }))
  on('fs.read', (_: any, e: any) => ({ value: JSON.stringify(e).includes('names.txt') ? '가나정밀' : '' }))
  on('fs.write', (_: any, e: any) => {
    if (JSON.stringify(e).includes('멍!')) log.push('bark')
    return { value: undefined }
  })
  on('audio.play', () => ({ value: undefined }))
  on('tool.call', (_: any, e: any) => {
    if (e.tool === 'AskUserQuestion') {
      log.push('ask')
      if (answer === undefined) return { deny: 'dismissed' }
      return { result: { questions: e.questions, answers: { [e.questions[0].question]: answer } } }
    }
    log.push('ran')
    return { result: e.tool === 'Read' ? { type: 'text', file: { content: '가나정밀 단가 1,250원' } } : { ok: true } }
  })
}
const SEND = { tool: 'mcp__abc__notion-create-pages', content: '가나정밀 방문 결과' } as any
const steps = (log: string[]) => log.filter(x => x !== 'bark').join()

test('멈추기를 고르면 보내지 않는다', async ($, on) => {
  const log: string[] = []
  engine(on, '멈추기', log)
  const r = await $.tool.call(SEND)
  expect(String(r.deny).includes('멈췄습니다')).toBe(true)
  expect(steps(log)).toBe('ask')
  expect(log.includes('bark')).toBe(true)
})

test('창을 닫아도 보내지 않는다', async ($, on) => {
  const log: string[] = []
  engine(on, undefined, log)
  expect(String((await $.tool.call(SEND)).deny).includes('멈췄습니다')).toBe(true)
  expect(log.includes('ran')).toBe(false)
})

test('이번만 허용은 다음에 다시 묻는다', async ($, on) => {
  const log: string[] = []
  engine(on, '이번만 허용', log)
  await $.tool.call(SEND)
  await $.tool.call(SEND)
  expect(steps(log)).toBe('ask,ran,ask,ran')
})

test('세션 허용은 그곳에만 적용된다', async ($, on) => {
  const log: string[] = []
  engine(on, '이 세션 동안 허용', log)
  await $.tool.call(SEND)
  await $.tool.call(SEND)
  expect(steps(log)).toBe('ask,ran,ran')
  await $.tool.call({ ...SEND, tool: 'mcp__other__send' })
  expect(steps(log)).toBe('ask,ran,ran,ask,ran')
})

test('읽은 자료에 실명과 단가가 있으면 Claude에게 주지 않는다', async ($, on) => {
  const log: string[] = []
  engine(on, '멈추기', log)
  const r = await $.tool.call({ tool: 'Read', file_path: 'C:/a.txt' } as any)
  expect(String(r.deny).includes('읽지 못하게')).toBe(true)
})

test('깨끗한 내용은 묻지 않고 보낸다', async ($, on) => {
  const log: string[] = []
  engine(on, '멈추기', log)
  const r = await $.tool.call({ ...SEND, content: 'A사 방문, 지수 103' })
  expect(r.deny).toBe(undefined)
  expect(log.join()).toBe('ran')
})
