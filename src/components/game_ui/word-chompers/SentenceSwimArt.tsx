import Image from 'next/image'
import type { ReactNode } from 'react'
import { SWIM_SPRITE_SIZE, swimSpriteUrl } from '@/lib/pixi-games/word-chompers/swimSprites'

export function SwimPond({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`relative isolate overflow-hidden bg-gradient-to-br from-[#85eada] via-[#48c5dc] to-[#2896c5] ${className}`} aria-hidden="true">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[url('/images/sentence_swim/wave_overlay.png')] bg-[length:320px_320px]" />
      {children}
    </div>
  )
}

export function SwimmerArt({ className = '', biting = false }: { className?: string; biting?: boolean }) {
  return (
    <Image
      src={biting ? swimSpriteUrl('bite', 2) : swimSpriteUrl('swim', 2)}
      alt=""
      width={SWIM_SPRITE_SIZE}
      height={SWIM_SPRITE_SIZE}
      sizes="(min-width: 640px) 190px, 150px"
      className={`pointer-events-none h-auto ${className}`}
    />
  )
}

export function CelebrationCroc({ className = '' }: { className?: string }) {
  return (
    <div className={`relative aspect-[1.17] overflow-hidden ${className}`}>
      <Image
        src="/images/characters/croc.webp"
        alt=""
        width={1408}
        height={768}
        sizes="(min-width: 640px) 330px, 240px"
        className="pointer-events-none absolute -left-[39%] -top-[12%] h-auto w-[182%] max-w-none"
      />
    </div>
  )
}

const BUBBLE = 'absolute rounded-full border-2 border-[#114257] bg-white px-3 py-1 text-sm font-black text-[#114257] shadow-[2px_3px_0_#167a9a] grandstander'

export function SentenceSwimThumbnail() {
  return (
    <SwimPond className="h-40">
      <div className="absolute -bottom-7 -left-4 size-[5.5rem] rounded-full border-[3px] border-[#245c50] bg-[#79ab58] ring-[5px] ring-white/20" />
      <div className="absolute -right-6 -top-8 size-20 rounded-full border-[3px] border-[#245c50] bg-[#89bc62]" />
      <div className="absolute left-[9%] top-[49%] h-8 w-5 -rotate-12 rounded-full border-l-2 border-white/80 after:absolute after:inset-y-1 after:-left-2 after:w-4 after:rounded-full after:border-l-2 after:border-white/50" />
      <SwimmerArt className="absolute left-[29%] top-[53%] w-[min(47%,11rem)] -translate-x-1/2 -translate-y-1/2 rotate-90 drop-shadow-md" />
      <span className={`${BUBBLE} left-[52%] top-[39%]`}>She</span>
      <span className={`${BUBBLE} left-[69%] top-[15%]`}>eats</span>
      <span className={`${BUBBLE} right-[7%] top-[65%]`}>an apple</span>
    </SwimPond>
  )
}
