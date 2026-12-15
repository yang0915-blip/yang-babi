/** 아침 브리핑: 진행현황.md의 "다음 할 일"에서 오늘 날짜가 적힌 일을 뽑는 순수 함수 모음. */

export type Task = { folder: string; text: string; isToday: boolean }
export type Briefing = { at: number; date: string; title: string; lines: { folder: string; text: string }[] }

const DAY = 86_400_000
/** 한국 시간 기준 날짜 번호(1970-01-01부터 며칠째). */
export const dayOf = (ms: number): number => Math.floor((ms + 9 * 3_600_000) / DAY)
const ymd = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)
const toDay = (y: number, m: number, d: number): number | undefined => {
  const t = Date.UTC(y, m - 1, d)
  const back = new Date(t)
  return back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? t / DAY : undefined
}

const DATE =
  /(?<![\d./-])(?:(20\d\d|\d\d)[.\-/](\d{1,2})[.\-/](\d{1,2})|(\d{1,2})\/(\d{1,2})|(\d{1,2})월\s*(\d{1,2})일)(?![\d/]|\.\d)/g

const datesIn = (text: string, today: number): number[] => {
  const days: number[] = []
  for (const m of text.matchAll(DATE)) {
    const month = Number(m[2] ?? m[4] ?? m[6])
    const date = Number(m[3] ?? m[5] ?? m[7])
    let day: number | undefined
    if (m[1]) day = toDay(Number(m[1].length === 2 ? `20${m[1]}` : m[1]), month, date)
    else {
      // 연도가 없으면 오늘과 가장 가까운 해로 본다 (12월에 적은 1/18은 내년)
      const year = new Date(today * DAY).getUTCFullYear()
      day = [year - 1, year, year + 1]
        .map(y => toDay(y, month, date))
        .filter((d): d is number => d !== undefined)
        .sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0]
    }
    if (day !== undefined) days.push(day)
  }
  return days
}

const clean = (s: string) =>
  s
    .replace(/\*\*|__|`|~~/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

const RULE = /^\|[\s:|-]+\|?\s*$/

/** "다음 할 일" 아래의 안 끝난 일만. 들여 쓴 세부 줄은 뺀다. */
export const tasksIn = (markdown: string, folder: string, today: number): Task[] => {
  const tasks: Task[] = []
  let level = 0
  const lines = markdown.replace(/^﻿/, '').split(/\r?\n/)
  lines.forEach((line, i) => {
    const head = /^(#+)\s*(.*)$/.exec(line)
    if (head) {
      const depth = (head[1] ?? '').length
      const name = head[2] ?? ''
      if (/다음\s*할\s*일/.test(name)) level = /이전/.test(name) ? 0 : depth
      else if (depth <= level) level = 0
      return
    }
    if (level === 0) return
    let text: string | undefined
    const item = /^(?:[-*+]|\d+(?:-\d+)?[.)])\s+(.*)$/.exec(line)
    if (item) text = item[1]
    else if (line.startsWith('|') && !RULE.test(line) && !RULE.test(lines[i + 1] ?? '')) {
      text = line
        .split('|')
        .map(c => c.trim())
        .filter(Boolean)
        .join(' ')
    }
    if (!text || /^\[[xX]\]/.test(text) || /^~~.*~~$/.test(text.trim()) || /^[([]?완료/.test(text)) return
    text = clean(text.replace(/^\[ \]\s*/, ''))
    if (!text) return
    tasks.push({ folder, text, isToday: datesIn(text, today).includes(today) })
  })
  return tasks
}

const MAX = 5
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** 강아지가 할 말. 오늘 날짜가 적힌 일만 담는다. */
export const compose = (tasks: readonly Task[], now: number): Briefing => {
  const lines = tasks
    .filter(t => t.isToday)
    .slice(0, MAX)
    .map(t => ({ folder: t.folder, text: cut(t.text, 60) }))
  const title = lines.length > 0 ? '오늘은 이거 챙겨줘!' : '오늘까지인 일은 없어!'
  return { at: now, date: ymd(dayOf(now)), title, lines }
}

export const asText = (b: Briefing): string => [`🐾 ${b.title}`, ...b.lines.map(l => `- ${l.folder}: ${l.text}`)].join('\n')
