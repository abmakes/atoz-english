import type { EventEntity, TransactionNotification, AdjustmentNotification } from '@paddle/paddle-node-sdk'
import { prisma } from '@/lib/prisma'
import { lockAccount, record } from './accounts'

// The checkout transaction and original subscription are the trust anchors.
// Client-settable custom_data never determines ownership, plan or credit amounts.
async function fulfill(txn: TransactionNotification) {
  if (!txn.customerId || txn.status !== 'completed') return
  const account = await prisma.billingAccount.findUnique({ where: { paddleCustomerId: txn.customerId }, select: { userId: true } })
  if (!account) return
  const { userId } = account
  await prisma.$transaction(async tx => {
    const owner = await lockAccount(tx, userId)
    if (owner.paddleCustomerId !== txn.customerId) throw new Error('Customer mismatch')
    if (await tx.billingPayment.findUnique({ where: { id: txn.id } })) return
    const renewal = txn.origin === 'subscription_recurring'
    const order = renewal && txn.subscriptionId
      ? await tx.billingPayment.findFirst({ where: { userId, subscription: txn.subscriptionId, plan: 'monthly' } })
      : await tx.billingCheckout.findUnique({ where: { transactionId: txn.id } })
    if (!order || order.userId !== userId) {
      if (renewal || txn.customData?.product === 'playtoz') throw new Error('Unmatched transaction')
      return
    }
    const { priceId, plan, credits } = order
    const amount = Number(txn.details?.totals?.grandTotal)
    const captured = txn.payments.reduce((n, p) => p.status === 'captured' ? n + Number(p.amount) : n, 0)
    if (!Number.isSafeInteger(amount) || amount < 1 || captured !== amount ||
        txn.items.length !== 1 || txn.items[0].price?.id !== priceId || txn.items[0].quantity !== 1 ||
        (plan === 'monthly') !== !!txn.subscriptionId) throw new Error('Unexpected transaction')
    await tx.billingPayment.create({ data: {
      id: txn.id, userId, priceId, plan, credits, subscription: txn.subscriptionId,
      amount, currency: txn.currencyCode, createdAt: new Date(txn.billedAt ?? txn.createdAt),
    } })
    if (plan === 'byok') {
      await tx.billingAccount.update({ where: { userId }, data: {
        byok: true, useOwnKeys: owner.useOwnKeys || owner.balance <= 0,
      } })
    }
    await record(tx, { userId, amount: credits, reference: 'paid:' + txn.id,
      reason: plan === 'monthly' ? 'Monthly credits' : 'Personal keys unlocked' })
    if (!renewal) await tx.billingCheckout.deleteMany({ where: { transactionId: txn.id } })
  })
}

async function adjust(data: AdjustmentNotification) {
  if (data.status !== 'approved' || !['refund', 'chargeback'].includes(data.action)) return
  const account = await prisma.billingAccount.findUnique({ where: { paddleCustomerId: data.customerId }, select: { userId: true } })
  if (!account) return
  const { userId } = account
  const disputed = data.action === 'chargeback'
  const reference = 'adjustment:' + data.id
  await prisma.$transaction(async tx => {
    await lockAccount(tx, userId)
    if (await tx.creditEntry.findUnique({ where: { reference } })) return
    const payment = await tx.billingPayment.findUniqueOrThrow({ where: { id: data.transactionId } })
    const amount = Math.abs(Number(data.totals.total))
    if (payment.userId !== userId || payment.currency !== data.currencyCode || !Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error('Unexpected adjustment')
    }
    const refunded = payment.refunded + (disputed ? 0 : amount)
    const reversed = payment.reversed || disputed || refunded >= payment.amount
    await tx.billingPayment.update({ where: { id: payment.id }, data: { refunded, reversed, disputed: disputed || payment.disputed } })
    if (reversed && !payment.reversed && payment.plan === 'byok' &&
        !await tx.billingPayment.count({ where: { userId, plan: 'byok', reversed: false } })) {
      // Missing keys stay blocked. Only the user can switch to spending platform credits.
      await tx.billingAccount.update({ where: { userId }, data: { byok: false, geminiCipher: null, routerCipher: null } })
    }
    await record(tx, { userId, amount: reversed && !payment.reversed ? -payment.credits : 0, reference,
      reason: disputed ? 'Chargeback' : reversed ? 'Payment refunded' : 'Partial refund' })
  })
}

export async function processEvent(event: EventEntity) {
  if (event.eventType === 'transaction.completed') await fulfill(event.data)
  if (event.eventType === 'adjustment.created' || event.eventType === 'adjustment.updated') await adjust(event.data)
}
