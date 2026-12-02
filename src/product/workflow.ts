export type Stage='review'|'prepared'|'authorized'|'submitted'|'unknown'|'confirmed'|'partial'|'hedge reconciled'|'perp prepared'|'perp authorized'|'perp submitted'|'complete'|'standalone hedge'|'failed'
type Event='prepare'|'authorize'|'submit'|'timeout'|'confirm'|'partial fill'|'terminal fill'|'prepare resized perp'|'authorize perp'|'submit perp'|'reconcile perp'|'decline'
export function advance(stage:Stage,event:Event,workflow:'existing'|'open'):Stage{
 const transitions:Partial<Record<Stage,Partial<Record<Event,Stage>>>>={
 review:{prepare:'prepared'},prepared:{authorize:'authorized',decline:'failed'},authorized:{submit:'submitted'},
 submitted:{timeout:'unknown',confirm:'confirmed'},unknown:{confirm:'confirmed'},
 confirmed:{'partial fill':'partial','terminal fill':workflow==='open'?'hedge reconciled':'complete'},
 partial:{'terminal fill':workflow==='open'?'hedge reconciled':'complete'},
 'hedge reconciled':{'prepare resized perp':'perp prepared',decline:'standalone hedge'},
 'perp prepared':{'authorize perp':'perp authorized',decline:'standalone hedge'},
 'perp authorized':{'submit perp':'perp submitted'},'perp submitted':{'reconcile perp':'complete'}
 }
 const next=transitions[stage]?.[event];if(!next)throw Error('Transition requires new venue evidence or authorization');return next
}
