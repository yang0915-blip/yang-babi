import type { PetState } from '../types'

const W = 48
const H = 40
const TOP = 12

const PAL: Record<string, string> = {
  K: '#2a1709',
  X: '#3a2210',
  E: '#5e3416',
  D: '#8a552b',
  B: '#c58a4e',
  L: '#ecc28a',
  N: '#121212',
  W: '#ffffff',
  P: '#f27b9b',
  p: '#c9506f',
  G: '#c9d1d9',
  g: '#7f8a95',
  S: '#8fdcff',
  Y: '#ffd84a',
  b: '#5b3426',
  c: '#3e2219',
  T: '#fff4e2',
  U: '#3f86d9',
  u: '#9ccaf2',
}

const PAW_PRINT = ['.x.x.', 'x...x', '..xx.', '.xxx.']

const pawPrint = (g: Grid, x0: number, y0: number, c: string) =>
  PAW_PRINT.forEach((row, dy) => [...row].forEach((ch, dx) => ch === 'x' && px(g, x0 + dx, y0 + dy, c)))

export const TAG = { cx: 41.2, base: 38.3, size: 3.3, text: '양바비' }

const nameTag = (g: Grid) => {
  rect(g, 29, 34, 47, 39, 'K')
  rect(g, 30, 35, 46, 38, 'T')
  pawPrint(g, 30, 35, 'U')
  pawPrint(g, 1, 35, 'u')
  pawPrint(g, 7, 36, 'u')
}

type Grid = (string | null)[][]
type Tail = 'rest' | 'up1' | 'up2'
type Paw = 'rest' | 'type1' | 'type2' | 'up1' | 'up2'
type Pose = { tail: Tail; paw: Paw; tongue: boolean; blink: boolean; laptop: boolean; spark: number }

const blank = (): Grid => Array.from({ length: H }, () => Array<string | null>(W).fill(null))

const px = (g: Grid, x: number, y: number, c: string) => {
  const row = g[y]
  if (row && x >= 0 && x < W) row[x] = c
}

const rect = (g: Grid, x0: number, y0: number, x1: number, y1: number, c: string) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(g, x, y, c)
}

const ell = (g: Grid, cx: number, cy: number, rx: number, ry: number, c: string) => {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / rx
      const dy = (y + 0.5 - cy) / ry
      if (dx * dx + dy * dy <= 1) px(g, x, y, c)
    }
}

const TAILS: Record<Tail, [number, number][]> = {
  rest: [[6, 29], [4, 30], [2.5, 31]],
  up1: [[6, 25], [4.5, 22], [3.5, 19], [3, 16]],
  up2: [[7, 24], [7.5, 21], [8.5, 18], [10, 15.5]],
}

const ear = (g: Grid, cx: number, flip: number) => {
  ell(g, cx, 17, 3.6, 7.5, 'E')
  ell(g, cx + flip * 0.8, 15, 1.4, 4.5, 'D')
  ell(g, cx, 22.5, 3.2, 2.2, 'X')
  for (const dx of [-3, -1, 1, 3]) px(g, Math.round(cx + dx), 25, 'X')
  px(g, Math.round(cx - 2), 26, 'X')
  px(g, Math.round(cx + 2), 26, 'X')
}

const paw = (g: Grid, x: number, y: number) => {
  ell(g, x, y, 2.6, 1.7, 'L')
  px(g, Math.round(x) - 1, Math.round(y), 'D')
  px(g, Math.round(x) + 1, Math.round(y), 'D')
}

const drawLaptop = (g: Grid, spark: number) => {
  rect(g, 15, 26, 34, 33, 'G')
  rect(g, 15, 33, 34, 33, 'g')
  rect(g, 15, 26, 34, 26, 'S')
  ell(g, 24.5, 29.5, 1.6, 1.4, 'W')
  if (spark === 1) {
    px(g, 13, 24, 'Y')
    px(g, 36, 22, 'Y')
  } else if (spark === 2) {
    px(g, 12, 21, 'Y')
    px(g, 37, 25, 'Y')
  }
}

