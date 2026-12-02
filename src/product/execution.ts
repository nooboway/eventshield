// The transport must identify signed bytes before broadcasting so an ambiguous
// submission can always be looked up by its original signature.
export interface Context {owner:string;network:string;positionVersion:string;workflow:'existing'|'open'}
export interface Quote {owner:string;network:string;positionVersion:string;validUntil:number;eligible:boolean;funded:boolean;wire:string}
export interface Receipt {signature:string;order:string}
export interface FillState {status:'pending'|'partial'|'terminal';contracts:bigint;cost:bigint;fees:bigint}
export interface ExecutionPorts {
 context():Context
 quote(leg:'hedge'|'perp',fill?:FillState):Promise<Quote>
 authorize(q:Quote):Promise<{signed:Uint8Array;receipt:Receipt}>
 persist(leg:'hedge'|'perp',receipt:Receipt):void
 broadcast(signed:Uint8Array):Promise<void>
 confirmation(signature:string):Promise<'confirmed'|'unknown'|'failed'>
 fills(order:string):Promise<FillState>
 verifyPerp(receipt:Receipt):Promise<boolean>
}
export class ExecutionSession {
 state:'review'|'busy'|'unknown'|'pending fill'|'partial'|'hedge reconciled'|'standalone hedge'|'complete'|'failed'='review'
 private receipt?:Receipt
 private leg:'hedge'|'perp'='hedge'
 private fill?:FillState
 private readonly initial:Context
 constructor(private io:ExecutionPorts){this.initial={...io.context()}}
 private current(){const c=this.io.context();return c.owner===this.initial.owner&&c.network===this.initial.network&&c.positionVersion===this.initial.positionVersion}
 private usable(q:Quote){return this.current()&&q.eligible&&q.funded&&q.owner===this.initial.owner&&q.network===this.initial.network&&q.positionVersion===this.initial.positionVersion&&q.validUntil>Date.now()&&!!q.wire}
 async startLeg(){
  if(this.state!=='review'&&this.state!=='hedge reconciled')throw Error('Leg already started or requires reconciliation')
  this.leg=this.state==='review'?'hedge':'perp';this.receipt=undefined;this.state='busy'
  try{
   const q=await this.io.quote(this.leg,this.fill)
   if(!this.usable(q))throw Error('Quote, funds, eligibility or ownership changed')
   const {signed,receipt}=await this.io.authorize(q)
   if(!this.usable(q))throw Error('Context changed during authorization')
   this.io.persist(this.leg,receipt);this.receipt=receipt
   await this.io.broadcast(signed)
  }catch(e){this.state=this.receipt?'unknown':this.leg==='perp'?'standalone hedge':'failed';throw e}
  this.state='unknown';return this.reconcile()
 }
 async reconcile(){
  if(!this.receipt||!['unknown','pending fill','partial'].includes(this.state))throw Error('No outstanding receipt')
  const receipt=this.receipt;this.state='busy'
  try{
   const confirmed=await this.io.confirmation(receipt.signature)
   if(confirmed==='unknown'){this.state='unknown';return}
   if(confirmed==='failed'){this.state=this.leg==='perp'?'standalone hedge':'failed';return}
   if(this.leg==='perp'){this.state=await this.io.verifyPerp(receipt)?'complete':'unknown';return}
   const fill=await this.io.fills(receipt.order)
   if(fill.contracts<0n||fill.cost<0n||fill.fees<0n)throw Error('Invalid venue fill')
   this.fill=fill
   if(fill.status!=='terminal'){this.state=fill.status==='partial'?'partial':'pending fill';return}
   if(!fill.contracts){this.state='failed';return}
   this.state=!this.current()?'standalone hedge':this.initial.workflow==='existing'?'complete':'hedge reconciled'
  }catch(e){this.state='unknown';throw e}
 }
}
