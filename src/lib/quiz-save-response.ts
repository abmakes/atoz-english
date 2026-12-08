/** Read the quiz API response, including plain-text errors from the hosting platform. */
export async function readQuizSaveResponse(response: Response): Promise<string> {
  const payload = await response.json().catch(() => null)

  if (!response.ok) {
    if (response.status === 504) {
      throw new Error('The server took too long to confirm the save. Please try again.')
    }

    const message = payload?.error ?? payload?.message
    if (typeof message === 'string' && message.trim()) {
      throw new Error(message)
    }
    throw new Error(`The server could not save the quiz (HTTP ${response.status}). Please try again.`)
  }

  const id = payload?.data?.id
  if (typeof id !== 'string' || !id) {
    throw new Error('The server did not confirm the save.')
  }
  return id
}
