<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAppStore } from '../../store/app'
import { money, num, dayKey, timeLabel, monthKey, monthLabel } from '../../utils/money'
import { compareMonth, dailySeries, monthlySeries, topExpenses, topNotes, recurringItems, type Point } from '../../utils/statsx'

const store = useAppStore()

/** 月度 / 年度 */
const mode = ref<'month' | 'year'>('month')
/** 月度下的四个视图：分类占比 / 日历 / 榜单 / 趋势 */
const monthView = ref<'cat' | 'calendar' | 'rank' | 'trend'>('cat')

const thisYear = Number(monthKey().slice(0, 4))
const viewYear = ref(thisYear)
/** 最早有账单的年份，避免一直往前翻到无数据的年份 */
const firstYear = computed(() => {
  if (!store.s.records.length) return thisYear
  return new Date(store.s.records.reduce((a, r) => Math.min(a, r.ts), Date.now())).getFullYear()
})

function shiftYear(d: number) {
  const next = viewYear.value + d
  if (next > thisYear || next < firstYear.value) return
  viewYear.value = next
}

// —— 月度 ——
const viewRecords = computed(() => store.api.recordsOfMonth(store.s.viewMonth))
const catsArr = computed(() => {
  const m = store.api.catSpendOfMonth(store.s.viewMonth)
  const arr = store.s.cats.map(c => ({ cat: c, amt: m[c.id] || 0 })).filter(x => x.amt > 0)
  arr.sort((a, b) => b.amt - a.amt)
  return arr
})
const total = computed(() => store.api.spentOfMonth(store.s.viewMonth))
const maxCat = computed(() => catsArr.value[0]?.amt || 1)
const biggest = computed(() => {
  const recs = viewRecords.value.filter(r => r.type !== 'income')
  return recs.slice().sort((a, b) => b.amount - a.amount)[0]
})
/** 日均：当月按已过天数，历史月份按整月天数 */
const dayCount = computed(() => {
  const [y, m] = store.s.viewMonth.split('-').map(Number)
  if (store.s.viewMonth === monthKey()) return new Date().getDate()
  return new Date(y, m, 0).getDate()
})
const avg = computed(() => total.value / Math.max(dayCount.value, 1))
const heroLabel = computed(() => `${monthLabel(store.s.viewMonth)}支出`)
/** 支出笔数：收入笔数不计入，和上方分类、日历口径一致 */
const expenseCount = computed(() => viewRecords.value.filter(r => r.type !== 'income').length)

/** 日历：每天支出合计（收入不计） */
const todayStr = computed(() => dayKey())
const calCells = computed(() => {
  const [y, m] = store.s.viewMonth.split('-').map(Number)
  const firstWeekday = new Date(y, m - 1, 1).getDay() // 0 = 周日
  const days = new Date(y, m, 0).getDate()
  const dayMap: Record<number, number> = {}
  viewRecords.value.forEach(r => {
    if (r.type === 'income') return
    const d = new Date(r.ts).getDate()
    dayMap[d] = (dayMap[d] || 0) + r.amount
  })
  const cells: { day: number; amt: number; key: string }[] = []
  for (let i = 0; i < firstWeekday; i++) cells.push({ day: 0, amt: 0, key: 'p' + i })
  for (let d = 1; d <= days; d++) {
    cells.push({ day: d, amt: dayMap[d] || 0, key: dayKey(new Date(y, m - 1, d)) })
  }
  return cells
})
const calSpendDays = computed(() => calCells.value.filter(c => c.day > 0 && c.amt > 0).length)

/** 日历点选某天后，在下方展开当天明细 */
const selDay = ref(0)
const calDayRecords = computed(() => {
  if (!selDay.value) return []
  const [y, m] = store.s.viewMonth.split('-').map(Number)
  const key = dayKey(new Date(y, m - 1, selDay.value))
  return viewRecords.value
    .filter(r => r.type !== 'income' && dayKey(new Date(r.ts)) === key)
    .sort((a, b) => b.ts - a.ts)
})
const calDayTotal = computed(() => calDayRecords.value.reduce((a, r) => a + r.amount, 0))

