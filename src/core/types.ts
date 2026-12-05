export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

export type ReshootPoint = { id: string; index: number; name: string; gapTitle: string; note: string }
export type SlotCard = { id: string; label: string; timeLabel: string; note: string; allowedPoints: string[] }
export type SchedulePlan = { id: string; name: string; summary: string; allocation: { slotId: string; pointId: string }[] }
export type PlanRow = { slotId: string; slotLabel: string; pointId: string; pointName: string; available: boolean; allowed: boolean }
export type PlanReview = {
  planId: string
  rows: PlanRow[]
  covered: string[]
  missed: { id: string; name: string; reason: string }[]
  seamHeld: boolean
  gateMissed: boolean
  decision: string
}
export type ScheduleRequest = { requestId: string; teamId: string; slotIds: string[] }
export type ScheduleClaim = {
  requestId: string
  teamId: string
  slotIds: string[]
  status: 'accepted' | 'rejected'
  reason: string
  at: string
}
export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; claims: ScheduleClaim[]; role: Role }
