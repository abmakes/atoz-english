/** Refresh the signed-in teacher's balance after a generation request settles. */
export async function generateWithBilling(url: string, init: RequestInit) {
  try {
    return await fetch(url, init)
  } finally {
    window.dispatchEvent(new Event('playtoz:billing'))
  }
}
