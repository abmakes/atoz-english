import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

vi.mock('@/lib/auth', () => ({
  requireAuth: vi.fn(),
  isUnauthorized: (result: unknown) => result instanceof NextResponse,
}))

vi.mock('@/lib/lesson/worksheet-style-store', () => ({
  readWorksheetStyle: vi.fn(),
  saveWorksheetStyle: vi.fn(),
  worksheetBrandingAllowed: vi.fn(),
}))

import { requireAuth } from '@/lib/auth'
import { DEFAULT_WORKSHEET_STYLE } from '@/lib/lesson/worksheet-style'
import { readWorksheetStyle, saveWorksheetStyle, worksheetBrandingAllowed } from '@/lib/lesson/worksheet-style-store'
import { GET, PUT } from '@/app/api/tools/worksheet-style/route'

const style = {
  headingFont: 'Poppins',
  bodyFont: 'Montserrat',
  headingSize: 18,
  bodySize: 12,
  signature: 'Room 4',
}

function put(body: unknown, raw = false) {
  return PUT(new NextRequest('http://localhost/api/tools/worksheet-style', {
    method: 'PUT',
    body: raw ? String(body) : JSON.stringify(body),
  }))
}

describe('worksheet style route', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(requireAuth).mockResolvedValue({ userId: 'teacher_1' } as never)
    vi.mocked(readWorksheetStyle).mockResolvedValue({ ...DEFAULT_WORKSHEET_STYLE })
    vi.mocked(saveWorksheetStyle).mockResolvedValue(undefined)
    vi.mocked(worksheetBrandingAllowed).mockResolvedValue(false)
  })

  it('requires a signed-in account before reading or saving', async () => {
    vi.mocked(requireAuth).mockResolvedValue(
      NextResponse.json({ error: 'Sign in required.' }, { status: 401 }) as never
    )
    const deniedGet = await GET()
    const deniedPut = await put(DEFAULT_WORKSHEET_STYLE)
    expect(deniedGet.status).toBe(401)
    expect(deniedPut.status).toBe(401)
    expect(readWorksheetStyle).not.toHaveBeenCalled()
    expect(saveWorksheetStyle).not.toHaveBeenCalled()
    expect(worksheetBrandingAllowed).not.toHaveBeenCalled()

    vi.mocked(requireAuth).mockResolvedValue(
      NextResponse.json({ error: 'Account suspended. Visit Billing to manage your subscription.' }, { status: 403 }) as never
    )
    expect((await GET()).status).toBe(403)
    expect((await put(style)).status).toBe(403)
    expect(saveWorksheetStyle).not.toHaveBeenCalled()
  })

  it('returns the saved style and hides the signature when the account cannot brand', async () => {
    vi.mocked(readWorksheetStyle).mockResolvedValue(style)
    const response = await GET()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      style: { ...style, signature: '' },
      canBrand: false,
    })
    expect(readWorksheetStyle).toHaveBeenCalledWith('teacher_1')
    expect(saveWorksheetStyle).not.toHaveBeenCalled()
  })

  it('returns the signature for a paid account', async () => {
    vi.mocked(worksheetBrandingAllowed).mockResolvedValue(true)
    vi.mocked(readWorksheetStyle).mockResolvedValue(style)
    const response = await GET()
    expect(await response.json()).toEqual({ style, canBrand: true })
  })

  it('rejects an invalid style before checking the paid signature', async () => {
    vi.mocked(worksheetBrandingAllowed).mockResolvedValue(true)
    const badFont = await put({ ...DEFAULT_WORKSHEET_STYLE, headingFont: 'Papyrus' })
    const tooLong = await put({ ...DEFAULT_WORKSHEET_STYLE, signature: 'A'.repeat(41) })
    const markup = await put({ ...DEFAULT_WORKSHEET_STYLE, signature: '<b>Ada</b>' })
    const broken = await put('{', true)
    expect(badFont.status).toBe(400)
    expect(tooLong.status).toBe(400)
    expect(markup.status).toBe(400)
    expect(broken.status).toBe(400)
    expect(saveWorksheetStyle).not.toHaveBeenCalled()
    expect(worksheetBrandingAllowed).not.toHaveBeenCalled()
  })

  it('refuses a custom signature for a free account, including one that claims canBrand', async () => {
    const response = await put({ ...style, canBrand: true, balance: 100 })
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: 'A paid plan is required for a custom signature.' })
    expect(worksheetBrandingAllowed).toHaveBeenCalledWith('teacher_1')
    expect(saveWorksheetStyle).not.toHaveBeenCalled()
  })

  it('saves fonts for a free account without wiping a hidden signature or trusting the body', async () => {
    vi.mocked(readWorksheetStyle).mockResolvedValue(style)
    const response = await put({ ...style, signature: '   ', canBrand: true, authorId: 'teacher_9' })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      style: { ...style, signature: '' },
      canBrand: false,
    })
    expect(saveWorksheetStyle).toHaveBeenCalledWith('teacher_1', style)
  })

  it('saves and clears a signature only when branding is allowed', async () => {
    vi.mocked(worksheetBrandingAllowed).mockResolvedValue(true)
    const saved = await put(style)
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({ style, canBrand: true })
    expect(saveWorksheetStyle).toHaveBeenCalledWith('teacher_1', style)

    const cleared = await put({ ...style, signature: '' })
    expect(await cleared.json()).toEqual({ style: { ...style, signature: '' }, canBrand: true })
    expect(saveWorksheetStyle).toHaveBeenLastCalledWith('teacher_1', { ...style, signature: '' })
  })
})
