import { Bricolage_Grotesque, Public_Sans } from "next/font/google"

export const displayFont = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-muse-display",
})

export const bodyFont = Public_Sans({
  subsets: ["latin"],
  variable: "--font-muse-body",
})
