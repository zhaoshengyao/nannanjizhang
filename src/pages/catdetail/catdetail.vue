<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAppStore } from '../../store/app'
import { money, num, dayKey, srcName, timeLabel, monthLabel, monthKey, monthStartOf, monthEndOf } from '../../utils/money'
import type { Record as Bill } from '../../utils/threshold'

const store = useAppStore()
const catId = ref('')
/** 月度：从月度统计进入；年度：从年度分类合计进入 */
const mode = ref<'month' | 'year'>('month')
const month = ref(monthKey())
const year = ref(Number(monthKey().slice(0, 4)))

const cat = computed(() => store.catOf(catId.value))
const list = computed(() => {
  const s = mode.value === 'year' ? new Date(year.value, 0, 1).getTime() : monthStartOf(month.value)
  const e = mode.value === 'year' ? new Date(year.value + 1, 0, 1).getTime() : monthEndOf(month.value)
  return store.s.records
    .filter(r => r.type !== 'income' && r.catId === catId.value && r.ts >= s && r.ts < e)
    .sort((a, b) => b.ts - a.ts)
})
const total = computed(() => list.value.reduce((a, r) => a + r.amount, 0))

/** 按天分组，天数从新到旧 */
const groups = computed(() => {
  const map: Record<string, { key: string; label: string; total: number; items: Bill[] }> = {}
  list.value.forEach(r => {
    const d = new Date(r.ts)
    const key = dayKey(d)
    if (!map[key]) map[key] = { key, label: `${d.getMonth() + 1}月${d.getDate()}日`, total: 0, items: [] }
    map[key].items.push(r)
    map[key].total += r.amount
  })
  return Object.keys(map).sort((a, b) => (a < b ? 1 : -1)).map(k => map[k])
})

const rangeLabel = computed(() => (mode.value === 'year' ? `${year.value}年` : monthLabel(month.value)))
const heroLabel = computed(() => (mode.value === 'year' ? '该分类全年支出' : '该分类当月支出'))
const emptyText = computed(() => `${rangeLabel.value}在「${cat.value.name}」下还没有支出`)

onLoad((q: any) => {
  if (q?.cat) {
    try {
      catId.value = decodeURIComponent(String(q.cat))
    } catch (e) {
      catId.value = String(q.cat)
    }
  }
  if (q?.year) {
    const y = Number(q.year)
    if (y > 1900 && y < 3000) {
      mode.value = 'year'
      year.value = y
    }
  }
  if (q?.month) month.value = String(q.month)
  if (!catId.value) {
    uni.showToast({ title: '分类不存在', icon: 'none' })
    setTimeout(() => uni.navigateBack(), 600)
  }
})

function openRecord(id: string) {
  uni.navigateTo({ url: '/pages/record/record?id=' + id })
}
</script>

<template>
  <view class="page">
    <view class="sb-space"></view>
    <view class="top-bar">
      <text class="top-nav" @tap="uni.navigateBack()">‹ 返回</text>
      <text class="top-title">{{ cat.name }}明细</text>
      <text class="top-spacer"></text>
    </view>

    <month-bar v-if="mode === 'month'" :model="month" @update:model="month = $event" />

    <view class="hero">
      <view class="hero-top">
        <view class="hero-ico">{{ cat.icon }}</view>
        <view class="hero-main">
          <text class="hero-name">{{ cat.name }}</text>
          <text class="hero-sub">{{ rangeLabel }} · {{ list.length }} 笔</text>
        </view>
      </view>
      <text class="hero-label">{{ heroLabel }}</text>
      <view class="hero-kpi">{{ money(total) }}</view>
    </view>

    <view v-if="groups.length" class="card">
      <view v-for="g in groups" :key="g.key" class="day-block">
        <view class="row-between day-head">
          <text class="card-title">{{ g.label }}</text>
          <text class="more">{{ g.items.length }} 笔 · {{ money(g.total) }}</text>
        </view>
        <view class="list-row" v-for="r in g.items" :key="r.id" @tap="openRecord(r.id)">
          <view class="tile" :class="r.source">{{ cat.icon }}</view>
          <view class="li-main">
            <text class="li-t">{{ r.note || cat.name }}</text>
            <text class="li-s">
              <text class="src" :class="'src-' + r.source">{{ srcName(r.source) }}</text>
              {{ timeLabel(r.ts) }}
            </text>
          </view>
          <text class="li-amt">-{{ num(r.amount) }}</text>
        </view>
      </view>
    </view>
    <view v-else class="card empty-card">{{ emptyText }}</view>

    <view class="fineprint">仅统计支出；点击任意一笔可查看或修改。</view>
  </view>
