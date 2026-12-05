import type { PlanReview, ReshootPoint, ScheduleClaim, SchedulePlan, ScheduleRequest, SlotCard } from '../core/types'

// 闭园前剩余的两档用机时段：南门只在头一档开放。
export const slots: SlotCard[] = [
  {
    id: 'slot-1',
    label: '头一档',
    timeLabel: '闭园前 · 第一档',
    note: '南门唯一开放的时段，花架与北窗亦可在此档开拍。',
    allowedPoints: ['point-gate', 'point-trellis', 'point-window'],
  },
  {
    id: 'slot-2',
    label: '后一档',
    timeLabel: '闭园前 · 第二档',
    note: '南门已闭，仅承接花架或北窗，用于延续接缝。',
    allowedPoints: ['point-trellis', 'point-window'],
  },
]

// 只排已签单上的缺口：点位与已签发演算的缺口按序号对应。
export const reshootPoints: ReshootPoint[] = [
  { id: 'point-gate', index: 0, name: '南门', gapTitle: '缺口 1', note: '闭园前仅头一档可补，错过即今日无法补拍。' },
  { id: 'point-trellis', index: 1, name: '花架', gapTitle: '缺口 2', note: '需与北窗连着拍，才能接上接缝。' },
  { id: 'point-window', index: 2, name: '北窗', gapTitle: '缺口 3', note: '与花架同档相邻或顺延一档，保持接缝连续。' },
]

// 花架 → 北窗 的接缝，必须落在连续两档上。
export const seam = { from: 'point-trellis', to: 'point-window', label: '花架 → 北窗 接缝' }

// 同一台云台的两种排法，供领队在确认前比较。
export const schedulePlans: SchedulePlan[] = [
  {
    id: 'plan-gate',
    name: '排法甲 · 保南门',
    summary: '头一档先补南门，后一档留给北窗；花架让位。',
    allocation: [
      { slotId: 'slot-1', pointId: 'point-gate' },
      { slotId: 'slot-2', pointId: 'point-window' },
    ],
  },
  {
    id: 'plan-seam',
    name: '排法乙 · 保接缝',
    summary: '花架、北窗连着占满两档，保住这条接缝；放弃南门。',
    allocation: [
      { slotId: 'slot-1', pointId: 'point-trellis' },
      { slotId: 'slot-2', pointId: 'point-window' },
    ],
  },
]

export const teams = [
  { id: 'team-a', name: '甲组' },
  { id: 'team-b', name: '乙组' },
] as const

export function slotById(id: string) {
  return slots.find(slot => slot.id === id)
}

export function pointById(id: string) {
  return reshootPoints.find(point => point.id === id)
}

export function teamById(id: string) {
  return teams.find(team => team.id === id)
}

// 已签发演算中的缺口，按方位顺序映射为今日可排的补拍点位。
export function eligiblePointIds(gapCount: number): string[] {
  return reshootPoints.filter(point => point.index < gapCount).map(point => point.id)
}

function pointAllowedInSlot(slotId: string, pointId: string) {
  return slotById(slotId)?.allowedPoints.includes(pointId) ?? false
}

// 评估一种排法在当前可补点位下：能补哪处、错过哪处、接缝是否保得住。
export function reviewPlan(plan: SchedulePlan, eligible: string[]): PlanReview {
  const eligibleSet = new Set(eligible)
  const rows = plan.allocation
    .map(row => {
      const point = pointById(row.pointId)
      const slot = slotById(row.slotId)
      if (!point || !slot) return undefined
      const available = eligibleSet.has(point.id)
      return {
        slotId: slot.id,
        slotLabel: slot.label,
        pointId: point.id,
        pointName: point.name,
        available,
        allowed: pointAllowedInSlot(slot.id, point.id),
      }
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row))

  const covered = rows.filter(row => row.available && row.allowed).map(row => row.pointId)
  const coveredSet = new Set(covered)
  const missed = reshootPoints
    .filter(point => eligibleSet.has(point.id) && !coveredSet.has(point.id))
    .map(point => ({ id: point.id, name: point.name, reason: eligibleSet.has(point.id) ? '本排法未给该缺口排档。' : '该缺口尚未签单。' }))

  const seamHeld = coveredSet.has(seam.from) && coveredSet.has(seam.to)
    && plan.allocation.some(row => row.pointId === seam.from && row.slotId === 'slot-1')
    && plan.allocation.some(row => row.pointId === seam.to && row.slotId === 'slot-2')

  const gateMissed = !coveredSet.has('point-gate')
  const decision = seamHeld
    ? `保下${seam.label}，花架与北窗连着拍可拼缝；代价是今日错过南门（南门仅头一档开放）。`
    : `能补南门（若已签单），但花架与北窗被拆开，${seam.label}拼不上；未排档的缺口今日错过。`

  return {
    planId: plan.id,
    rows,
    covered,
    missed,
    seamHeld,
    gateMissed,
    decision,
  }
}

