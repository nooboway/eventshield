## Commands and reproducibility

The principal repository and verification commands executed on Windows were:

```powershell
git init -b feat/day1-integration outputs/EventShield
# From outputs/EventShield
npm.cmd install --save-exact next react react-dom @ellipsis-labs/rise @wallet-standard/app @solana/web3.js lossless-json
npm.cmd install --save-dev --save-exact typescript @types/node @types/react vitest tsx
npm.cmd install --save-exact @solana/web3.js@1.98.4
npm.cmd install --package-lock-only --offline
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
node --import tsx scripts/day1-probe.ts > ../../work/probe.ndjson
$env:SPONSORED_RPC_URL='https://api.mainnet-beta.solana.com'
node --import tsx scripts/day1-probe.ts > ../../work/public-rpc.ndjson
```

The initial sandbox registry lookup returned `getaddrinfo ENOTFOUND registry.npmjs.org`; approved registry access succeeded. An exploratory `GET /v1/exchange` returned HTTP 404; the installed SDK identified the working snapshot path. An initial build hit Windows `EPERM: operation not permitted, mkdir` during prerendering; the approved build passed. None of these failures establishes a venue outage.

From WSL, use Node 24 and a Linux checkout so npm installs Linux binaries. Run only from an eligible location. Use a new destination for the initial clone:

```bash
git clone --branch feat/day1-integration /mnt/c/Users/dev/Documents/Codex/2026-12-02/files-pasted-by-the-user-eventshield/outputs/EventShield ~/eventshield-day1
cd ~/eventshield-day1
npm ci
cp -n .env.example .env.local
chmod 600 .env.local
nano .env.local
npm run typecheck && npm test
node --env-file=.env.local --import tsx scripts/day1-probe.ts > probe-local.ndjson
```

Set `JUPITER_API_KEY` and the complete `HELIUS_RPC_URL` in the local file. The sponsored URL and existing public owner/position addresses are optional. Provide only public wallet and position addresses to the probe. Share `probe-local.ndjson` and keep `.env.local` private. Day 2 awaits explicit approval.


