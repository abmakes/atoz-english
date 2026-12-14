import { withCredits } from '@/lib/billing/meter'
import { NextResponse } from 'next/server';
import { generateText } from '@/lib/ai/gemini-text';
import { isUnauthorized, requireAuth } from '@/lib/auth';
import {
  createVocabularyPlanPrompt,
  imageGenerationRequestSchema,
  parseVocabularyPlan,
} from '@/lib/images/generation';

function isGeminiUnavailable(error: unknown) {
  return error instanceof Error && 'status' in error && error.status === 503;
}

async function generatePlan(gemini: string, prompt: string) {
  try {
    return await generateText(gemini, prompt);
  } catch (error) {
    if (!isGeminiUnavailable(error)) throw error;
    await new Promise(resolve => setTimeout(resolve, 1500));
    return generateText(gemini, prompt);
  }
}

export async function POST(request: Request) {
  try {
    const authResult = await requireAuth();
    if (isUnauthorized(authResult)) return authResult;

    const parsed = imageGenerationRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid vocabulary prompt request.' },
        { status: 400 }
      );
    }

    return await withCredits(authResult.userId, 'Vocabulary prompts', async ({ gemini }) => {
      const input = parsed.data;
      const prompt = createVocabularyPlanPrompt(input);
      let draft = await generatePlan(gemini, prompt);
      try {
        return NextResponse.json({ sheets: parseVocabularyPlan(draft, input) });
      } catch (error) {
        const issue = error instanceof Error ? error.message : 'Invalid JSON';
        draft = await generatePlan(
          gemini,
          `${prompt}\n\nThe prior response failed validation. Start over and check the panel count, vocabulary coverage, and JSON format carefully. Validation issue: ${issue.slice(0, 300)}`
        );
      }

      try {
        return NextResponse.json({ sheets: parseVocabularyPlan(draft, input) });
      } catch {
        return NextResponse.json(
          { error: 'The AI could not build a complete panel plan. Try again or choose fewer words per sheet.' },
          { status: 502 }
        );
      }
    })
  } catch (error) {
    console.error('Error planning vocabulary images:', error);
    if (isGeminiUnavailable(error)) {
      return NextResponse.json(
        { error: 'Gemini is temporarily busy. Try generating the prompts again in a moment.' },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error && error.message.includes('not configured')
        ? 'Gemini is not configured for this app.'
        : 'Could not generate the image prompts. Try again.' },
      { status: 500 }
    );
  }
}
