'use client'

import { useState, useEffect } from 'react'
import { QuestionType } from '@/types/question_types'
import { Input } from '@/components/ui/input'
import Image from 'next/image'
import { parse } from 'csv-parse/sync'
import { normalizeStructuredAnswer } from '@/lib/structured-question'

// Assuming Question interface is available (e.g., from CreatePage or a shared types file)
// If not, define it here or import it.
// For this example, let's assume it's similar to the one in CreatePage/QuizForm
interface Question {
  id?: string;
  question: string;
  answers: string[];
  correctAnswer: string;
  imageUrl: string;
  imageFile: File | null;
  type: QuestionType;
}

// Define the shape of a raw CSV row after parsing with headers
interface CsvRow {
  question: string;
  answer1?: string;
  answer2?: string;
  answer3?: string;
  answer4?: string; // Assuming up to 4 answers for multiple choice
  correctAnswer: string;
  type?: string; // Optional type from CSV
  imageUrl?: string; // Optional imageUrl from CSV
  // Add other potential CSV columns as needed
}

interface UploadFormProps {
  quizOverallType: QuestionType; // To set default type for parsed questions
  onAddQuestions: (newlyParsedQuestions: Question[]) => void; // Callback to add questions to parent
  className?: string;
}

const PLACEHOLDER_IMAGE_UPLOAD = '/images/placeholder.webp'

export default function UploadForm({
  quizOverallType,
  onAddQuestions,
  className
}: UploadFormProps) {
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    if (success) {
      timeoutId = setTimeout(() => {
        setSuccess(false); // Reset success message
        setFile(null); // Clear the file input
        // Optionally, clear the visual file input display if you have one
        const fileInput = document.getElementById('csv-upload-input') as HTMLInputElement;
        if (fileInput) fileInput.value = '';
      }, 3000);
    }
    return () => clearTimeout(timeoutId);
  }, [success]);

  const handleFileParseAndAdd = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!file) {
      setError('Please provide a CSV file.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(false);

    try {
      const csvString = await file.text();
      
      // Parse CSV content
      // Ensure your CSV has headers that match CsvRow interface keys, or adjust parsing options.
      const parsedRows = parse(csvString, {
        columns: true, // Assumes first row is header
        skip_empty_lines: true,
        trim: true,
      }) as CsvRow[];

      if (!parsedRows || parsedRows.length === 0) {
        throw new Error("CSV file is empty or could not be parsed correctly.");
      }

      // Transform parsedRows to Question[]
      const newQuestions: Question[] = parsedRows.map((row, index) => {
        const answers = [row.answer1, row.answer2, row.answer3, row.answer4]
          .filter(ans => ans !== undefined && ans !== null && ans.trim() !== '') as string[];
        
        let questionTypeFromCsv: QuestionType | undefined;
        if (row.type && Object.values(QuestionType).includes(row.type.toUpperCase().replace(/ /g, '_') as QuestionType)) {
          questionTypeFromCsv = row.type.toUpperCase().replace(/ /g, '_') as QuestionType;
        }

        const type = questionTypeFromCsv || quizOverallType;
        const correctAnswer = row.correctAnswer || '';
        const value = type === QuestionType.SORTING && !correctAnswer.startsWith('[')
          ? JSON.stringify(correctAnswer.trim().split(/\s+/).filter(Boolean))
          : correctAnswer;
        const structured = normalizeStructuredAnswer(type, value);
        if ((type === QuestionType.SORTING || type === QuestionType.MATCHING) && !structured) {
          throw new Error(type === QuestionType.SORTING
            ? `Row ${index + 1}: enter a complete sentence or an ordered JSON list in correctAnswer.`
            : `Row ${index + 1}: enter JSON pairs with left and right values in correctAnswer.`);
        }

        return {
          // id is not generated here; parent will handle if it's for a new quiz
          question: row.question || `Question from CSV row ${index + 1}`,
          answers: answers.length > 0 ? answers : ['Default Answer'], // Ensure answers array is not empty for some types
          correctAnswer,
          imageUrl: row.imageUrl || PLACEHOLDER_IMAGE_UPLOAD,
          imageFile: null, // Files from CSV are not handled here, expect URLs or placeholders
          type,
          ...structured,
        };
      });

      onAddQuestions(newQuestions); // Pass new questions to the parent
      setSuccess(true);
      // setFile(null); // Clear file after successful processing - moved to useEffect for timed reset

    } catch (err) {
      console.error("Error parsing CSV or adding questions:", err);
      setError(err instanceof Error ? err.message : 'Failed to process CSV file. Please check format and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`flex flex-col w-full gap-4 items-center align-middle max-w-4xl ${className || ''}`}>
      {success && ( // Simplified success message
        <div className="bg-green-100 border border-green-400 text-green-700 px-4 py-3 rounded relative mb-4 " role="alert">
          <strong className="font-bold">Success!</strong>
          <span className="block sm:inline"> Questions from the CSV have been added.</span>
        </div>
      )}
      {/* Keep form tag for structure and onSubmit */}
      <form onSubmit={handleFileParseAndAdd} className="space-y-6 flex flex-col p-4 w-full">
        <div className='flex flex-col gap-2'>
          <label htmlFor="csv-upload-input" className="block text-lg mb-3 font-medium text-gray-800">
            Select CSV File to Add Questions
          </label>
          <div className='flex gap-2'>
            <Input
                type="file"
                id="csv-upload-input" // Unique ID for the input
                accept=".csv"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setError(null); // Clear previous error on new file selection
                setSuccess(false); // Clear previous success message
              }}
              className="w-full h-full text-sm text-slate-600
                file:mr-4 file:py-2 file:px-4
                file:rounded-lg file:border-0
                file:text-sm file:font-semibold
                file:bg-[var(--surface-cloud)] file:text-[--text-color]
                hover:file:bg-[var(--primary-accent)]/20 hover:bg-[var(--surface-cloud)] transition-colors cursor-pointer
                border border-[--border-dark] shadow-[3px_3px_0px_0px_var(--border-dark)]
                p-0
                "
              required
            />
            <button
              type="submit"
              disabled={loading || !file} // Removed warmingUp and success from disabled condition here
              className="w-full inline-flex items-center justify-center px-4 border-transparent text-base font-medium rounded-md text-white bg-[--text-color] shadow-[4px_4px_0px_0px_#1F6E91] hover:bg-white hover:text-[--text-color] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[--primary-accent] disabled:bg-white disabled:text-gray-400 border border-[#1F6E91] disabled:shadow-[4px_4px_0px_0px_#94a3b8] transition-colors"
              >
              {loading ? 'Processing CSV...' : 'Add Questions from CSV'}
            </button>
          </div>
 
          <p className="mt-1 text-xs text-gray-500">Expected CSV columns: question, answer1, answer2, answer3, answer4, correctAnswer, type (optional), imageUrl (optional).</p>
          {quizOverallType === QuestionType.SORTING && <p className="text-xs text-gray-600">For word order, put the complete sentence or an ordered JSON list in correctAnswer.</p>}
          {quizOverallType === QuestionType.MATCHING && <p className="text-xs text-gray-600">For matching, put a JSON list of left and right pairs in correctAnswer.</p>}

        </div>
        {error && <p className="text-red-500 text-sm mt-2">Error: {error}</p>}

        <div className='w-full flex justify-center'>
          <div className="flex-shrink-0">
            <Image
              src={"/images/template.png"}
              alt="excel-quiz-editing"
              height={265}
              width={903}
              className="h-auto w-full md:max-w-2xl"
              style={{ objectFit: 'contain' }}
            />
          </div>
        </div>

      </form>
    </div>
  )
}
