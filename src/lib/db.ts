// This is a temporary bridge file to support migration of the old codebase's functions
// It reuses the singleton pattern from lib/prisma.ts for consistency

// Import only what's needed
import { prisma, withDatabaseRetry } from './prisma';
import { Prisma } from '../../prisma/app/generated/prisma/client';
import { QuestionType } from '@/types/question_types';
import { quizPlayabilityFields } from '@/lib/quiz-summary';

// Type for question data in updateQuiz
interface QuestionUpdateData {
  id?: string;
  question: string;
  imageUrl?: string;
  answers: string[];
  correctAnswer: string;
  type?: QuestionType;
}

// Function to retrieve all questions with their tags
export async function getQuestions() {
  console.log('Getting all questions');
  return withDatabaseRetry(async () => {
    return prisma.question.findMany({
      include: {
        quiz: {
          select: {
            id: true,
            title: true
          }
        }
      }
    });
  }, 'Fetching all questions');
}

// Function to create a new question
export async function createQuestion(data: {
  question: string;
  answers: string[];
  correctAnswer: string;
  imageUrl?: string;
  type?: QuestionType;
  tags?: string[];
  quizId?: string;
}) {
  console.log(`Creating new question: ${data.question.substring(0, 30)}...`);
  
  const { question, answers, correctAnswer, imageUrl, type: questionType, tags, quizId } = data;

  // Prepare tags for connectOrCreate
  const tagsToConnectOrCreate = (tags ?? [])
    .map((tagName: string) => tagName.trim())
    .filter((tagName: string) => tagName.length > 0)
    .map((tagName: string) => ({
      where: { name: tagName },
      create: { name: tagName },
    }));

  return withDatabaseRetry(async () => {
    return prisma.question.create({
      data: {
        question,
        answers,
        correctAnswer,
        imageUrl: imageUrl || '/images/placeholder.webp',
        type: questionType,
        // If quizId is provided, connect to that quiz
        ...(quizId ? {
          quiz: {
            connect: { id: quizId }
          }
        } : {}),
        // If tags are provided, connect or create them
        ...(tagsToConnectOrCreate.length > 0 ? {
          tags: {
            connectOrCreate: tagsToConnectOrCreate
          }
        } : {})
      }
    });
  }, 'Creating question');
}

// Legacy function signature adapted for the new codebase
export async function updateQuiz(id: string, data: {
  title: string;
  description?: string;
  quizType?: QuestionType;
  tags?: string[];
  imageUrl?: string;
  statistics?: Prisma.InputJsonObject;
  defaultSettings?: Prisma.InputJsonObject;
  authorId?: string | null;
  questions: QuestionUpdateData[];
}) {
  const { questions, ...quizData } = data;
  const questionsWithIds = questions.filter((question) => question.id);
  const playabilityFields = quizPlayabilityFields(data.quizType, questions);

  try {
    return await prisma.$transaction(async (tx) => {
      // Lock the parent first so simultaneous saves of this quiz run in order.
      const quiz = await tx.quiz.update({
        where: { id },
        data: { ...quizData, authorId: data.authorId || undefined, ...playabilityFields },
      });

      // Update existing questions in one statement and keep their IDs.
      const updated = questionsWithIds.length
        ? await tx.$queryRaw<{ id: string }[]>`
            UPDATE "Question" AS question
            SET "question" = incoming.question,
                "answers" = incoming.answers,
                "correctAnswer" = incoming."correctAnswer",
                "imageUrl" = COALESCE(incoming."imageUrl", question."imageUrl"),
                "type" = COALESCE(incoming.type, question."type")
            FROM jsonb_to_recordset(${JSON.stringify(questionsWithIds)}::jsonb) AS incoming(
              id text, question text, answers text[], "correctAnswer" text,
              "imageUrl" text, type "QuestionType"
            )
            WHERE question."quizId" = ${id} AND question.id = incoming.id
            RETURNING question.id
          `
        : [];
      const updatedIds = new Set(updated.map((question) => question.id));

      await tx.question.deleteMany({
        where: { quizId: id, id: { notIn: [...updatedIds] } },
      });

      // A draft may refer to a question that has since been removed. Recreate
      // it with a fresh ID, just like an unsaved question.
      const questionsToCreate = questions.flatMap(({ id: questionId, ...question }) =>
        questionId && updatedIds.has(questionId) ? [] : [{ ...question, quizId: id }]
      );
      if (questionsToCreate.length > 0) {
        await tx.question.createMany({ data: questionsToCreate });
      }

      return { ...quiz, questions: await tx.question.findMany({ where: { quizId: id } }) };
    }, { maxWait: 15_000, timeout: 30_000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return null;
    }
    throw error;
  }
}