export function comparePlans(eligible: string[]) {
  const gate = reviewPlan(schedulePlans[0], eligible)
  const seamPlan = reviewPlan(schedulePlans[1], eligible)
  return {
    gate,
    seam: seamPlan,
    headline: eligible.length
      ? `排法甲补 ${gate.covered.length} 处、错过 ${gate.missed.length} 处；排法乙补 ${seamPlan.covered.length} 处、错过 ${seamPlan.missed.length} 处。今日只能二选一：保南门，还是保${seam.label}。`
      : '还没有已签单上的缺口可排，请先在上方签发一份带缺口的演算。',
  }
}

function reject(request: ScheduleRequest, reason: string, at: string): ScheduleClaim {
  return {
    requestId: request.requestId,
    teamId: request.teamId,
    slotIds: [...request.slotIds],
    status: 'rejected',
    reason,
    at,
  }
}

// 单组申领：整单要么全部占档成功，要么整单退回，不做部分占用。
// 同一申请单号重试直接回放首次结果，不重复占档。
function claimOnce(request: ScheduleRequest, claims: ScheduleClaim[], at: string): ScheduleClaim {
  const prior = claims.find(claim => claim.requestId === request.requestId)
  if (prior) return { ...prior }

  if (!teamById(request.teamId)) return reject(request, '申领组别无效。', at)
  if (!request.slotIds.length) return reject(request, '未选择任何用机时段，整单退回。', at)
  const unknown = request.slotIds.some(id => !slotById(id))
  if (unknown) return reject(request, '存在不存在的时段，整单退回。', at)
  if (new Set(request.slotIds).size !== request.slotIds.length) return reject(request, '同一时段重复提交，整单退回。', at)

  // 只看已成功的占用；撞档组整单退回，后一档若没人争则保持空闲。
  const occupied = claims.filter(claim => claim.status === 'accepted')
  for (const slotId of request.slotIds) {
    const holder = occupied.find(claim => claim.slotIds.includes(slotId))
    if (holder) {
      const holderName = teamById(holder.teamId)?.name ?? holder.teamId
      const slotLabel = slotById(slotId)?.label ?? slotId
      return reject(request, `${slotLabel}已被${holderName}占用，撞档整单退回；未占用任何时段。`, at)
    }
  }

  return {
    requestId: request.requestId,
    teamId: request.teamId,
    slotIds: [...request.slotIds],
    status: 'accepted',
    reason: '',
    at,
  }
}

// 两组同时提交：按既定组别顺序原子裁决，先到者占档，撞档组整单退回。
export function claimSlots(requests: ScheduleRequest[], existing: ScheduleClaim[]): ScheduleClaim[] {
  const order: string[] = teams.map(team => team.id)
  const queued = [...requests].sort((a, b) => order.indexOf(a.teamId) - order.indexOf(b.teamId))
  const claims = [...existing]
  for (const request of queued) {
    const at = new Date().toISOString()
    const result = claimOnce(request, claims, at)
    // 幂等回放的旧单不重复写入；新申领才落账。
    if (!claims.some(claim => claim.requestId === result.requestId)) claims.push(result)
  }
  return claims
}

export function findClaim(requestId: string, claims: ScheduleClaim[]) {
  const id = requestId.trim()
  if (!id) return undefined
  return claims.find(claim => claim.requestId === id)
}

// 重开原单时，按当前已成功的占用汇总每一档被哪组领走。
export function slotOccupancy(claims: ScheduleClaim[]) {
  const accepted = claims.filter(claim => claim.status === 'accepted')
  return slots.map(slot => {
    const holder = accepted.find(claim => claim.slotIds.includes(slot.id))
    return { slot, holder }
  })
}
