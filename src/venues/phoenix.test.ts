import {it,expect} from 'vitest'
import {direction} from './phoenix'
it('preserves the direction of signed native lots including flat positions',()=>{
  expect([-(2n**60n),0n,1n].map(direction)).toEqual(['short','flat','long'])
})

