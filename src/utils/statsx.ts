import { monthKey, monthStartOf, monthEndOf, shiftMonth, dayKey } from './money'
import type { Record as Bill } from './threshold'

const isExp = (r: Bill) => r.type !== 'income'

/** 时间戳所在月份 YYYY-MM */
function mkOf(ts: number): string {
  const d = new Date(ts)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
}

export function expensesOfMonth(records: Bill[], mk: string): Bill[] {
  const s = monthStartOf(mk), e = monthEndOf(mk)
  return records.filter(r => isExp(r) && r.ts >= s && r.ts < e)
}

export function expenseOfMonth(records: Bill[], mk: string): number {
  return expensesOfMonth(records, mk).reduce((a, r) => a + r.amount, 0)
}

export interface Compare {
  prev: number
  prevDiff: number
  prevPct: number | null
  yoy: number
  yoyDiff: number
  yoyPct: number | null
}

/** 环比（上一个月）与同比（去年同月），只比支出 */
export function compareMonth(records: Bill[], mk: string): Compare {
  const cur = expenseOfMonth(records, mk)
  const prev = expenseOfMonth(records, shiftMonth(mk, -1))
  const [y, m] = mk.split('-')
  const yoy = expenseOfMonth(records, (Number(y) - 1) + '-' + m)
  return {
    prev,
    prevDiff: cur - prev,
    prevPct: prev > 0 ? (cur - prev) / prev * 100 : null,
    yoy,
    yoyDiff: cur - yoy,
    yoyPct: yoy > 0 ? (cur - yoy) / yoy * 100 : null
  }
}

/** 当月金额最大的 N 笔支出 */
export function topExpenses(records: Bill[], mk: string, n = 5): Bill[] {
  return expensesOfMonth(records, mk).slice().sort((a, b) => b.amount - a.amount).slice(0, n)
}

export interface NoteStat { note: string; count: number; total: number }

/** 当月高频备注（≥2 笔），按合计金额排序 */
export function topNotes(records: Bill[], mk: string, n = 5): NoteStat[] {
  const map: Record<string, NoteStat> = {}
  expensesOfMonth(records, mk).forEach(r => {
    const note = (r.note || '').trim()
    if (!note) return
    if (!map[note]) map[note] = { note, count: 0, total: 0 }
    map[note].count++
    map[note].total += r.amount
  })
  return Object.keys(map)
    .map(k => map[k])
    .filter(x => x.count >= 2)
    .sort((a, b) => b.total - a.total)
    .slice(0, n)
}

export interface Point { key: string; label: string; amt: number }

/** 近 days 天每日支出（含今天） */
export function dailySeries(records: Bill[], days = 7): Point[] {
  const now = new Date()
  const arr: Point[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const key = dayKey(d)
    const amt = records.reduce((a, r) => (isExp(r) && dayKey(new Date(r.ts)) === key ? a + r.amount : a), 0)
    arr.push({ key, label: (d.getMonth() + 1) + '/' + d.getDate(), amt })
  }
  return arr
}

/** 近 months 个月每月支出（含当月） */
export function monthlySeries(records: Bill[], months = 6): Point[] {
  const cur = monthKey()
  const arr: Point[] = []
  for (let i = months - 1; i >= 0; i--) {
    const mk = shiftMonth(cur, -i)
    arr.push({ key: mk, label: Number(mk.split('-')[1]) + '月', amt: expenseOfMonth(records, mk) })
  }
  return arr
}

export interface Recurring { note: string; catId: string; months: number; avg: number; last: number }

/**
 * 疑似固定支出：同一备注 + 同一分类，在近 N 个月中至少 3 个月出现，
 * 且各月金额波动不超过 20%（房租、会员、通勤这类）。
 */
export function recurringItems(records: Bill[], monthsBack = 6): Recurring[] {
  const cur = monthKey()
  const allowed = new Set<string>()
  for (let i = 0; i < monthsBack; i++) allowed.add(shiftMonth(cur, -i))

  const map: Record<string, { note: string; catId: string; byMonth: Record<string, number[]> }> = {}
  records.forEach(r => {
    if (!isExp(r)) return
    const mk = mkOf(r.ts)
    if (!allowed.has(mk)) return
    const note = (r.note || '').trim()
    if (note.length < 2) return
    const k = note + '|' + r.catId
    if (!map[k]) map[k] = { note, catId: r.catId, byMonth: {} }
    const bucket = map[k].byMonth[mk] || (map[k].byMonth[mk] = [])
    bucket.push(r.amount)
  })

  const out: Recurring[] = []
  Object.keys(map).forEach(k => {
    const g = map[k]
    const mks = Object.keys(g.byMonth)
    if (mks.length < 3) return
    const sums = mks.map(m => g.byMonth[m].reduce((a, b) => a + b, 0))
    const avg = sums.reduce((a, b) => a + b, 0) / sums.length
    if (avg <= 0) return
    const max = Math.max.apply(null, sums)
    const min = Math.min.apply(null, sums)
    if ((max - min) / avg > 0.2) return
    const lastMk = mks.slice().sort()[mks.length - 1]
    out.push({
      note: g.note,
      catId: g.catId,
      months: mks.length,
      avg,
      last: g.byMonth[lastMk].reduce((a, b) => a + b, 0)
    })
  })
  return out.sort((a, b) => b.months - a.months || b.avg - a.avg).slice(0, 6)
}

