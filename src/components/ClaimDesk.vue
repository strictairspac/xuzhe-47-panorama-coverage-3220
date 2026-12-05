<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import type { ScheduleRequest } from '../core/types'
import { findClaim, pointById, reshootPoints, schedulePlans, slotById, slotOccupancy, slots, teamById, teams } from '../domain/schedule'

const props = defineProps<{ eligible: string[] }>()
const app = useWorkspace()
const error = ref('')
const feedback = ref('')
const lookupId = ref('')
const lookupResult = ref<{ kind: 'found' | 'missing'; text: string } | undefined>()

type Draft = { teamId: string; requestId: string; slotIds: string[]; interrupted: boolean }
function freshId() {
  return 'REQ-' + crypto.randomUUID().slice(0, 8).toUpperCase()
}
const drafts = reactive<Draft[]>(teams.map(team => ({ teamId: team.id, requestId: freshId(), slotIds: [], interrupted: false })))
function draftOf(teamId: string) {
  return drafts.find(draft => draft.teamId === teamId)!
}
function toggleSlot(teamId: string, slotId: string) {
  const draft = draftOf(teamId)
  draft.slotIds = draft.slotIds.includes(slotId) ? draft.slotIds.filter(id => id !== slotId) : [...draft.slotIds, slotId]
  error.value = ''
  feedback.value = ''
}

const occupancy = computed(() => slotOccupancy(app.state.claims))
const acceptedClaims = computed(() => app.state.claims.filter(claim => claim.status === 'accepted'))

function slotPointName(slotId: string) {
  // 默认按“保接缝”排法标注每档对应的缺口，便于看出哪段被哪组领走。
  const plan = schedulePlans[1]
  const pointId = plan.allocation.find(row => row.slotId === slotId)?.pointId
  return pointId ? pointById(pointId)?.name ?? '' : ''
}

function buildRequests(teamIds?: string[]): ScheduleRequest[] {
  return drafts
    .filter(draft => (teamIds ? teamIds.includes(draft.teamId) : true))
    .filter(draft => draft.slotIds.length > 0)
    .map(draft => ({ requestId: draft.requestId, teamId: draft.teamId, slotIds: [...draft.slotIds] }))
}

// 两组同时提交：一次性原子裁决。撞档的一组整单退回，不占没人争的后一档。
function submitAll() {
  lookupResult.value = undefined
  const requests = buildRequests()
  if (!requests.length) {
    error.value = '两组都还没选用机时段，先勾选要申领的档位。'
    return
  }
  const before = acceptedClaims.value.length
  const message = workspace.submitClaims(requests)
  if (message) {
    error.value = message
    return
  }
  error.value = ''
  const rejected = requests.filter(request => app.state.claims.some(claim => claim.requestId === request.requestId && claim.status === 'rejected'))
  feedback.value = rejected.length
    ? `已同时裁决：${rejected.map(request => teamById(request.teamId)?.name).join('、')}撞档，整单退回，未占用任何时段；其余申领成功。`
    : `已同时提交 ${requests.length} 组，全部占档成功（成功占用累计 ${acceptedClaims.value.length} 档，提交前为 ${before} 档）。`
}

// 领用中断：保留申请单号与已选档位，模拟流程在落账前被打断。
function interrupt(teamId: string) {
  const draft = draftOf(teamId)
  if (!draft.slotIds.length) {
    error.value = '该组还没选档位，无法模拟领用中断。'
    return
  }
  draft.interrupted = true
  feedback.value = `${teamById(teamId)?.name}领用中断，申请单号 ${draft.requestId} 与所选档位已保留，可直接重试。`
  error.value = ''
}

// 中断重试：沿用原申请单号，领域层识别为同一单，回放首次结果、不重复占档。
function retryTeam(teamId: string) {
  const draft = draftOf(teamId)
  if (!draft.interrupted) {
    error.value = '该组没有待重试的中断单。'
    return
  }
  const message = workspace.submitClaims(buildRequests([teamId]))
  if (message) {
    error.value = message
    return
  }
  draft.interrupted = false
  const claim = findClaim(draft.requestId, app.state.claims)
  feedback.value = claim?.status === 'accepted'
    ? `重试命中原单 ${draft.requestId}，未重复占档：${claim.slotIds.map(id => slotById(id)?.label).join('、')} 申领成功。`
    : `重试命中原单 ${draft.requestId}，维持整单退回，未占用任何时段。`
  error.value = ''
}

function lookup() {
  const claim = findClaim(lookupId.value, app.state.claims)
  if (!claim) {
    lookupResult.value = { kind: 'missing', text: `查无申请单号 ${lookupId.value || '（空）'} 的领用记录。` }
    return
  }
  const team = teamById(claim.teamId)?.name ?? claim.teamId
  const slotText = claim.slotIds.map(id => `${slotById(id)?.label ?? id}（${slotPointName(id)}）`).join('、')
  lookupResult.value = claim.status === 'accepted'
    ? { kind: 'found', text: `${team} · 单号 ${claim.requestId}：领走 ${slotText}，${rowTime(claim.at)} 落账。` }
    : { kind: 'found', text: `${team} · 单号 ${claim.requestId}：整单退回（${claim.reason}），未占用任何时段。` }
}

function resetDrafts() {
  for (const draft of drafts) {
    draft.requestId = freshId()
    draft.slotIds = []
    draft.interrupted = false
  }
  feedback.value = '已为两组换新申请单号并清空档位选择。'
  error.value = ''
}

