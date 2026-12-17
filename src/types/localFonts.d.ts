/** The Local Font Access API (Chromium only): https://wicg.github.io/local-font-access/ */
interface FontData {
  readonly family: string
  readonly fullName: string
  readonly postscriptName: string
  readonly style: string
  blob(): Promise<Blob>
}

interface Window {
  queryLocalFonts?: () => Promise<FontData[]>
}
