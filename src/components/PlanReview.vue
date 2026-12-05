<script setup lang="ts">
import { computed } from 'vue'
import { comparePlans, pointById, schedulePlans, seam, slots } from '../domain/schedule'

const props = defineProps<{ eligible: string[] }>()

const comparison = computed(() => comparePlans(props.eligible))
const pointName = (id: string) => pointById(id)?.name ?? id
</script>

<template>
  <section class="panel schedule-panel">
    <div class="actions">
      <h2>云台排法对比 · 领队确认用</h2>
      <StatusPill tone="neutral">两档 · 一台云台</StatusPill>
    </div>
    <p class="muted">只排已签单上的缺口。{{ seam.label }}要连着两档才拼得上；南门仅头一档开放，今天保南门与保接缝只能二选一。</p>

    <div v-if="!eligible.length" class="empty">已签单上暂无可排缺口：请先在上方选择一份带缺口的演算并签发，再回到这里排班。</div>

    <template v-else>
      <p class="schedule-headline">{{ comparison.headline }}</p>
      <div class="plan-grid">
        <article v-for="(review, index) in [comparison.gate, comparison.seam]" :key="review.planId" class="plan-card" :class="{ chosen: index === 0 }">
          <header>
            <h3>{{ schedulePlans[index].name }}</h3>
            <StatusPill :tone="review.seamHeld ? 'good' : 'warn'">{{ review.seamHeld ? '接缝可拼' : '接缝断裂' }}</StatusPill>
          </header>
          <p class="muted">{{ schedulePlans[index].summary }}</p>

          <table class="plan-table">
            <thead><tr><th>时段</th><th>排给缺口</th><th>状态</th></tr></thead>
            <tbody>
              <tr v-for="row in review.rows" :key="row.slotId">
                <td>{{ row.slotLabel }}</td>
                <td>{{ row.pointName }}</td>
                <td><StatusPill :tone="row.available && row.allowed ? 'good' : 'warn'">{{ row.available && row.allowed ? '可补' : '未签单' }}</StatusPill></td>
              </tr>
            </tbody>
          </table>

          <div class="plan-foot">
            <p><strong>能补：</strong>{{ review.covered.length ? review.covered.map(pointName).join('、') : '无' }}</p>
            <p><strong>错过：</strong>
              <span :class="{ 'miss-text': review.missed.length }">{{ review.missed.length ? review.missed.map(item => item.name).join('、') : '无' }}</span>
            </p>
            <p class="decision">{{ review.decision }}</p>
          </div>
        </article>
      </div>

      <table class="plan-table slot-rule-table">
        <caption>两档约束（{{ schedulePlans.length }} 种排法都受同一时段规则限制）</caption>
        <thead><tr><th>时段</th><th>可补缺口</th><th>说明</th></tr></thead>
        <tbody>
          <tr v-for="slot in slots" :key="slot.id">
            <td>{{ slot.label }}<br /><small>{{ slot.timeLabel }}</small></td>
            <td>{{ slot.allowedPoints.map(pointName).join('、') }}</td>
            <td class="muted">{{ slot.note }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>
