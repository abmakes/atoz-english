import { existsSync } from 'node:fs'

// The deployment environment wins. Preserve Next's local file precedence.
for (const file of ['.env.production.local', '.env.local', '.env.production', '.env']) {
  if (existsSync(file)) process.loadEnvFile(file)
}

const env = process.env
const issues = []
const required = [
  'POSTGRES_PRISMA_URL', 'POSTGRES_URL_NON_POOLING', 'ADMIN_CLERK_USER_IDS',
  'CLERK_WEBHOOK_SIGNING_SECRET', 'PADDLE_API_KEY', 'PADDLE_WEBHOOK_SECRET',
  'GEMINI_QUIZ_API_KEY', 'OPENROUTER_API_KEY', 'BLOB_READ_WRITE_TOKEN', 'AUDIO_BLOB_READ_WRITE_TOKEN',
]
for (const name of required) if (!env[name]?.trim()) issues.push(name + ' is missing')
for (const [name, prefix] of Object.entries({
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_', CLERK_SECRET_KEY: 'sk_live_',
  NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: 'live_', PADDLE_MONTHLY_PRICE_ID: 'pri_', PADDLE_BYOK_PRICE_ID: 'pri_',
})) {
  if (!env[name]?.startsWith(prefix)) issues.push(name + ' is missing or has the wrong prefix')
}
if (env.PADDLE_ENVIRONMENT !== 'production' || env.PADDLE_API_KEY?.includes('sdbx')) issues.push('Paddle is not configured for live payments')
if (env.PADDLE_BYOK_PRICE_ID && env.PADDLE_BYOK_PRICE_ID === env.PADDLE_MONTHLY_PRICE_ID) issues.push('Use separate monthly and one-time prices')
if (env.ALLOW_LOCAL_ADMIN === 'true') issues.push('Remove ALLOW_LOCAL_ADMIN')
if (env.AUDIO_BLOB_READ_WRITE_TOKEN && env.BLOB_READ_WRITE_TOKEN === env.AUDIO_BLOB_READ_WRITE_TOKEN) issues.push('Use separate private recording storage')
if (Buffer.from(env.BYOK_ENCRYPTION_KEY ?? '', 'base64').length !== 32) issues.push('BYOK_ENCRYPTION_KEY must encode 32 random bytes')
for (const [name, min, max] of [['MONTHLY_CREDITS', 1, 1000000], ['WELCOME_CREDITS', 0, 10000]]) {
  if (env[name] !== undefined && (!Number.isInteger(Number(env[name])) || Number(env[name]) < min || Number(env[name]) > max)) issues.push(name + ' is invalid')
}
if (issues.length) {
  console.error(issues.join('\n'))
  process.exitCode = 1
} else console.log('Configuration checks passed. Verify migrations, credentials, webhooks and payouts separately.')