function toggleDay(day: number) {
  if (!day) return
  selDay.value = selDay.value === day ? 0 : day
}

watch(() => store.s.viewMonth, () => { selDay.value = 0 })
watch(monthView, () => { selDay.value = 0 })

function openRecord(id: string) {
  uni.navigateTo({ url: '/pages/record/record?id=' + id })
}

/** 环比 / 同比 */
const cmp = computed(() => compareMonth(store.s.records, store.s.viewMonth))
function pctText(p: number | null): string {
  if (p == null) return ''
  if (Math.abs(p) < 0.05) return '持平'
  return (p > 0 ? '↑' : '↓') + Math.abs(p).toFixed(1) + '%'
}

/** 榜单 */
const topList = computed(() => topExpenses(store.s.records, store.s.viewMonth, 5))
const noteList = computed(() => topNotes(store.s.records, store.s.viewMonth, 5))
function shortDate(ts: number): string {
  const d = new Date(ts)
  return (d.getMonth() + 1) + '月' + d.getDate() + '日'
}

/** 趋势：近 7 天 / 近 6 个月，用 canvas 画折线 */
const trendRange = ref<'7d' | '6m'>('7d')
const trendPoints = computed<Point[]>(() =>
  trendRange.value === '7d' ? dailySeries(store.s.records, 7) : monthlySeries(store.s.records, 6)
)
const trendMax = computed(() => Math.max(1, ...trendPoints.value.map(p => p.amt)))
const trendSum = computed(() => trendPoints.value.reduce((a, p) => a + p.amt, 0))

let trendTimer: ReturnType<typeof setTimeout> | null = null

function drawTrend() {
  try {
    const pts = trendPoints.value
    const W = uni.upx2px(630)
    const H = uni.upx2px(300)
    const ctx = uni.createCanvasContext('trendCanvas')
    const padL = uni.upx2px(24), padR = uni.upx2px(24), padT = uni.upx2px(30), padB = uni.upx2px(46)
    const iw = W - padL - padR
    const ih = H - padT - padB
    const max = Math.max(1, ...pts.map(p => p.amt))

    ctx.setStrokeStyle('#EFE2CC')
    ctx.setLineWidth(1)
    for (let i = 0; i <= 3; i++) {
      const y = padT + ih / 3 * i
      ctx.beginPath()
      ctx.moveTo(padL, y)
      ctx.lineTo(W - padR, y)
      ctx.stroke()
    }

    const step = pts.length > 1 ? iw / (pts.length - 1) : iw
    const xy = pts.map((p, i) => ({
      x: padL + step * i,
      y: padT + ih - (p.amt / max) * ih
    }))

    // 面积
    ctx.beginPath()
    ctx.moveTo(xy[0].x, padT + ih)
    xy.forEach(pt => ctx.lineTo(pt.x, pt.y))
    ctx.lineTo(xy[xy.length - 1].x, padT + ih)
    ctx.closePath()
    ctx.setFillStyle('rgba(210,118,15,0.10)')
    ctx.fill()

    // 折线
    ctx.beginPath()
    ctx.setStrokeStyle('#D2760F')
    ctx.setLineWidth(2)
    xy.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)))
    ctx.stroke()

    // 数据点与文字
    ctx.setFontSize(10)
    xy.forEach((pt, i) => {
      ctx.beginPath()
      ctx.setFillStyle('#D2760F')
      ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2)
      ctx.fill()

      ctx.setTextAlign('center')
      ctx.setFillStyle('#9C8C79')
      ctx.fillText(pts[i].label, pt.x, H - uni.upx2px(16))

      if (pts[i].amt > 0) {
        ctx.setFillStyle('#5C4B3A')
        ctx.fillText(String(Math.round(pts[i].amt)), pt.x, pt.y - 8)
      }
    })
    ctx.draw()
  } catch (e) {}
}

function scheduleTrend() {
  if (trendTimer) clearTimeout(trendTimer)
  trendTimer = setTimeout(() => {
    if (monthView.value === 'trend') drawTrend()
  }, 80)
}

watch([monthView, trendRange, trendPoints], () => scheduleTrend())
onMounted(() => scheduleTrend())

