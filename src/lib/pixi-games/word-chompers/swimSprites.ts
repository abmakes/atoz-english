export const SWIM_SPRITE_SIZE = 443

export function swimSpriteUrl(pose: 'swim' | 'bite', frame: number): string {
  return `/images/sentence_swim/crocodile/${pose}-${frame}.webp`
}