export type AnomalyType = 'dup' | 'big' | 'gap'

export interface Anomaly {
  type: AnomalyType
  title: string
  desc: string
  ids: string[]
}

/**
 * 账单体检：
 * 1) 同日同金额同备注出现多笔 → 可能重复记账
 * 2) 近 3 个月里超过当月平均单笔 3 倍且 ≥300 的支出 → 异常大额
 * 3) 连续 7–60 天没有支出 → 可能漏记
 */
export function detectAnomalies(records: Bill[]): Anomaly[] {
  const out: Anomaly[] = []
  const exps = records.filter(isExp).slice().sort((a, b) => b.ts - a.ts)

  const dupMap: Record<string, Bill[]> = {}
  exps.forEach(r => {
    const note = (r.note || '').trim()
    if (!note) return
    const k = dayKey(new Date(r.ts)) + '|' + r.amount.toFixed(2) + '|' + note
    ;(dupMap[k] = dupMap[k] || []).push(r)
  })
  Object.keys(dupMap).forEach(k => {
    const arr = dupMap[k]
    if (arr.length < 2) return
    out.push({
      type: 'dup',
      title: '可能重复记账',
      desc: `${arr[0].note} · ¥${arr[0].amount.toFixed(2)} · 同一天 ${arr.length} 笔`,
      ids: arr.map(r => r.id)
    })
  })

  const byMonth: Record<string, Bill[]> = {}
  exps.forEach(r => { const mk = mkOf(r.ts); (byMonth[mk] = byMonth[mk] || []).push(r) })
  Object.keys(byMonth).sort().slice(-3).forEach(mk => {
    const arr = byMonth[mk]
    if (arr.length < 5) return
    const avg = arr.reduce((a, r) => a + r.amount, 0) / arr.length
    const limit = Math.max(avg * 3, 300)
    arr.filter(r => r.amount >= limit).slice(0, 2).forEach(r => {
      out.push({
        type: 'big',
        title: '异常大额支出',
        desc: `${mk} · ${r.note || '未填写备注'} · ¥${r.amount.toFixed(2)}`,
        ids: [r.id]
      })
    })
  })

  if (exps.length) {
    const gapDays = Math.floor((Date.now() - exps[0].ts) / 86400000)
    if (gapDays >= 7 && gapDays <= 60) {
      out.push({
        type: 'gap',
        title: '近期没有支出记录',
        desc: `已连续 ${gapDays} 天没有支出，若正常消费请确认是否有漏记`,
        ids: []
      })
    }
  }

  return out.slice(0, 8)
}

export interface YearSummary {
  totalExpense: number
  totalIncome: number
  months: Point[]
  cats: { catId: string; amt: number }[]
  activeDays: number
  avgPerActiveDay: number
  maxMonth: Point | null
  maxRecord: Bill | null
  weekday: string
}

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** 年度汇总：月份、分类、记账天数、最大单笔、最常消费的星期 */
export function yearSummary(records: Bill[], year: number): YearSummary {
  const start = new Date(year, 0, 1).getTime()
  const end = new Date(year + 1, 0, 1).getTime()
  const months: Point[] = []
  for (let m = 1; m <= 12; m++) {
    months.push({ key: year + '-' + String(m).padStart(2, '0'), label: m + '月', amt: 0 })
  }
  const catMap: Record<string, number> = {}
  const days = new Set<string>()
  const wd = [0, 0, 0, 0, 0, 0, 0]
  let totalExpense = 0
  let totalIncome = 0
  let maxRecord: Bill | null = null

  records.forEach(r => {
    if (r.ts < start || r.ts >= end) return
    const d = new Date(r.ts)
    if (!isExp(r)) { totalIncome += r.amount; return }
    totalExpense += r.amount
    months[d.getMonth()].amt += r.amount
    catMap[r.catId] = (catMap[r.catId] || 0) + r.amount
    days.add(dayKey(d))
    wd[d.getDay()]++
    if (!maxRecord || r.amount > maxRecord.amount) maxRecord = r
  })

  const cats = Object.keys(catMap)
    .map(id => ({ catId: id, amt: catMap[id] }))
    .sort((a, b) => b.amt - a.amt)

  const maxMonth = months.slice().sort((a, b) => b.amt - a.amt)[0]
  let wi = 0
  for (let i = 1; i < 7; i++) if (wd[i] > wd[wi]) wi = i

  return {
    totalExpense,
    totalIncome,
    months,
    cats,
    activeDays: days.size,
    avgPerActiveDay: days.size ? totalExpense / days.size : 0,
    maxMonth: maxMonth && maxMonth.amt > 0 ? maxMonth : null,
    maxRecord,
    weekday: wd[wi] ? WEEKDAY_NAMES[wi] : '—'
  }
}
