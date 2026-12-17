import { z } from 'zod'

/**
 * Client-safe worksheet typography. This module must not import server or database code.
 * The signature is plain text; paid access is enforced by the worksheet-style route.
 */
export const WORKSHEET_FONTS = [
  'Grandstander',
  'Comic Sans',
  'Montserrat',
  'Inter',
  'Poppins',
  'Source Serif 4',
] as const

export const WORKSHEET_HEADING_SIZES = [12, 14, 16, 18] as const
export const WORKSHEET_BODY_SIZES = [10, 11, 12] as const
export const WORKSHEET_LINE_SPACINGS = [1, 1.15, 1.4, 1.5, 2] as const
export const WORKSHEET_ALIGNMENTS = ['left', 'center', 'right'] as const
export const WORKSHEET_QUESTION_SPACINGS = ['compact', 'normal', 'spacious'] as const

export type WorksheetStyle = {
  headingFont: string
  bodyFont: string
  headingSize: number
  bodySize: number
  signature: string
}

export const DEFAULT_WORKSHEET_STYLE: WorksheetStyle = Object.freeze({
  headingFont: 'Grandstander',
  bodyFont: 'Inter',
  headingSize: 16,
  bodySize: 11,
  signature: '',
})

const fontSchema = z.enum(WORKSHEET_FONTS)

function oneOfSizes<const T extends readonly [number, ...number[]]>(sizes: T) {
  const literals = sizes.map((size) => z.literal(size)) as [
    z.ZodLiteral<T[number]>,
    z.ZodLiteral<T[number]>,
    ...z.ZodLiteral<T[number]>[],
  ]
  return z.union(literals)
}

/** Printable text only: no control characters and no markup brackets. */
function plainSignature(value: string): boolean {
  return !/[\u0000-\u001F\u007F\u2028\u2029<>]/.test(value)
}

export const worksheetStyleSchema: z.ZodType<WorksheetStyle> = z.object({
  headingFont: fontSchema,
  bodyFont: fontSchema,
  headingSize: oneOfSizes(WORKSHEET_HEADING_SIZES),
  bodySize: oneOfSizes(WORKSHEET_BODY_SIZES),
  signature: z.string().trim().max(40).refine(plainSignature, 'Use plain text for the signature.'),
})

/**
 * Typography for one section. Every field is optional, and there is no signature:
 * the sheet signature stays on the worksheet style.
 */
export const WORKSHEET_PICTURE_SIZES = ['half', 'third'] as const
export const WORKSHEET_PICTURE_SIDES = ['left', 'right'] as const
export const WORKSHEET_PICTURE_ALIGNS = ['top', 'center'] as const
export const WORKSHEET_SECTION_SPACINGS = WORKSHEET_QUESTION_SPACINGS

export type WorksheetSectionStyle = {
  headingFont?: string
  bodyFont?: string
  headingSize?: number
  bodySize?: number
  alignment?: 'left' | 'center' | 'right'
  lineSpacing?: number
  questionSpacing?: 'compact' | 'normal' | 'spacious'
  /** Space above and below the section heading and instructions. */
  sectionSpacing?: 'compact' | 'normal' | 'spacious'
  /** One illustration for the whole section. Multiple choice keeps a picture on each question. */
  pictureUrl?: string
  pictureSize?: 'half' | 'third'
  pictureSide?: 'left' | 'right'
  pictureAlign?: 'top' | 'center'
  /** Corner radius in pixels. */
  pictureRadius?: number
}

export const worksheetSectionStyleSchema: z.ZodType<WorksheetSectionStyle> = z
  .object({
    headingFont: fontSchema.optional(),
    bodyFont: fontSchema.optional(),
    headingSize: oneOfSizes(WORKSHEET_HEADING_SIZES).optional(),
    bodySize: oneOfSizes(WORKSHEET_BODY_SIZES).optional(),
    alignment: z.enum(WORKSHEET_ALIGNMENTS).optional(),
    lineSpacing: oneOfSizes(WORKSHEET_LINE_SPACINGS).optional(),
    questionSpacing: z.enum(WORKSHEET_QUESTION_SPACINGS).optional(),
    sectionSpacing: z.enum(WORKSHEET_SECTION_SPACINGS).optional(),
    pictureUrl: z.string().trim().min(1).max(2000).optional(),
    pictureSize: z.enum(WORKSHEET_PICTURE_SIZES).optional(),
    pictureSide: z.enum(WORKSHEET_PICTURE_SIDES).optional(),
    pictureAlign: z.enum(WORKSHEET_PICTURE_ALIGNS).optional(),
    pictureRadius: z.number().int().min(0).max(24).optional(),
  })
  .strict()

/** The section illustration is one picture beside the questions. Size and side fall back to half and right. */
export function sectionPicture(style: WorksheetSectionStyle | undefined) {
  const url = style?.pictureUrl?.trim()
  if (!url) return null
  const radius = style?.pictureRadius
  return {
    url,
    size: style?.pictureSize === 'third' ? 'third' as const : 'half' as const,
    side: style?.pictureSide === 'left' ? 'left' as const : 'right' as const,
    align: style?.pictureAlign === 'center' ? 'center' as const : 'top' as const,
    radius: typeof radius === 'number' && radius > 0 ? radius : 0,
  }
}

/** A stored style that does not match the schema is omitted. The row itself stays. */
export function readWorksheetSectionStyle(value: unknown): WorksheetSectionStyle | undefined {
  if (value == null) return undefined
  const parsed = worksheetSectionStyleSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}