/** 近 6 个月重复出现的固定支出 */
const recurring = computed(() => (viewYear.value === thisYear ? recurringItems(store.s.records, 6) : []))

function openReport() {
  uni.navigateTo({ url: '/pages/report/report?year=' + viewYear.value })
}

/** 日历里的小额显示：过大时压缩，避免格子放不下 */
function calAmt(n: number): string {
  if (n <= 0) return ''
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  if (n >= 1000) return String(Math.round(n))
  return n % 1 === 0 ? String(n) : n.toFixed(1)
}

function openCat(catId: string) {
  uni.navigateTo({
    url: `/pages/catdetail/catdetail?cat=${encodeURIComponent(catId)}&month=${store.s.viewMonth}`
  })
}

/** 年度分类合计：查看该分类全年的支出明细 */
function openYearCat(catId: string) {
  uni.navigateTo({
    url: `/pages/catdetail/catdetail?cat=${encodeURIComponent(catId)}&year=${viewYear.value}`
  })
}

// —— 年度：一次遍历完成 12 个月合计与分类合计，避免导入大量账单后反复全表扫描 ——
const yearStats = computed(() => {
  const y = viewYear.value
  const start = new Date(y, 0, 1).getTime()
  const end = new Date(y + 1, 0, 1).getTime()
  const months: { mk: string; label: string; amt: number }[] = []
  for (let m = 1; m <= 12; m++) {
    months.push({ mk: y + '-' + String(m).padStart(2, '0'), label: m + '月', amt: 0 })
  }
  const catMap: Record<string, number> = {}
  store.s.records.forEach(r => {
    if (r.type === 'income' || r.ts < start || r.ts >= end) return
    months[new Date(r.ts).getMonth()].amt += r.amount
    catMap[r.catId] = (catMap[r.catId] || 0) + r.amount
  })
  return { months, catMap }
})
const yearMonths = computed(() => yearStats.value.months)
const yearMax = computed(() => Math.max(1, ...yearMonths.value.map(x => x.amt)))
const yearTotal = computed(() => yearMonths.value.reduce((a, x) => a + x.amt, 0))
const yearActiveMonths = computed(() => yearMonths.value.filter(x => x.amt > 0).length)
const yearAvg = computed(() => yearTotal.value / Math.max(yearActiveMonths.value, 1))
const yearBiggest = computed(() => yearMonths.value.slice().sort((a, b) => b.amt - a.amt)[0])

const yearCatArr = computed(() => {
  const m = yearStats.value.catMap
  const arr = store.s.cats.map(c => ({ cat: c, amt: m[c.id] || 0 })).filter(x => x.amt > 0)
  arr.sort((a, b) => b.amt - a.amt)
  return arr
})
const yearMaxCat = computed(() => yearCatArr.value[0]?.amt || 1)

/** 切到年度时，优先停留在正在浏览的月份所在的年份 */
function switchMode(v: 'month' | 'year') {
  if (v === 'year') {
    const y = Number(store.s.viewMonth.slice(0, 4))
    if (y >= firstYear.value && y <= thisYear) viewYear.value = y
  }
  mode.value = v
}

function openMonth(mk: string) {
  if (mk > monthKey()) return
  store.s.viewMonth = mk
  mode.value = 'month'
  monthView.value = 'cat'
}
</script>

