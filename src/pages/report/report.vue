<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAppStore } from '../../store/app'
import { money } from '../../utils/money'
import { yearSummary } from '../../utils/statsx'

const store = useAppStore()
const year = ref(new Date().getFullYear())

const sum = computed(() => yearSummary(store.s.records, year.value))
const maxMonthAmt = computed(() => Math.max(1, ...sum.value.months.map(m => m.amt)))
const topCats = computed(() =>
  sum.value.cats.slice(0, 5).map(c => ({ cat: store.catOf(c.catId), amt: c.amt }))
)
const maxCatAmt = computed(() => topCats.value[0]?.amt || 1)
const balance = computed(() => sum.value.totalIncome - sum.value.totalExpense)

function barHeight(amt: number): string {
  if (amt <= 0) return '0%'
  return Math.max(4, amt / maxMonthAmt.value * 100) + '%'
}

onLoad((q: any) => {
  const y = Number(q?.year)
  if (y > 1900 && y < 3000) year.value = y
})

function back() { uni.navigateBack() }
</script>

<template>
  <view class="page">
    <view class="sb-space"></view>
    <view class="top-bar">
      <text class="top-nav" @tap="back">‹ 返回</text>
      <text class="top-title">{{ year }} 年度报告</text>
      <text class="top-spacer"></text>
    </view>

    <view class="hero">
      <text class="hero-label">{{ year }}年总支出</text>
      <view class="hero-kpi">{{ money(sum.totalExpense) }}</view>
      <view class="stat-grid">
        <view class="stat"><text class="stat-b">{{ sum.activeDays }}</text><text class="stat-s">记账天数</text></view>
        <view class="stat"><text class="stat-b">{{ money(sum.avgPerActiveDay) }}</text><text class="stat-s">日均支出</text></view>
        <view class="stat"><text class="stat-b">{{ sum.maxMonth ? sum.maxMonth.label : '—' }}</text><text class="stat-s">最高月</text></view>
      </view>
    </view>

    <view class="card">
      <text class="card-title">收支总览</text>
      <view class="income-row">
        <view class="ir-item">
          <text class="ir-label">支出</text>
          <text class="ir-amt">{{ money(sum.totalExpense) }}</text>
        </view>
        <view class="ir-item">
          <text class="ir-label">收入</text>
          <text class="ir-amt income">{{ money(sum.totalIncome) }}</text>
        </view>
        <view class="ir-item">
          <text class="ir-label">结余</text>
          <text class="ir-amt" :class="{ income: balance >= 0, minus: balance < 0 }">{{ money(balance) }}</text>
        </view>
      </view>
      <text class="income-tip">结余 = 收入 − 支出，仅统计本年度已记录的账单。</text>
    </view>

    <view class="card">
      <view class="row-between" style="margin-bottom:16rpx;">
        <text class="card-title">每月支出</text>
        <text class="more">单位：元</text>
      </view>
      <view class="bars">
        <view class="bar-col" v-for="m in sum.months" :key="m.key">
          <view class="bar-wrap">
            <view class="bar" :class="{ max: sum.maxMonth && m.key === sum.maxMonth.key }" :style="{ height: barHeight(m.amt) }"></view>
          </view>
          <text class="bar-label">{{ m.label }}</text>
        </view>
      </view>
    </view>

    <view class="card">
      <view class="row-between" style="margin-bottom:12rpx;">
        <text class="card-title">分类 Top 5</text>
        <text class="more">共 {{ sum.cats.length }} 类</text>
      </view>
      <view v-if="topCats.length">
        <view class="cat-row" v-for="x in topCats" :key="x.cat.id">
          <view class="cat-ico">{{ x.cat.icon }}</view>
          <view class="cat-main">
            <view class="row-between">
              <text class="cat-name">{{ x.cat.name }}</text>
              <text class="cat-amt">{{ money(x.amt) }} · {{ sum.totalExpense ? Math.round(x.amt / sum.totalExpense * 100) : 0 }}%</text>
            </view>
            <view class="mini-bar"><view class="mb-fill" :style="{ width: Math.max(6, x.amt / maxCatAmt * 100) + '%' }"></view></view>
          </view>
        </view>
      </view>
      <view v-else class="empty">这一年还没有支出</view>
    </view>

    <view class="card">
      <text class="card-title">年度亮点</text>
      <view class="hl-grid">
        <view class="hl">
          <text class="hl-v">{{ sum.maxRecord ? money(sum.maxRecord.amount) : '—' }}</text>
          <text class="hl-l">最大单笔{{ sum.maxRecord && sum.maxRecord.note ? ' · ' + sum.maxRecord.note : '' }}</text>
        </view>
        <view class="hl">
          <text class="hl-v">{{ sum.maxMonth ? money(sum.maxMonth.amt) : '—' }}</text>
          <text class="hl-l">最高月{{ sum.maxMonth ? ' · ' + sum.maxMonth.label : '' }}</text>
        </view>
        <view class="hl">
          <text class="hl-v">{{ sum.weekday }}</text>
          <text class="hl-l">最常消费的星期</text>
        </view>
        <view class="hl">
          <text class="hl-v">{{ topCats.length ? topCats[0].cat.name : '—' }}</text>
          <text class="hl-l">花费最多的分类</text>
        </view>
      </view>
    </view>

    <view class="fineprint">报告只统计支出与收入，不含预算与告警信息；数据全部保存在本机。</view>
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
.hero-kpi { font-size: 60rpx; font-weight: 700; line-height: 1.25; font-variant-numeric: tabular-nums; position: relative; z-index: 1; }
.stat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16rpx; margin-top: 24rpx; padding-top: 24rpx; border-top: 1rpx solid rgba(92,44,5,.22); position: relative; z-index: 1; }
.stat { text-align: center; }
.stat-b { display: block; font-size: 32rpx; font-weight: 700; margin-bottom: 6rpx; font-variant-numeric: tabular-nums; color: #5C2C05; }
.stat-s { font-size: 20rpx; color: rgba(92,44,5,.70); }
.card { background: #FFFFFF; border: 1rpx solid rgba(60,40,18,.05); border-radius: 32rpx; padding: 28rpx; box-shadow: 0 10rpx 30rpx rgba(60,40,18,.06); }
.card-title { font-size: 26rpx; font-weight: 600; }
.more { font-size: 20rpx; color: #9C8C79; }
.income-row { display: flex; margin-top: 20rpx; }
.ir-item { flex: 1; display: flex; flex-direction: column; gap: 8rpx; }
.ir-label { font-size: 20rpx; color: #9C8C79; }
.ir-amt { font-size: 30rpx; font-weight: 700; font-variant-numeric: tabular-nums; }
.ir-amt.income { color: #1E9D63; }
.ir-amt.minus { color: #D92D20; }
.income-tip { display: block; margin-top: 18rpx; font-size: 20rpx; color: #9C8C79; }
.bars { display: flex; align-items: flex-end; gap: 8rpx; }
.bar-col { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 8rpx; }
.bar-wrap { width: 100%; height: 200rpx; display: flex; align-items: flex-end; }
.bar { width: 100%; border-radius: 8rpx 8rpx 4rpx 4rpx; background: linear-gradient(180deg, #FFD86B, #E08A17); }
.bar.max { background: linear-gradient(180deg, #FFB037, #B85F05); }
.bar-label { font-size: 18rpx; color: #9C8C79; }
.cat-row { display: flex; align-items: center; gap: 18rpx; padding: 16rpx 0; }
.cat-ico { width: 60rpx; height: 60rpx; border-radius: 20rpx; background: #FFF6E4; display: flex; align-items: center; justify-content: center; font-size: 28rpx; flex: 0 0 60rpx; }
.cat-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10rpx; }
.cat-name { font-size: 24rpx; font-weight: 500; }
.cat-amt { font-size: 22rpx; color: #5C4B3A; font-variant-numeric: tabular-nums; }
.mini-bar { width: 100%; height: 12rpx; border-radius: 999rpx; background: #F4EADA; overflow: hidden; }
.mb-fill { height: 100%; border-radius: 999rpx; background: linear-gradient(90deg, #FFC93C, #D2760F); }
.empty { padding: 40rpx 0; text-align: center; font-size: 24rpx; color: #9C8C79; }
.hl-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16rpx; margin-top: 20rpx; }
.hl { background: #FFFBF1; border-radius: 24rpx; padding: 20rpx; }
.hl-v { display: block; font-size: 30rpx; font-weight: 700; font-variant-numeric: tabular-nums; color: #2A1D10; }
.hl-l { font-size: 20rpx; color: #9C8C79; margin-top: 6rpx; }
</style>
