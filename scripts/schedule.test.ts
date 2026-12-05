import assert from 'node:assert/strict'
import { claimSlots, comparePlans, eligiblePointIds, findClaim, reviewPlan, schedulePlans, slotOccupancy } from '../src/domain/schedule.ts'
import type { ScheduleClaim, ScheduleRequest } from '../src/core/types.ts'

// --- 1. 只排已签单缺口：3 个缺口时三个点位全开；2 个时北窗不上 ---
assert.deepEqual(eligiblePointIds(3), ['point-gate', 'point-trellis', 'point-window'])
assert.deepEqual(eligiblePointIds(2), ['point-gate', 'point-trellis'])
assert.deepEqual(eligiblePointIds(0), [])

// --- 2. 两种排法各能补哪处、错过哪处 ---
const eligible = eligiblePointIds(3)
const cmp = comparePlans(eligible)
assert.ok(cmp.headline.includes('排法甲'))
const gate = reviewPlan(schedulePlans[0], eligible) // 保南门
assert.deepEqual(gate.covered, ['point-gate', 'point-window'])
assert.deepEqual(gate.missed.map(m => m.id), ['point-trellis'])
assert.equal(gate.seamHeld, false, '花架被跳过，接缝断裂')
assert.equal(gate.gateMissed, false)

const seam = reviewPlan(schedulePlans[1], eligible) // 保接缝
assert.deepEqual(seam.covered, ['point-trellis', 'point-window'])
assert.deepEqual(seam.missed.map(m => m.id), ['point-gate'])
assert.equal(seam.seamHeld, true, '花架北窗连两档，接缝可拼')
assert.equal(seam.gateMissed, true, '错过南门')

// 只签了 2 个缺口（无北窗）时，排法乙接缝不成立
const seamShort = reviewPlan(schedulePlans[1], eligiblePointIds(2))
assert.equal(seamShort.seamHeld, false)
assert.deepEqual(seamShort.covered, ['point-trellis'])

// --- 3. 两组同时提交，撞档组整单退回，不占没人争的后一档 ---
const reqA: ScheduleRequest = { requestId: 'REQ-A1', teamId: 'team-a', slotIds: ['slot-1', 'slot-2'] }
const reqB: ScheduleRequest = { requestId: 'REQ-B1', teamId: 'team-b', slotIds: ['slot-1'] }
let ledger: ScheduleClaim[] = claimSlots([reqB, reqA], []) // 故意乱序提交，仍按组别裁决
assert.equal(ledger.length, 2)
const a = findClaim('REQ-A1', ledger)!
const b = findClaim('REQ-B1', ledger)!
assert.equal(a.status, 'accepted', '甲组按组序先占两档')
assert.deepEqual(a.slotIds, ['slot-1', 'slot-2'])
assert.equal(b.status, 'rejected', '乙组撞头档，整单退回')
assert.match(b.reason, /头一档/)

// 乙组若只争没人要的后一档……此处两档都被甲占；换场景：甲占头档，乙争后档应成功
ledger = []
ledger = claimSlots([
  { requestId: 'REQ-A2', teamId: 'team-a', slotIds: ['slot-1'] },
  { requestId: 'REQ-B2', teamId: 'team-b', slotIds: ['slot-2'] },
], [])
assert.equal(findClaim('REQ-A2', ledger)!.status, 'accepted')
assert.equal(findClaim('REQ-B2', ledger)!.status, 'accepted', '不撞档，后一档可正常领用')
assert.equal(slotOccupancy(ledger).filter(row => row.holder).length, 2)

// 撞档但后一档空闲：乙争 [头档, 后档]，头档被占 → 整单退回，后一档仍空闲
ledger = claimSlots([
  { requestId: 'REQ-A3', teamId: 'team-a', slotIds: ['slot-1'] },
  { requestId: 'REQ-B3', teamId: 'team-b', slotIds: ['slot-1', 'slot-2'] },
], [])
const b3 = findClaim('REQ-B3', ledger)!
assert.equal(b3.status, 'rejected')
const occ = slotOccupancy(ledger)
assert.ok(occ.find(row => row.slot.id === 'slot-1')!.holder, '头档被甲占')
assert.equal(occ.find(row => row.slot.id === 'slot-2')!.holder, undefined, '后一档保持空闲，未被退回单占住')

// --- 4. 中断重试不重复占档：同单号回放首次结果 ---
const before = JSON.stringify(ledger)
const retry = claimSlots([{ requestId: 'REQ-B3', teamId: 'team-b', slotIds: ['slot-1', 'slot-2'] }], ledger)
assert.equal(retry.length, ledger.length, '重试不新增台账条目')
assert.equal(findClaim('REQ-B3', retry)!.status, 'rejected', '维持原退回结论')
assert.equal(JSON.stringify(retry), before, '占用状态完全不变')

// 成功单重试同样幂等
const retryOk = claimSlots([{ requestId: 'REQ-A3', teamId: 'team-a', slotIds: ['slot-1'] }], ledger)
assert.equal(retryOk.length, ledger.length)
assert.equal(findClaim('REQ-A3', retryOk)!.status, 'accepted')

// --- 5. 重开原单可查哪组领走哪段 ---
const holder1 = slotOccupancy(retryOk).find(row => row.slot.id === 'slot-1')!.holder!
assert.equal(holder1.teamId, 'team-a')
assert.equal(holder1.requestId, 'REQ-A3')
assert.equal(findClaim('REQ-NOPE', retryOk), undefined)

// --- 6. 空申领/重复时段被整单退回 ---
const emptyLedger = claimSlots([{ requestId: 'REQ-E', teamId: 'team-a', slotIds: [] }], [])
assert.equal(emptyLedger[0].status, 'rejected')
const dupLedger = claimSlots([{ requestId: 'REQ-D', teamId: 'team-a', slotIds: ['slot-1', 'slot-1'] }], [])
assert.equal(dupLedger[0].status, 'rejected')

console.log('全部调度领域测试通过 ✔')