const drawDog = (g: Grid, p: Pose) => {
  TAILS[p.tail].forEach(([x, y], i) => {
    ell(g, x, y, 2.2 - i * 0.2, 1.8, i % 2 ? 'D' : 'E')
    px(g, Math.round(x) + 1, Math.round(y), 'L')
  })

  ell(g, 13, 28, 9, 5, 'B')
  ell(g, 11, 25, 6.5, 2, 'D')
  for (let x = 6; x <= 18; x += 2) px(g, x, 32, 'L')

  ell(g, 24.5, 26, 7.5, 6.5, 'B')
  ell(g, 24.5, 28, 5, 4.5, 'L')
  for (const x of [21, 23, 25, 27]) px(g, x, 33, 'L')

  ear(g, 15.5, 1)
  ear(g, 34.5, -1)

  ell(g, 25, 12.5, 8.2, 7.5, 'B')
  ell(g, 25, 7, 5.2, 1.9, 'D')
  rect(g, 24, 6, 26, 9, 'D')

  ell(g, 26, 17.3, 4.8, 3.2, 'L')
  ell(g, 26.3, 15.3, 2.3, 1.6, 'N')
  px(g, 25, 14, 'g')

  if (p.blink) {
    rect(g, 19, 12, 21, 12, 'N')
    rect(g, 29, 12, 31, 12, 'N')
  } else {
    rect(g, 19, 10, 21, 12, 'N')
    rect(g, 29, 10, 31, 12, 'N')
    px(g, 19, 10, 'W')
    px(g, 29, 10, 'W')
  }
  rect(g, 19, 9, 20, 9, 'L')
  rect(g, 30, 9, 31, 9, 'L')

  rect(g, 23, 19, 29, 19, 'E')
  px(g, 22, 18, 'E')
  px(g, 30, 18, 'E')
  if (p.tongue) {
    rect(g, 24, 20, 28, 24, 'P')
    ell(g, 26, 24.5, 2.6, 2, 'P')
    rect(g, 26, 21, 26, 24, 'p')
  }

  if (p.laptop) drawLaptop(g, p.spark)

  if (p.paw === 'rest') {
    rect(g, 19, 29, 21, 31, 'B')
    rect(g, 28, 29, 30, 31, 'B')
    paw(g, 20, 32.5)
    paw(g, 29, 32.5)
  } else if (p.paw === 'type1' || p.paw === 'type2') {
    const up = p.paw === 'type1'
    paw(g, 19.5, up ? 25.5 : 27)
    paw(g, 29.5, up ? 27 : 25.5)
  } else {
    const d = p.paw === 'up1' ? 0 : -1.5
    rect(g, 19, 29, 21, 31, 'B')
    paw(g, 20, 32.5)
    ell(g, 31.5, 25 + d, 2, 2.6, 'B')
    ell(g, 34, 21.5 + d, 2.3, 2.4, 'B')
    paw(g, 35.5, 19.5 + d)
  }
}

const outline = (g: Grid) => {
  const filled = (x: number, y: number) => {
    const c = g[y]?.[x]
    return c !== null && c !== undefined && c !== 'Y' && c !== 'K'
  }
  const out: [number, number][] = []
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (!g[y]?.[x] && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)))
        out.push([x, y])
  for (const [x, y] of out) px(g, x, y, 'K')
}

const bench = (g: Grid) => {
  for (let y = 34; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (g[y]?.[x]) continue
      px(g, x, y, y === 36 || y === 39 ? 'c' : 'b')
    }
}

type Run = [number, number, number, string]

const runs = (p: Pose): Run[] => {
  const g = blank()
  drawDog(g, p)
  outline(g)
  bench(g)
  nameTag(g)
  const out: Run[] = []
  for (let y = 0; y < H; y++) {
    let x = 0
    while (x < W) {
      const c = g[y]?.[x]
      if (!c) {
        x++
        continue
      }
      let end = x
      while (g[y]?.[end + 1] === c) end++
      out.push([x, y, end - x + 1, PAL[c] ?? '#000'])
      x = end + 1
    }
  }
  return out
}

