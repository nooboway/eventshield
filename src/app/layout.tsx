import './theme.css'
import {EventShieldWalletProvider} from './wallet-provider'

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