<template>
  <view class="page">
    <view class="sb-space"></view>
    <view class="top-bar">
      <text class="top-spacer"></text>
      <text class="top-title">统计</text>
      <text class="top-spacer"></text>
    </view>

    <view class="seg-mode">
      <text class="seg-mode-i" :class="{ on: mode === 'month' }" @tap="switchMode('month')">月度</text>
      <text class="seg-mode-i" :class="{ on: mode === 'year' }" @tap="switchMode('year')">年度</text>
    </view>

    <!-- ============ 月度 ============ -->
    <view v-if="mode === 'month'" class="wrap">
      <month-bar :model="store.s.viewMonth" @update:model="store.s.viewMonth = $event" />

      <view class="seg-view">
        <text class="seg-view-i" :class="{ on: monthView === 'cat' }" @tap="monthView = 'cat'">分类</text>
        <text class="seg-view-i" :class="{ on: monthView === 'calendar' }" @tap="monthView = 'calendar'">日历</text>
        <text class="seg-view-i" :class="{ on: monthView === 'rank' }" @tap="monthView = 'rank'">榜单</text>
        <text class="seg-view-i" :class="{ on: monthView === 'trend' }" @tap="monthView = 'trend'">趋势</text>
      </view>

      <view class="hero">
        <text class="hero-label">{{ heroLabel }}</text>
        <view class="hero-kpi">{{ money(total) }}</view>
        <view class="cmp" v-if="cmp.prev > 0 || cmp.yoy > 0">
          <text class="cmp-i" v-if="cmp.prev > 0">较上月 {{ pctText(cmp.prevPct) }}</text>
          <text class="cmp-i" v-if="cmp.yoy > 0">较去年同月 {{ pctText(cmp.yoyPct) }}</text>
        </view>
        <view class="stat-grid">
          <view class="stat"><text class="stat-b">{{ money(avg) }}</text><text class="stat-s">日均</text></view>
          <view class="stat"><text class="stat-b">{{ biggest ? money(biggest.amount) : '—' }}</text><text class="stat-s">最大单笔</text></view>
          <view class="stat"><text class="stat-b">{{ expenseCount }}</text><text class="stat-s">支出笔数</text></view>
        </view>
      </view>

      <view v-if="monthView === 'cat'" class="card">
        <view class="row-between" style="margin-bottom:12rpx;">
          <text class="card-title">分类占比</text>
          <text class="more">共 {{ catsArr.length }} 类</text>
        </view>
        <view v-if="catsArr.length">
          <view class="cat-row" v-for="x in catsArr" :key="x.cat.id" @tap="openCat(x.cat.id)">
            <view class="cat-ico">{{ x.cat.icon }}</view>
            <view class="cat-main">
              <view class="row-between">
                <text class="cat-name">{{ x.cat.name }}</text>
                <text class="cat-amt">{{ money(x.amt) }} · {{ total ? Math.round(x.amt / total * 100) : 0 }}%</text>
              </view>
              <view class="mini-bar"><view class="mb-fill" :style="{ width: Math.max(6, x.amt / maxCat * 100) + '%' }"></view></view>
            </view>
            <text class="chev">›</text>
          </view>
        </view>
        <view v-else class="empty">这个月还没有支出</view>
      </view>

      <view v-else-if="monthView === 'calendar'" class="card">
        <view class="row-between" style="margin-bottom:16rpx;">
          <text class="card-title">{{ monthLabel(store.s.viewMonth) }}</text>
          <text class="more">有支出 {{ calSpendDays }} 天</text>
        </view>
        <view class="cal-week">
          <text class="cal-wd" v-for="w in ['日','一','二','三','四','五','六']" :key="w">{{ w }}</text>
        </view>
        <view class="cal-grid">
          <view
            v-for="c in calCells" :key="c.key"
            class="cal-cell"
            :class="{
              blank: c.day === 0,
              has: c.amt > 0,
              sel: c.day === selDay,
              today: c.day > 0 && c.key === todayStr
            }"
            @tap="toggleDay(c.day)"
          >
            <text v-if="c.day > 0" class="cal-day">{{ c.day }}</text>
            <text v-if="c.day > 0 && c.amt > 0" class="cal-amt">{{ calAmt(c.amt) }}</text>
          </view>
        </view>
        <view class="cal-legend">点击日期查看当天明细</view>

        <view v-if="selDay" class="cal-day-box">
          <view class="row-between cal-day-head">
            <text class="card-title">{{ selDay }}日</text>
            <text class="more">{{ calDayRecords.length }} 笔 · 支出 {{ money(calDayTotal) }}</text>
          </view>
          <view v-if="calDayRecords.length">
            <view class="list-row" v-for="r in calDayRecords" :key="r.id" @tap="openRecord(r.id)">
              <view class="tile" :class="r.source">{{ store.catOf(r.catId).icon }}</view>
              <view class="li-main">
                <text class="li-t">{{ r.note || store.catOf(r.catId).name }}</text>
                <text class="li-s">{{ store.catOf(r.catId).name }} · {{ timeLabel(r.ts) }}</text>
              </view>
              <text class="li-amt">-{{ num(r.amount) }}</text>
            </view>
          </view>
          <view v-else class="empty-day">这天没有支出</view>
        </view>
      </view>

      <view v-else-if="monthView === 'rank'" class="rank-wrap">
        <view class="card">
          <view class="row-between" style="margin-bottom:12rpx;">
            <text class="card-title">单笔 Top 5</text>
            <text class="more">{{ monthLabel(store.s.viewMonth) }}</text>
          </view>
          <view v-if="topList.length">
            <view class="rank-row" v-for="(r, i) in topList" :key="r.id" @tap="openRecord(r.id)">
              <text class="rank-no" :class="{ top: i < 3 }">{{ i + 1 }}</text>
              <view class="cat-ico">{{ store.catOf(r.catId).icon }}</view>
              <view class="rank-main">
                <text class="rank-t">{{ r.note || store.catOf(r.catId).name }}</text>
                <text class="rank-s">{{ shortDate(r.ts) }} · {{ store.catOf(r.catId).name }}</text>
              </view>
              <text class="rank-amt">{{ money(r.amount) }}</text>
            </view>
          </view>
          <view v-else class="empty">这个月还没有支出</view>
        </view>

        <view class="card">
          <view class="row-between" style="margin-bottom:12rpx;">
            <text class="card-title">高频备注</text>
            <text class="more">出现 2 笔以上</text>
          </view>
          <view v-if="noteList.length">
            <view class="note-row" v-for="x in noteList" :key="x.note">
              <text class="note-t">{{ x.note }}</text>
              <text class="note-s">{{ x.count }} 笔</text>
              <text class="note-amt">{{ money(x.total) }}</text>
            </view>
          </view>
          <view v-else class="empty">暂无可聚合的备注</view>
        </view>
      </view>

      <view v-else class="card">
        <view class="row-between" style="margin-bottom:16rpx;">
          <text class="card-title">支出趋势</text>
          <text class="more">最高 {{ money(trendMax) }}</text>
        </view>
        <view class="seg-view" style="margin-bottom:12rpx;">
          <text class="seg-view-i" :class="{ on: trendRange === '7d' }" @tap="trendRange = '7d'">最近 7 天</text>
          <text class="seg-view-i" :class="{ on: trendRange === '6m' }" @tap="trendRange = '6m'">最近 6 个月</text>
        </view>
        <canvas canvas-id="trendCanvas" id="trendCanvas" class="trend-canvas"></canvas>
        <view class="cal-legend">合计 {{ money(trendSum) }} · 按今天往前推算，收入不计入</view>
      </view>

      <view class="fineprint">统计只算所选月份的支出，收入单独记录，不参与预算告警。</view>
    </view>

    <!-- ============ 年度 ============ -->
    <view v-else class="wrap">
      <view class="mb">
        <text class="arr" :class="{ off: viewYear <= firstYear }" @tap="shiftYear(-1)">‹</text>
        <text class="lab">{{ viewYear }}年</text>
        <text class="arr" :class="{ off: viewYear >= thisYear }" @tap="shiftYear(1)">›</text>
      </view>

      <view class="hero">
        <text class="hero-label">{{ viewYear }}年支出</text>
        <view class="hero-kpi">{{ money(yearTotal) }}</view>
        <view class="stat-grid">
          <view class="stat"><text class="stat-b">{{ money(yearAvg) }}</text><text class="stat-s">月均</text></view>
          <view class="stat"><text class="stat-b">{{ yearBiggest && yearBiggest.amt ? yearBiggest.label : '—' }}</text><text class="stat-s">最高月</text></view>
          <view class="stat"><text class="stat-b">{{ yearActiveMonths }}</text><text class="stat-s">记账月数</text></view>
        </view>
      </view>

      <view class="report-entry" @tap="openReport">
        <view class="re-main">
          <text class="re-t">{{ viewYear }} 年度报告</text>
          <text class="re-s">收支、月度、分类与年度亮点</text>
        </view>
        <text class="chev">›</text>
      </view>

      <view class="card">
        <view class="row-between" style="margin-bottom:12rpx;">
          <text class="card-title">每月支出</text>
          <text class="more">点击查看该月</text>
        </view>
        <view class="m-row" v-for="x in yearMonths" :key="x.mk" @tap="openMonth(x.mk)">
          <text class="m-name">{{ x.label }}</text>
          <view class="mini-bar m-bar"><view class="mb-fill" :style="{ width: x.amt > 0 ? Math.max(4, x.amt / yearMax * 100) + '%' : '0%' }"></view></view>
          <text class="m-amt" :class="{ zero: !x.amt }">{{ x.amt ? money(x.amt) : '—' }}</text>
        </view>
      </view>

      <view class="card">
        <view class="row-between" style="margin-bottom:12rpx;">
          <text class="card-title">分类合计</text>
          <text class="more">共 {{ yearCatArr.length }} 类</text>
        </view>
        <view v-if="yearCatArr.length">
          <view class="cat-row" v-for="x in yearCatArr" :key="x.cat.id" @tap="openYearCat(x.cat.id)">
            <view class="cat-ico">{{ x.cat.icon }}</view>
            <view class="cat-main">
              <view class="row-between">
                <text class="cat-name">{{ x.cat.name }}</text>
                <text class="cat-amt">{{ money(x.amt) }} · {{ yearTotal ? Math.round(x.amt / yearTotal * 100) : 0 }}%</text>
              </view>
              <view class="mini-bar"><view class="mb-fill" :style="{ width: Math.max(6, x.amt / yearMaxCat * 100) + '%' }"></view></view>
            </view>
            <text class="chev">›</text>
          </view>
        </view>
        <view v-else class="empty">这一年还没有支出</view>
      </view>

      <view v-if="recurring.length" class="card">
        <view class="row-between" style="margin-bottom:12rpx;">
          <text class="card-title">疑似固定支出</text>
          <text class="more">近 6 个月重复出现</text>
        </view>
        <view class="rank-row" v-for="x in recurring" :key="x.note + x.catId">
          <view class="cat-ico">{{ store.catOf(x.catId).icon }}</view>
          <view class="rank-main">
            <text class="rank-t">{{ x.note }}</text>
            <text class="rank-s">已持续 {{ x.months }} 个月 · 月均 {{ money(x.avg) }}</text>
          </view>
          <text class="rank-amt">{{ money(x.last) }}</text>
        </view>
      </view>

      <view class="fineprint">年度统计只算支出，收入不计入每月合计与分类合计。</view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.page { min-height: 100vh; padding: 0 32rpx 40rpx; box-sizing: border-box; display: flex; flex-direction: column; gap: 16rpx; padding-top: 16rpx; }