</template>

<style lang="scss" scoped>
.page { min-height: 100vh; padding: 0 32rpx 40rpx; box-sizing: border-box; display: flex; flex-direction: column; gap: 16rpx; padding-top: 16rpx; }
.sb-space { height: var(--status-bar-height, 88rpx); }
/* #ifdef H5 */
.page { padding-top: 0; }
.sb-space { height: 0; }
/* #endif */
.top-bar { display: flex; align-items: center; justify-content: space-between; height: 80rpx; }
.top-nav { font-size: 28rpx; color: #5C4B3A; }
.top-title { font-size: 34rpx; font-weight: 600; }
.top-spacer { width: 88rpx; }
.hero {
  background: linear-gradient(140deg, #FFF0BE 0%, #FFC93C 46%, #F0A32E 100%);
  border-radius: 32rpx;
  padding: 28rpx 32rpx 26rpx;
  color: #5C2C05;
  box-shadow: 0 14rpx 36rpx rgba(210,118,15,.20);
}
.hero-top { display: flex; align-items: center; gap: 16rpx; margin-bottom: 18rpx; }
.hero-ico { width: 64rpx; height: 64rpx; border-radius: 22rpx; background: rgba(255,255,255,.55); display: flex; align-items: center; justify-content: center; font-size: 30rpx; }
.hero-main { flex: 1; min-width: 0; }
.hero-name { display: block; font-size: 30rpx; font-weight: 600; }
.hero-sub { font-size: 22rpx; color: rgba(92,44,5,.72); }
.hero-label { font-size: 24rpx; color: rgba(92,44,5,.75); }
.hero-kpi { font-size: 56rpx; font-weight: 700; line-height: 1.3; font-variant-numeric: tabular-nums; }
.card { background: #FFFFFF; border: 1rpx solid rgba(60,40,18,.05); border-radius: 32rpx; padding: 28rpx; box-shadow: 0 10rpx 30rpx rgba(60,40,18,.06); }
.day-block + .day-block { margin-top: 8rpx; }
.day-head { margin-bottom: 4rpx; }
.list-row { display: flex; align-items: center; gap: 20rpx; padding: 20rpx 0; border-bottom: 1rpx solid #F8F1E5; }
.list-row:last-child { border-bottom: 0; }
.tile { width: 68rpx; height: 68rpx; border-radius: 22rpx; background: #F4EBDA; display: flex; align-items: center; justify-content: center; font-size: 26rpx; font-weight: 600; color: #5C4B3A; }
.tile.wx { background: rgba(7,193,96,.12); color: #07934C; }
.tile.ali { background: rgba(22,119,255,.12); color: #1463D6; }
.li-main { flex: 1; min-width: 0; }
.li-t { font-size: 26rpx; font-weight: 500; }
.li-s { font-size: 20rpx; color: #9C8C79; margin-top: 6rpx; display: flex; gap: 8rpx; align-items: center; }
.li-amt { font-size: 28rpx; font-weight: 600; font-variant-numeric: tabular-nums; }
.src { padding: 2rpx 12rpx; border-radius: 10rpx; font-size: 20rpx; font-weight: 600; }
.src-wx { background: rgba(7,193,96,.10); color: #07934C; }
.src-ali { background: rgba(22,119,255,.10); color: #1463D6; }
.src-manual { background: #F4EADA; color: #7A6956; }
.empty-card { padding: 56rpx 0; text-align: center; font-size: 24rpx; color: #9C8C79; }
</style>