function clearLedger() {
  error.value = workspace.clearClaims()
  if (!error.value) feedback.value = '云台领用台账已清空，两档恢复空闲。'
}

const readonly = computed(() => app.state.role === 'reader')
const eligibleSet = computed(() => new Set(props.eligible))
</script>

<template>
  <section class="panel schedule-panel">
    <div class="actions">
      <h2>云台领用 · 两组同时段</h2>
      <StatusPill :tone="acceptedClaims.length ? 'good' : 'neutral'">已占 {{ acceptedClaims.length }} / {{ slots.length }} 档</StatusPill>
    </div>
    <p class="muted">两组在同一页面勾选时段后一次提交。撞档的一组<strong>整单退回</strong>，不会占住没人争的后一档；中断后用原申请单号重试，不重复占档。</p>

    <div v-if="readonly" class="empty">访客身份仅可查看下方台账，切换到录入员或复核员后可提交申领。</div>

    <div v-else class="claim-grid">
      <article v-for="team in teams" :key="team.id" class="claim-card">
        <header><h3>{{ team.name }}申领单</h3><StatusPill :tone="draftOf(team.id).interrupted ? 'warn' : 'neutral'">{{ draftOf(team.id).interrupted ? '中断待重试' : '待提交' }}</StatusPill></header>
        <p class="request-id">申请单号 <code>{{ draftOf(team.id).requestId }}</code></p>
        <fieldset class="slot-picker">
          <legend>用机时段（可多选，撞档整单退回）</legend>
          <label v-for="slot in slots" :key="slot.id">
            <input type="checkbox" :checked="draftOf(team.id).slotIds.includes(slot.id)" @change="toggleSlot(team.id, slot.id)" />
            <span>{{ slot.label }} · {{ slotPointName(slot.id) }}</span>
            <small>{{ slot.timeLabel }}</small>
          </label>
        </fieldset>
        <div class="actions">
          <AppButton :disabled="!draftOf(team.id).interrupted" @click="retryTeam(team.id)">按原单重试</AppButton>
          <AppButton :disabled="!draftOf(team.id).slotIds.length" @click="interrupt(team.id)">模拟领用中断</AppButton>
        </div>
      </article>
    </div>

    <div v-if="!readonly" class="actions action-row">
      <AppButton primary @click="submitAll">两组同时提交用机时段</AppButton>
      <AppButton @click="resetDrafts">换新申请单号</AppButton>
      <AppButton @click="clearLedger">清空领用台账</AppButton>
    </div>
    <p v-if="feedback" class="feedback good-text" role="status">{{ feedback }}</p>
    <p v-if="error" class="feedback" role="alert">{{ error }}</p>

    <div class="occupancy">
      <h3>两档占用（重开原单可查哪组领走哪段）</h3>
      <div class="occupancy-grid">
        <div v-for="row in occupancy" :key="row.slot.id" class="occupancy-cell" :class="{ taken: row.holder }">
          <div class="actions"><strong>{{ row.slot.label }}</strong>
            <StatusPill :tone="row.holder ? 'good' : 'neutral'">{{ row.holder ? '已领用' : '空闲' }}</StatusPill>
          </div>
          <p class="muted">{{ slotPointName(row.slot.id) }} · {{ row.slot.timeLabel }}</p>
          <p v-if="row.holder">{{ teamById(row.holder.teamId)?.name }} · <code>{{ row.holder.requestId }}</code></p>
          <p v-else class="muted">暂无组别占用</p>
        </div>
      </div>
      <p v-if="!eligible.length" class="muted">提示：当前没有已签单缺口，领用流程仍可用于演示撞档与重试。</p>
    </div>

    <div class="lookup">
      <h3>按申请单号查原单</h3>
      <div class="lookup-row">
        <input v-model="lookupId" placeholder="输入 REQ- 开头的申请单号" @keyup.enter="lookup" />
        <AppButton primary @click="lookup">查询</AppButton>
      </div>
      <p v-if="lookupResult" class="feedback" :class="lookupResult.kind === 'missing' ? '' : 'good-text'">{{ lookupResult.text }}</p>
    </div>

    <div class="ledger">
      <h3>领用台账（{{ app.state.claims.length }} 条，持久保存在浏览器）</h3>
      <div class="table-scroll">
        <table>
          <thead><tr><th>申请单号</th><th>组别</th><th>申领时段</th><th>结果</th><th>说明</th><th>时间</th></tr></thead>
          <tbody>
            <tr v-for="claim in [...app.state.claims].reverse()" :key="claim.requestId">
              <td><code>{{ claim.requestId }}</code></td>
              <td>{{ teamById(claim.teamId)?.name ?? claim.teamId }}</td>
              <td>{{ claim.slotIds.map(id => slotById(id)?.label ?? id).join('、') || '—' }}</td>
              <td><StatusPill :tone="claim.status === 'accepted' ? 'good' : 'warn'">{{ claim.status === 'accepted' ? '成功占档' : '整单退回' }}</StatusPill></td>
              <td class="reason-cell">{{ claim.reason || '占档成功' }}</td>
              <td>{{ rowTime(claim.at) }}</td>
            </tr>
            <tr v-if="!app.state.claims.length"><td colspan="6" class="muted">暂无领用记录。</td></tr>
          </tbody>
        </table>
      </div>
      <p class="muted small-note">可补缺口：{{ reshootPoints.filter(point => eligibleSet.has(point.id)).map(point => point.name).join('、') || '暂无已签单缺口' }}。台账随交接凭证一并导出。</p>
    </div>
  </section>
</template>
