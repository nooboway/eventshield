import {Geist,Geist_Mono} from 'next/font/google'
import './theme.css'
import {EventShieldWalletProvider} from './wallet-provider'

const geistSans=Geist({subsets:['latin'],variable:'--font-sans',display:'swap'})
const geistMono=Geist_Mono({subsets:['latin'],variable:'--font-mono',display:'swap'})

export const viewport={width:'device-width',initialScale:1,viewportFit:'cover'}
export const metadata={title:'EventShield | Risk workspace',icons:{icon:'/wallet-icon.svg'}}

const THEME_INIT_SCRIPT=`(function(){try{var p=localStorage.getItem('eventshield:theme');if(p!=='light'&&p!=='dark'&&p!=='system')p='system';var d=p==='dark'||(p==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var t=d?'dark':'light';document.documentElement.dataset.theme=t;document.documentElement.dataset.themePref=p;document.documentElement.style.colorScheme=t;}catch(e){}})();`

export default function Layout({children}:{children:React.ReactNode}){
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{__html:THEME_INIT_SCRIPT}}/>
      </head>
      <body>
        <EventShieldWalletProvider>{children}</EventShieldWalletProvider>
      </body>
    </html>
  )
}