.sb-space { height: var(--status-bar-height, 88rpx); }
/* #ifdef H5 */
/* 浏览器没有状态栏，去掉顶部预留；并扣除 tabBar 高度避免多出一屏空白 */
.page { min-height: calc(100vh - 58px); padding-top: 0; }
.sb-space { height: 0; }
/* #endif */
.top-bar { display: flex; align-items: center; justify-content: space-between; height: 80rpx; }
.top-title { font-size: 34rpx; font-weight: 600; }
.top-spacer { width: 88rpx; }
.wrap { display: flex; flex-direction: column; gap: 16rpx; }
.seg-mode { display: flex; background: #F4EBDB; border-radius: 22rpx; padding: 6rpx; }
.seg-mode-i { flex: 1; text-align: center; height: 64rpx; line-height: 64rpx; font-size: 26rpx; color: #5C4B3A; border-radius: 18rpx; }
.seg-mode-i.on { background: #FFFFFF; color: #D2760F; font-weight: 600; box-shadow: 0 4rpx 12rpx rgba(60,40,18,.08); }
.seg-view { display: flex; gap: 12rpx; justify-content: center; }
.seg-view-i { padding: 8rpx 32rpx; border-radius: 999rpx; background: #FFFFFF; font-size: 24rpx; color: #5C4B3A; border: 1rpx solid rgba(60,40,18,.06); }
.seg-view-i.on { background: #FFF2DC; color: #A55A08; font-weight: 600; border-color: rgba(210,118,15,.30); }
.hero {
  background: linear-gradient(140deg, #FFF0BE 0%, #FFC93C 46%, #F0A32E 100%);
  border-radius: 32rpx;
  padding: 32rpx 32rpx 24rpx;
  color: #5C2C05;
  box-shadow: 0 14rpx 36rpx rgba(210,118,15,.20);
  position: relative;
  overflow: hidden;
}
.hero::before {
  content: '';
  position: absolute;
  width: 240rpx; height: 240rpx;
  right: -80rpx; top: -120rpx;
  border-radius: 50%;
  background: rgba(255,255,255,.45);
}
.hero-label { font-size: 24rpx; color: rgba(92,44,5,.75); position: relative; z-index: 1; }
.hero-kpi { font-size: 60rpx; font-weight: 700; letter-spacing: -1rpx; line-height: 1.25; font-variant-numeric: tabular-nums; position: relative; z-index: 1; }
.stat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16rpx; margin-top: 24rpx; padding-top: 24rpx; border-top: 1rpx solid rgba(92,44,5,.22); position: relative; z-index: 1; }
.stat { text-align: center; }
.stat-b { display: block; font-size: 32rpx; font-weight: 700; margin-bottom: 6rpx; font-variant-numeric: tabular-nums; color: #5C2C05; }
.stat-s { font-size: 20rpx; color: rgba(92,44,5,.70); }
.cat-row { display: flex; align-items: center; gap: 18rpx; padding: 16rpx 0; }
.cat-ico { width: 60rpx; height: 60rpx; border-radius: 20rpx; background: #FFF6E4; display: flex; align-items: center; justify-content: center; font-size: 28rpx; flex: 0 0 60rpx; }
.cat-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10rpx; }
.cat-name { font-size: 24rpx; font-weight: 500; }
.cat-amt { font-size: 22rpx; color: #5C4B3A; font-variant-numeric: tabular-nums; }
.chev { font-size: 32rpx; color: #C9B79F; flex: 0 0 auto; }
.mini-bar { width: 100%; height: 12rpx; border-radius: 999rpx; background: #F4EADA; overflow: hidden; display: flex; }
.mb-fill { height: 100%; border-radius: 999rpx; background: linear-gradient(90deg, #FFC93C, #D2760F); }
.empty { padding: 48rpx 0; text-align: center; font-size: 24rpx; color: #9C8C79; }
/* 年度：月份行 */
.mb { display: flex; align-items: center; justify-content: center; gap: 24rpx; }
.arr { width: 56rpx; height: 56rpx; line-height: 56rpx; text-align: center; border-radius: 50%; background: #FFFFFF; color: #5C4B3A; font-size: 30rpx; box-shadow: 0 6rpx 16rpx rgba(60,40,18,.06); }
.arr.off { color: #D9C9B4; }
.lab { font-size: 28rpx; font-weight: 600; min-width: 200rpx; text-align: center; }
.m-row { display: flex; align-items: center; gap: 16rpx; padding: 12rpx 0; }
.m-name { width: 88rpx; font-size: 24rpx; color: #5C4B3A; flex: 0 0 88rpx; }
.m-bar { flex: 1; }
.m-amt { width: 170rpx; text-align: right; font-size: 24rpx; font-weight: 600; font-variant-numeric: tabular-nums; flex: 0 0 170rpx; }
.m-amt.zero { color: #BFAE99; font-weight: 400; }
/* 日历 */
.cal-week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8rpx; padding-bottom: 8rpx; }
.cal-wd { text-align: center; font-size: 20rpx; color: #9C8C79; }
.cal-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8rpx; }
.cal-cell { height: 92rpx; box-sizing: border-box; border-radius: 16rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2rpx; background: #FFFBF1; }
.cal-cell.blank { background: transparent; }
.cal-cell.has { background: #FFF2DC; }
.cal-cell.today { border: 2rpx solid #D2760F; }
.cal-day { font-size: 22rpx; color: #5C4B3A; }
.cal-cell.has .cal-day { color: #A55A08; font-weight: 600; }
.cal-cell.sel { background: #FFE0A8; }
.cal-cell.sel .cal-day { color: #8A4A05; font-weight: 700; }
.cal-amt { font-size: 18rpx; color: #D2760F; font-variant-numeric: tabular-nums; }
.cal-legend { margin-top: 16rpx; font-size: 20rpx; color: #9C8C79; }
/* 环比 / 同比 */
.cmp { display: flex; gap: 12rpx; flex-wrap: wrap; margin-top: 10rpx; position: relative; z-index: 1; }
.cmp-i { font-size: 20rpx; color: #5C2C05; background: rgba(255,255,255,.45); padding: 4rpx 14rpx; border-radius: 999rpx; }
/* 榜单 */
.rank-wrap { display: flex; flex-direction: column; gap: 16rpx; }
.rank-row { display: flex; align-items: center; gap: 16rpx; padding: 14rpx 0; border-bottom: 1rpx solid #F8F1E5; }
.rank-row:last-child { border-bottom: 0; }
.rank-no { width: 36rpx; text-align: center; font-size: 26rpx; font-weight: 700; color: #C9B79F; flex: 0 0 36rpx; }
.rank-no.top { color: #D2760F; }
.rank-main { flex: 1; min-width: 0; }
.rank-t { display: block; font-size: 24rpx; font-weight: 500; }
.rank-s { font-size: 20rpx; color: #9C8C79; margin-top: 4rpx; }
.rank-amt { font-size: 26rpx; font-weight: 600; font-variant-numeric: tabular-nums; }
.note-row { display: flex; align-items: center; gap: 16rpx; padding: 14rpx 0; border-bottom: 1rpx solid #F8F1E5; }
.note-row:last-child { border-bottom: 0; }
.note-t { flex: 1; min-width: 0; font-size: 24rpx; }
.note-s { font-size: 20rpx; color: #9C8C79; }
.note-amt { font-size: 24rpx; font-weight: 600; font-variant-numeric: tabular-nums; }
/* 趋势 */
.trend-canvas { width: 630rpx; height: 300rpx; display: block; margin: 0 auto; }
/* 年度报告入口 */
.report-entry { display: flex; align-items: center; gap: 16rpx; background: #FFFFFF; border: 1rpx solid rgba(60,40,18,.05); border-radius: 28rpx; padding: 24rpx 28rpx; box-shadow: 0 10rpx 30rpx rgba(60,40,18,.06); }
.re-main { flex: 1; min-width: 0; }
.re-t { display: block; font-size: 26rpx; font-weight: 600; }
.re-s { font-size: 20rpx; color: #9C8C79; margin-top: 4rpx; }
/* 日历点选后的当天明细 */
.cal-day-box { margin-top: 20rpx; padding-top: 16rpx; border-top: 1rpx solid #F4EADA; }
.cal-day-head { margin-bottom: 4rpx; }
.empty-day { padding: 28rpx 0; text-align: center; font-size: 22rpx; color: #9C8C79; }
.list-row { display: flex; align-items: center; gap: 20rpx; padding: 18rpx 0; border-bottom: 1rpx solid #F8F1E5; }
.list-row:last-child { border-bottom: 0; }
.tile { width: 64rpx; height: 64rpx; border-radius: 20rpx; background: #F4EBDA; display: flex; align-items: center; justify-content: center; font-size: 24rpx; font-weight: 600; color: #5C4B3A; flex: 0 0 64rpx; }
.tile.wx { background: rgba(7,193,96,.12); color: #07934C; }
.tile.ali { background: rgba(22,119,255,.12); color: #1463D6; }
.li-main { flex: 1; min-width: 0; }
.li-t { font-size: 24rpx; font-weight: 500; }
.li-s { font-size: 20rpx; color: #9C8C79; margin-top: 4rpx; }
.li-amt { font-size: 26rpx; font-weight: 600; font-variant-numeric: tabular-nums; }
</style>