const frame = (p: Pose): string =>
  runs(p)
    .map(([x, y, w, fill]) => `<rect x="${x}" y="${y + TOP}" width="${w}" height="1" fill="${fill}"/>`)
    .join('')

const BASE: Pose = { tail: 'rest', paw: 'rest', tongue: true, blink: false, laptop: false, spark: 0 }

const POSES: Record<PetState, [Pose, Pose, number, number]> = {
  idle: [BASE, { ...BASE, blink: true }, 3.2, 0.92],
  working: [
    { ...BASE, tongue: false, laptop: true, paw: 'type1', spark: 1 },
    { ...BASE, tongue: false, laptop: true, paw: 'type2', spark: 2 },
    0.5,
    0.5,
  ],
  waiting: [
    { ...BASE, tongue: false, paw: 'up1', tail: 'up1' },
    { ...BASE, tongue: false, paw: 'up2', tail: 'up1' },
    0.8,
    0.5,
  ],
  done: [
    { ...BASE, tail: 'up1' },
    { ...BASE, tail: 'up2' },
    0.35,
    0.5,
  ],
}

const BUBBLE: Partial<Record<PetState, string>> = {
  waiting: '확인해줘!',
  done: '끝났어!',
}

const bubble = (text: string): string =>
  `<g><rect x="11" y="1" width="26" height="8.5" rx="2" fill="#fff" stroke="${PAL.K}" stroke-width="0.6"/>` +
  `<path d="M22 9.3 L25 12.5 L25 9.3 Z" fill="#fff" stroke="${PAL.K}" stroke-width="0.6" stroke-linejoin="round"/>` +
  `<rect x="22.3" y="8.8" width="2.4" height="1" fill="#fff"/>` +
  `<text x="24" y="7" text-anchor="middle" font-size="5" font-weight="700" font-family="'Malgun Gothic','Apple SD Gothic Neo',sans-serif" fill="${PAL.K}">${text}</text></g>`

const stateFrames = (state: PetState) => {
  const [a, b, dur, split] = POSES[state]
  return { frames: [runs(a), runs(b)], dur, split, bubble: BUBBLE[state] ?? '' }
}

/** 바탕화면 창(viewer/babi.ps1)이 읽는 그림 데이터: 네 가지 상태 전부와 메뉴 글자. */
export const allFrames = () => ({
  w: W,
  h: H,
  top: TOP,
  tag: TAG,
  states: {
    idle: stateFrames('idle'),
    working: stateFrames('working'),
    waiting: stateFrames('waiting'),
    done: stateFrames('done'),
  },
  labels: {
    title: '양바비',
    sizePrefix: '크기: ',
    sizes: ['작게', '보통', '크게', '아주 크게'],
    wheel: '(마우스 휠로 세밀하게 조절)',
    topmost: '항상 위에 표시',
    reset: '위치 초기화',
    shortcut: '바탕화면 아이콘 만들기',
    brief: '오늘 브리핑 보기',
    briefClose: '클릭하면 닫혀요',
    names: '협력사 명단 고치기',
    folders: '브리핑 폴더 정하기',
    close: '양바비 닫기',
  },
})

export const petSvg = (state: PetState): string => {
  const [a, b, dur, split] = POSES[state]
  const anim = (vals: string) =>
    `<animate attributeName="opacity" values="${vals}" keyTimes="0;${split}" dur="${dur}s" calcMode="discrete" repeatCount="indefinite"/>`
  const text = BUBBLE[state]
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H + TOP}" width="${W * 6}" height="${(H + TOP) * 6}" shape-rendering="crispEdges">` +
    (text ? bubble(text) : '') +
    `<g>${anim('1;0')}${frame(a)}</g>` +
    `<g opacity="0">${anim('0;1')}${frame(b)}</g>` +
    `<text x="${TAG.cx}" y="${TOP + TAG.base}" text-anchor="middle" font-size="${TAG.size}" font-weight="700" font-family="'Malgun Gothic','Apple SD Gothic Neo',sans-serif" fill="${PAL.E}">${TAG.text}</text>` +
    `</svg>`
  )
}
