import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WORKSHEET_STYLE,
  WORKSHEET_BODY_SIZES,
  WORKSHEET_FONTS,
  WORKSHEET_HEADING_SIZES,
  worksheetStyleSchema,
} from '@/lib/lesson/worksheet-style'

const valid = { ...DEFAULT_WORKSHEET_STYLE }

describe('worksheet style', () => {
  it('uses Grandstander 16 and Inter 11 with a blank signature', () => {
    expect(DEFAULT_WORKSHEET_STYLE).toEqual({
      headingFont: 'Grandstander',
      bodyFont: 'Inter',
      headingSize: 16,
      bodySize: 11,
      signature: '',
    })
    expect(WORKSHEET_FONTS).toEqual([
      'Grandstander',
      'Comic Sans',
      'Montserrat',
      'Inter',
      'Poppins',
      'Source Serif 4',
    ])
    expect(WORKSHEET_HEADING_SIZES).toEqual([12, 14, 16, 18])
    expect(WORKSHEET_BODY_SIZES).toEqual([10, 11, 12])
  })

  it('accepts every listed font and size, including a 40-character signature', () => {
    for (const font of WORKSHEET_FONTS) {
      expect(worksheetStyleSchema.parse({ ...valid, headingFont: font, bodyFont: font }).headingFont).toBe(font)
    }
    for (const headingSize of WORKSHEET_HEADING_SIZES) {
      expect(worksheetStyleSchema.parse({ ...valid, headingSize }).headingSize).toBe(headingSize)
    }
    for (const bodySize of WORKSHEET_BODY_SIZES) {
      expect(worksheetStyleSchema.parse({ ...valid, bodySize }).bodySize).toBe(bodySize)
    }
    const signature = 'Ms. Nguyễn — Room 4, period 2!!'
    expect(signature).toHaveLength(31)
    expect(worksheetStyleSchema.parse({ ...valid, signature: `  ${'A'.repeat(40)}  ` }).signature).toBe('A'.repeat(40))
    expect(worksheetStyleSchema.parse({ ...valid, signature }).signature).toBe(signature)
  })

  it('rejects unknown fonts, disallowed sizes, markup, and signatures over 40 characters', () => {
    expect(worksheetStyleSchema.safeParse({ ...valid, headingFont: 'comic sans' }).success).toBe(false)
    expect(worksheetStyleSchema.safeParse({ ...valid, bodyFont: 'Comic Sans MS' }).success).toBe(false)
    expect(worksheetStyleSchema.safeParse({ ...valid, headingSize: 11 }).success).toBe(false)
    expect(worksheetStyleSchema.safeParse({ ...valid, headingSize: 16.5 }).success).toBe(false)
    expect(worksheetStyleSchema.safeParse({ ...valid, bodySize: 16 }).success).toBe(false)
    expect(worksheetStyleSchema.safeParse({ ...valid, bodySize: '11' }).success).toBe(false)
    expect(worksheetStyleSchema.safeParse({ ...valid, signature: 'A'.repeat(41) }).success).toBe(false)
    expect(worksheetStyleSchema.safeParse({ ...valid, signature: 'Ada\nLee' }).success).toBe(false)
    expect(worksheetStyleSchema.safeParse({ ...valid, signature: 'Ada <b>Lee</b>' }).success).toBe(false)
    expect(worksheetStyleSchema.safeParse({ ...valid, signature: 'Ada\u0000' }).success).toBe(false)
    expect(worksheetStyleSchema.safeParse({ ...valid, headingFont: 'Inter' }).success).toBe(true)
  })
})
