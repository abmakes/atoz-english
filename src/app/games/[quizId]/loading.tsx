import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

export default function GameModePickerLoading() {
  return (
    <div className="min-h-screen bg-[--primary-bg] py-6 text-[--text-color] sm:py-10">
      <div className="mx-auto max-w-[1500px] px-4 sm:px-6 lg:px-8">
        <Link href="/games" className="grandstander mb-6 inline-flex items-center gap-2 font-semibold hover:underline">
          <ArrowLeft size={20} /> Back to catalog
        </Link>
        <div className="mb-8 flex min-h-[77px] items-center gap-4 sm:min-h-[134px]" aria-hidden="true">
          <div className="h-[77px] w-[77px] rounded-2xl bg-sky-100 sm:h-[134px] sm:w-[134px]" />
          <div className="h-8 w-1/2 max-w-xs rounded bg-sky-100" />
        </div>
        <h1 className="grandstander mb-5 text-center text-2xl font-bold md:text-3xl">Select game mode</h1>
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 sm:grid-cols-2" role="status">
          <span className="sr-only">Loading quiz</span>
          {[0, 1, 2, 3].map((index) => (
            <div key={index} aria-hidden="true" className="min-h-[11.5rem] rounded-[24px] border-2 border-[#1E5167] bg-white sm:min-h-[12.75rem]">
              <div className="h-full min-h-[inherit] w-1/2 rounded-l-[22px] bg-sky-100" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
