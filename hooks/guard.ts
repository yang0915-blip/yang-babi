/** 보안 경비견: 글에서 협력사 실명·단가·품번을 찾는 순수 함수 모음. 명단은 PC의 names.txt에만 있다. */

export type Found = { names: string[]; price: boolean; part: boolean }

/** 메모장 목록 파일을 읽는다. 빈 줄과 # 줄은 건너뛴다. */
export const parseList = (text: string): string[] =>
  text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line !== '' && !line.startsWith('#'))

/** 도구에 들어가거나 나온 값을 "이름: 값" 줄글로 편다. */
export const flatten = (value: unknown, key = ''): string => {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.map(v => flatten(v, key)).join('\n')
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([k, v]) => flatten(v, k))
      .join('\n')
  }
  return key ? `${key}: ${String(value)}` : String(value)
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const nameIn = (text: string, name: string): boolean => {
  const body = escape(name).replace(/\s+/g, '\\s*')
  // 영문 이름은 다른 단어의 일부일 때 잡지 않는다
  const source = /^[\x20-\x7e]+$/.test(name) ? `(?<![A-Za-z])${body}(?![A-Za-z])` : body
  return new RegExp(source, 'i').test(text)
}

const WORD = '(?:단가|견적가|매입가|납품가|공급가|unit[ _]?price)'
const PRICES = [
  // 단가 1,234 / 단가는 350원 / 단가 $0.45
  new RegExp(
    `${WORD}[^\\n]{0,30}?(?:[$₩¥€]\\s*\\d|\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?\\s*(?:원|KRW|USD|RMB|CNY|JPY|EUR|엔|위안|달러))`,
    'i',
  ),
  // 단가: 1234  (비율·날짜는 제외)
  new RegExp(`${WORD}["']?\\s*[:=]\\s*["']?\\d+(?:\\.\\d+)?(?![\\d.]|\\s*[%년월일/-])`, 'i'),
]
const HEADER = new RegExp(WORD, 'i')
const CELL = /(?:^|[|,\t])\s*"?\d[\d,]*(?:\.\d+)?"?\s*(?=[|,\t]|$)/

/** 제목 줄에 "단가"가 있고 아래 줄에 숫자 칸이 있는 표. */
const priceTable = (text: string): boolean => {
  const lines = text.split('\n')
  return lines.some(
    (line, i) =>
      HEADER.test(line) &&
      /[|,\t]/.test(line) &&
      lines.slice(i + 1, i + 6).some(row => /[|,\t]/.test(row) && CELL.test(row.trimEnd())),
  )
}

const PART = /(?<![\w-])\d{5}-?[A-Z][A-Z0-9]\d{3}(?![\w-])|(?<![\w-])\d{5}-\d{5}(?![\w-])/

export const inspect = (text: string, names: readonly string[]): Found => ({
  names: names.filter(name => nameIn(text, name)),
  price: PRICES.some(p => p.test(text)) || priceTable(text),
  part: PART.test(text),
})

const LOCAL_SERVERS = /^(ccd_.*|visualize|terminal|computer-use|scheduled-tasks|mcp-registry|plugin-authoring)$/
const READ_VERB = /^(get|list|search|read|query|fetch|find|show|describe|view|guide)/

/** PC 밖으로 내용을 보내는 도구면 보낼 곳(허용을 기억하는 단위)을, 아니면 undefined를 준다. */
export const destination = (tool: string): string | undefined => {
  if (/^(WebSearch|WebFetch|RemoteTrigger|SendToProject|SendToProjectContext)$/.test(tool)) return tool
  const m = /^mcp__(.+?)__(.+)$/.exec(tool)
  if (!m) return undefined
  const server = m[1] ?? ''
  const action = (m[2] ?? '').replace(/^notion-(calendar-)?/, '')
  if (LOCAL_SERVERS.test(server) || READ_VERB.test(action)) return undefined
  return server
}

/** 보낼 때는 하나라도 있으면, 읽을 때는 실명이 단가·품번과 함께 있을 때만 세운다. */
export const isRisky = (f: Found, way: 'send' | 'read'): boolean =>
  way === 'send' ? f.names.length > 0 || f.price || f.part : f.names.length > 0 && (f.price || f.part)

const mask = (name: string) => (name[0] ?? '') + '○'.repeat(Math.max(1, Math.min(4, name.length - 1)))

/** 사람에게 보여 줄 요약. 실명은 첫 글자만 남긴다. */
export const describe = (f: Found): string =>
  [
    f.names.length > 0 ? `협력사 실명 ${f.names.length}곳(${f.names.slice(0, 3).map(mask).join(', ')})` : '',
    f.price ? '단가' : '',
    f.part ? '품번' : '',
  ]
    .filter(Boolean)
    .join(' · ')
