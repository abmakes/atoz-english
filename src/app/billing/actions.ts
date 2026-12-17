'use server'

import { redirect } from 'next/navigation'
import { isUnauthorized, requireAuth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { lockAccount } from '@/lib/billing/accounts'
import { seal } from '@/lib/billing/keys'
import { checkout, paddle } from '@/lib/billing/paddle'

export async function startBilling(form: FormData) {
  const plan = form.get('plan')
  const auth = await requireAuth({ allowSuspended: plan === 'portal' })
  if (isUnauthorized(auth) || auth.userId === 'admin') redirect('/billing?error=unavailable')
  const { userId } = auth
  let url
  try {
    if (plan === 'portal') {
      const account = await prisma.billingAccount.findUniqueOrThrow({ where: { userId } })
      if (account.paddleCustomerId) {
        const portal = await paddle().customerPortalSessions.create(account.paddleCustomerId)
        url = portal.urls.general.overview
      }
    } else if (plan === 'monthly' || plan === 'byok') {
      url = await checkout(userId, plan)
    }
  } catch {
    console.error('Billing session unavailable')
  }
  redirect(url || '/billing?error=unavailable')
}

function readKey(form: FormData, name: string) {
  const key = String(form.get(name) ?? '').trim()
  if (key && !/^[!-~]{16,512}$/.test(key)) throw new Error('Invalid provider key')
  return key
}

export async function saveMode(form: FormData) {
  const mode = form.get('mode')
  const auth = await requireAuth({ allowSuspended: mode === 'remove' })
  if (isUnauthorized(auth)) redirect('/billing?error=keys')
  const { userId } = auth
  try {
    await prisma.$transaction(async tx => {
      const account = await lockAccount(tx, userId)
      const where = { userId }
      if (mode === 'remove') {
        // A missing key must not implicitly authorize use of a different provider account.
        await tx.billingAccount.update({ where, data: { geminiCipher: null, routerCipher: null } })
      } else if (mode === 'credits' && !account.suspended) {
        await tx.billingAccount.update({ where, data: { useOwnKeys: false } })
      } else if (mode === 'personal' && account.byok && !account.suspended) {
        const gemini = readKey(form, 'gemini')
        const router = readKey(form, 'router')
        if (!gemini && !account.geminiCipher) throw new Error('Gemini key required')
        await tx.billingAccount.update({ where, data: {
          useOwnKeys: true,
          ...(gemini && { geminiCipher: seal(userId, 'gemini', gemini) }),
          ...(router && { routerCipher: seal(userId, 'openrouter', router) }),
        } })
      } else throw new Error('Unavailable mode')
    })
  } catch {
    redirect('/billing?error=keys')
  }
  redirect('/billing?saved=1')
}
