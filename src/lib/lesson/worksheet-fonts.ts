import '@fontsource-variable/inter'
import '@fontsource-variable/montserrat'
import '@fontsource-variable/source-serif-4'
import '@fontsource-variable/caveat'
import '@fontsource/poppins/400.css'
import '@fontsource/poppins/700.css'
import '@fontsource/comic-neue/400.css'
import '@fontsource/comic-neue/700.css'

// Keep the same font files available for the preset sample, paper and print.
const families = new Map([
  ['Grandstander', '"Grandstander", cursive'],
  ['Comic Sans', '"Comic Sans MS", "Comic Neue", cursive'],
  ['Montserrat', '"Montserrat Variable", sans-serif'],
  ['Inter', '"Inter Variable", sans-serif'],
  ['Poppins', '"Poppins", sans-serif'],
  ['Source Serif 4', '"Source Serif 4 Variable", Georgia, serif'],
])

export function worksheetFont(name: string) {
  return families.get(name) ?? 'sans-serif'
}

export const signatureFont = '"Caveat Variable", cursive'
