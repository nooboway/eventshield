'use client'
import {useEffect,useRef,useState} from 'react'

export type ThemePreference='system'|'light'|'dark'
const STORAGE_KEY='eventshield:theme'

function resolveTheme(pref:ThemePreference):'light'|'dark'{
  if(pref==='light'||pref==='dark')return pref
  if(typeof window!=='undefined'&&window.matchMedia('(prefers-color-scheme: dark)').matches){
    return 'dark'
  }
  return 'light'
}

function applyTheme(pref:ThemePreference){
  if(typeof document==='undefined')return
  const resolved=resolveTheme(pref)
  document.documentElement.dataset.theme=resolved
  document.documentElement.dataset.themePref=pref
  document.documentElement.style.colorScheme=resolved
}

export function ThemeToggle(){
  const [pref,setPref]=useState<ThemePreference>('system')
  const [mounted,setMounted]=useState(false)
  const [open,setOpen]=useState(false)
  const wrapRef=useRef<HTMLDivElement>(null)

  useEffect(()=>{
    let initial:ThemePreference='system'
    try{
      const saved=localStorage.getItem(STORAGE_KEY)
      if(saved==='light'||saved==='dark'||saved==='system')initial=saved
    }catch{}
    setPref(initial)
    applyTheme(initial)
    setMounted(true)
  },[])

  useEffect(()=>{
    if(!mounted)return
    applyTheme(pref)
    if(pref!=='system')return
    const mq=window.matchMedia('(prefers-color-scheme: dark)')
    const onChange=()=>applyTheme('system')
    mq.addEventListener('change',onChange)
    return()=>mq.removeEventListener('change',onChange)
  },[pref,mounted])

  useEffect(()=>{
    if(!open)return
    const onPointer=(e:MouseEvent)=>{
      if(wrapRef.current&&!wrapRef.current.contains(e.target as Node))setOpen(false)
    }
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape')setOpen(false)
    }
    document.addEventListener('mousedown',onPointer)
    document.addEventListener('keydown',onKey)
    return()=>{
      document.removeEventListener('mousedown',onPointer)
      document.removeEventListener('keydown',onKey)
    }
  },[open])

  function choose(next:ThemePreference){
    setPref(next)
    applyTheme(next)
    try{localStorage.setItem(STORAGE_KEY,next)}catch{}
    setOpen(false)
  }

  const icon=!mounted?'◐':pref==='dark'?'☾':pref==='light'?'☀':'◐'
  const label=!mounted?'Theme':pref==='dark'?'Dark':pref==='light'?'Light':'System'

  return (
    <div className="theme-switcher" ref={wrapRef}>
      <button
        type="button"
        className="theme-trigger"
        aria-label={'Color theme: '+label}
        aria-haspopup="menu"
        aria-expanded={open}
        title={'Theme: '+label}
        onClick={()=>setOpen(v=>!v)}
      >
        <span className="theme-icon" aria-hidden="true">{icon}</span>
        <span className="theme-label">{label}</span>
      </button>
      {open&&(
        <div className="theme-menu" role="menu" aria-label="Color theme">
          {([
            ['system','◐','System'],
            ['light','☀','Light'],
            ['dark','☾','Dark'],
          ] as const).map(([value,sym,text])=>(
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={pref===value}
              className={pref===value?'theme-option active':'theme-option'}
              onClick={()=>choose(value)}
            >
              <span aria-hidden="true">{sym}</span>
              <span>{text}</span>
              {pref===value&&<span className="theme-check" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
