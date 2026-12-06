import './theme.css'
import {EventShieldWalletProvider} from './wallet-provider'

export const viewport={width:'device-width',initialScale:1,viewportFit:'cover'}
export const metadata={title:'EventShield | Risk workspace'}

export default function Layout({children}:{children:React.ReactNode}){
  return (
    <html lang="en">
      <body>
        <EventShieldWalletProvider>{children}</EventShieldWalletProvider>
      </body>
    </html>
  )
}
