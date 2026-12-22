import '@fontsource-variable/fraunces/wght.css';
import '@fontsource-variable/hanken-grotesk/wght.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadBookFonts } from './fonts';
import './studio.css';
import type { BookKind } from './types';
import { createStudio } from './store';
import { BookMaker } from './ui/App';

/** Starts a book maker on the page. Text is measured, so the page fonts load first. */
export async function startBookMaker(kind: BookKind): Promise<void> {
  await loadBookFonts();
  const studio = createStudio(kind);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BookMaker studio={studio} />
    </StrictMode>,
  );
}
