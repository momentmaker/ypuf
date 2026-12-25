/** TrueType files, because a PDF can't take the web's kind. They are in public/fonts. */
export interface PaperFonts {
  regular: ArrayBuffer;
  bold: ArrayBuffer;
  title: ArrayBuffer;
}

export const PAPER_FONT_PATHS: Record<keyof PaperFonts, string> = {
  regular: '/fonts/HankenGrotesk-Regular.ttf',
  bold: '/fonts/HankenGrotesk-Bold.ttf',
  title: '/fonts/Marcellus-Regular.ttf',
};
