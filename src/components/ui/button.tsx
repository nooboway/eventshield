import {cva} from 'class-variance-authority'
import type {ButtonHTMLAttributes} from 'react'
const style=cva('action',{variants:{variant:{default:'primary',outline:'secondary'}},defaultVariants:{variant:'default'}})
export function Button({variant='default',...props}:ButtonHTMLAttributes<HTMLButtonElement>&{variant?:'default'|'outline'}){return <button {...props} className={style({variant})+' '+(props.className??'')}/>}
