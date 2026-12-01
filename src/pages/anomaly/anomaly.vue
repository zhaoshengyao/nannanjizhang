<script setup lang="ts">
import { computed } from 'vue'
import { useAppStore } from '../../store/app'
import { money, dayLabel, timeLabel, srcName } from '../../utils/money'
import { detectAnomalies, type AnomalyType } from '../../utils/statsx'
import type { Record as Bill } from '../../utils/threshold'

const store = useAppStore()

/** 把体检结果里的 id 解析成账单，避免模板里做非空断言 */
const cards = computed(() =>
  detectAnomalies(store.s.records).map(it => ({
    type: it.type as AnomalyType,
    title: it.title,
    desc: it.desc,
    rows: it.ids
      .map(id => store.s.records.find(r => r.id === id))
      .filter((r): r is Bill => !!r)
  }))
)

const META: Record<AnomalyType, { icon: string; tone: string }> = {
  dup: { icon: '⧉', tone: 'amber' },
  big: { icon: '!', tone: 'red' },
  gap: { icon: '…', tone: 'gray' }
}

function openRecord(id: string) {
  uni.navigateTo({ url: '/pages/record/record?id=' + id })
}
</script>

<template>
  <view class="page">
    <view class="sb-space"></view>
    <view class="top-bar">
      <text class="top-nav" @tap="uni.navigateBack()">‹ 返回</text>
      <text class="top-title">账单体检</text>
      <text class="top-spacer"></text>
    </view>

    <view class="intro">
      <text class="intro-t">检查内容</text>
      <text class="intro-s">重复记账（同日同金额同备注）、异常大额（超当月平均单笔 3 倍且 ≥300 元）、长时间没有支出记录（7–60 天）。结果只在本机计算，不会上传。</text>
    </view>

    <view v-if="cards.length" class="list">
      <view class="card" v-for="(it, i) in cards" :key="i">
        <view class="head">
          <view class="ico" :class="META[it.type].tone">{{ META[it.type].icon }}</view>
          <view class="head-main">
            <text class="head-t">{{ it.title }}</text>
            <text class="head-s">{{ it.desc }}</text>
          </view>
        </view>
        <view v-if="it.rows.length" class="rel">
          <view
            class="rel-row"
            v-for="r in it.rows" :key="r.id"
            @tap="openRecord(r.id)"
          >
            <view class="tile" :class="r.source">{{ store.catOf(r.catId).icon }}</view>
            <view class="rel-main">
              <text class="rel-t">{{ r.note || store.catOf(r.catId).name }}</text>
              <text class="rel-s">{{ dayLabel(r.ts) }} {{ timeLabel(r.ts) }} · {{ srcName(r.source) }}</text>
            </view>
            <text class="rel-amt">{{ money(r.amount) }}</text>
          </view>
        </view>
        <text v-else class="tip">可在「明细」里核对这段时间是否有漏记。</text>
      </view>
    </view>

    <view v-else class="card empty-card">
      <text class="ok-ico">✓</text>
      <text class="ok-t">没有发现明显问题</text>
      <text class="ok-s">账单没有重复、异常大额或长时间空档</text>
    </view>

    <view class="fineprint">体检仅供参考，发现的问题不会被自动修改，请自行确认后再处理。</view>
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
.intro { background: #FFF2DC; border-radius: 24rpx; padding: 22rpx 24rpx; }
.intro-t { display: block; font-size: 24rpx; font-weight: 600; color: #8A4A05; }
.intro-s { display: block; margin-top: 8rpx; font-size: 20rpx; color: #8A6A45; line-height: 1.6; }
.list { display: flex; flex-direction: column; gap: 16rpx; }
.card { background: #FFFFFF; border: 1rpx solid rgba(60,40,18,.05); border-radius: 28rpx; padding: 24rpx 26rpx; box-shadow: 0 10rpx 30rpx rgba(60,40,18,.06); }
.head { display: flex; align-items: flex-start; gap: 16rpx; }
.ico { width: 56rpx; height: 56rpx; border-radius: 18rpx; display: flex; align-items: center; justify-content: center; font-size: 26rpx; font-weight: 700; flex: 0 0 56rpx; }
.ico.amber { background: #FFF2DC; color: #B8770E; }
.ico.red { background: rgba(217,45,32,.10); color: #D92D20; }
.ico.gray { background: #F4EADA; color: #7A6956; }
.head-main { flex: 1; min-width: 0; }
.head-t { display: block; font-size: 26rpx; font-weight: 600; }
.head-s { display: block; margin-top: 6rpx; font-size: 22rpx; color: #7A6956; line-height: 1.5; }
.rel { margin-top: 10rpx; border-top: 1rpx solid #F8F1E5; }
.rel-row { display: flex; align-items: center; gap: 16rpx; padding: 16rpx 0; border-bottom: 1rpx solid #F8F1E5; }
.rel-row:last-child { border-bottom: 0; }
.tile { width: 56rpx; height: 56rpx; border-radius: 18rpx; background: #F4EBDA; display: flex; align-items: center; justify-content: center; font-size: 22rpx; font-weight: 600; color: #5C4B3A; flex: 0 0 56rpx; }
.tile.wx { background: rgba(7,193,96,.12); color: #07934C; }
.tile.ali { background: rgba(22,119,255,.12); color: #1463D6; }
.rel-main { flex: 1; min-width: 0; }
.rel-t { display: block; font-size: 24rpx; }
.rel-s { font-size: 20rpx; color: #9C8C79; margin-top: 4rpx; }
.rel-amt { font-size: 24rpx; font-weight: 600; font-variant-numeric: tabular-nums; }
.tip { display: block; margin-top: 12rpx; font-size: 20rpx; color: #9C8C79; }
.empty-card { display: flex; flex-direction: column; align-items: center; gap: 10rpx; padding: 64rpx 24rpx; }
.ok-ico { width: 72rpx; height: 72rpx; border-radius: 50%; background: rgba(30,157,99,.12); color: #1E9D63; display: flex; align-items: center; justify-content: center; font-size: 36rpx; }
.ok-t { font-size: 28rpx; font-weight: 600; }
.ok-s { font-size: 22rpx; color: #9C8C79; }
.fineprint { font-size: 20rpx; color: #9C8C79; text-align: center; padding: 8rpx 0; }
</style>
