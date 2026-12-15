/** 아침 브리핑: 진행현황.md의 "다음 할 일"에서 기한을 뽑는 순수 함수 모음. */

export type Task = { folder: string; text: string; due?: number; late?: boolean }
export type Line = { kind: 'late' | 'today' | 'soon' | 'info'; text: string }
export type Briefing = { at: number; date: string; title: string; lines: Line[]; footer: string }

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

type Hit = { day: number; isDeadline: boolean }

const datesIn = (text: string, today: number): Hit[] => {
  const hits: Hit[] = []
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
    if (day === undefined) continue
    const start = m.index ?? 0
    const after = text.slice(start + m[0].length, start + m[0].length + 16)
    const before = text.slice(Math.max(0, start - 6), start)
    const isDeadline =
      /^\s*(\([^)]*\))?\s*(\d{1,2}[시:]\S*\s*)?(까지|마감|기한)/.test(after) || /(기한|마감|납기)\s*:?\s*$|(^|[^\d\s)])\s*~\s*$/.test(before)
    hits.push({ day, isDeadline })
  }
  return hits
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
    const hits = datesIn(text, today)
    const next = hits.filter(h => h.day >= today).sort((a, b) => a.day - b.day)[0]
    const missed = hits.filter(h => h.day < today && h.isDeadline).sort((a, b) => b.day - a.day)[0]
    const due = next ?? missed
    tasks.push({ folder, text, ...(due ? { due: due.day, late: !next } : {}) })
  })
  return tasks
}

const MAX = 8
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

export const compose = (tasks: readonly Task[], now: number): Briefing => {
  const today = dayOf(now)
  const dated = tasks.filter((t): t is Task & { due: number } => t.due !== undefined)
  // 2주 넘게 지난 기한은 적어 둔 뒤 안 고친 줄일 때가 많아 뺀다
  const near = dated
    .filter(t => (t.late ? today - t.due <= 14 : t.due - today <= 7))
    .sort((a, b) => a.due - b.due)
  const lines = near.slice(0, MAX).map((t): Line => {
    const gap = t.due - today
    const when = gap < 0 ? `${-gap}일 지남` : gap === 0 ? '오늘' : `D-${gap}`
    return { kind: gap < 0 ? 'late' : gap === 0 ? 'today' : 'soon', text: `[${when}] ${t.folder} · ${cut(t.text, 46)}` }
  })
  if (lines.length === 0) lines.push({ kind: 'info', text: '일주일 안에 기한이 잡힌 일이 없어요.' })
  const more = near.length - MAX
  const rest = tasks.length - near.length
  const footer = [more > 0 ? `기한 임박 ${more}건 더` : '', rest > 0 ? `그 밖의 할 일 ${rest}건` : ''].filter(Boolean).join(' · ')
  const date = ymd(today)
  const week = '일월화수목금토'[new Date(today * DAY).getUTCDay()]
  return { at: now, date, title: `${Number(date.slice(5, 7))}/${Number(date.slice(8))}(${week}) 오늘 챙길 일`, lines, footer }
}

export const asText = (b: Briefing): string =>
  [`🐾 ${b.title}`, ...b.lines.map(l => `- ${l.text}`), b.footer].filter(Boolean).join('\n')
