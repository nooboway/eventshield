export interface PerpPosition {
  authority: string
  subaccount: number
  symbol: string
  signedBaseLots: bigint
  direction: 'long' | 'short' | 'flat'
  entryTicks: bigint
  entryUsd?: string
  slot: number
}
export interface EventMarket {
  eventId: string
  marketId: string
  provider: string
  title: string
  status: string
  rulesPrimary: string
  rulesSecondary?: string
  closeTime: string
  tradable?: boolean
  pricing?: Record<string, unknown>
}
export interface QuoteSnapshot {
  marketId: string
  observedAt: string
  outcome: 'yes' | 'no'
  priceMicroUsd: bigint
  availableMicroContracts: bigint | null
  expiresAt: string | null
}
export interface HedgePlan {
  position: PerpPosition
  quote: QuoteSnapshot
  maxDepositMicroUsd: bigint
}
export interface ScenarioResult {
  perpPnlMicroUsd: bigint
  settlementPayoutMicroUsd: bigint
  settlementTime: string | null
}
export type TransactionResult =
  | {stage:'constructed'; wireBase64:string}
  | {stage:'simulated'; slot:number}
  | {stage:'simulation-failed'; error:unknown}
  | {stage:'confirmed'; signature:string; slot:number}
export type ExecutionState = 'quoted' | 'hedge-authorized' | 'hedge-pending' | 'hedge-reconciled' | 'perp-authorized' | 'perp-pending' | 'reconciled' | 'recovery'


