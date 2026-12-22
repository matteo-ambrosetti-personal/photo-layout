import { markArt, pieceArt } from '../pens';
import type { Mark, Pen } from '../types';
import { Lines } from './PageArtView';

/** Small drawings that say what a setting does, where no common symbol exists. Drawn on a 24 x 24 grid. */
const G = ({ children }: { children: React.ReactNode }) => (
  <svg className="glyph" viewBox="0 0 24 24" aria-hidden>
    {children}
  </svg>
);
const Hills = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <>
    <rect className="g-photo" x={x} y={y} width={w} height={h} />
    <path className="g-hill" d={`M${x} ${y + h}v${-h * 0.35}l${w * 0.35} ${-h * 0.25}l${w * 0.3} ${h * 0.2}l${w * 0.35} ${-h * 0.15}v${h * 0.55}z`} />
  </>
);
const PageEdge = () => <rect className="g-page" x="4" y="2" width="16" height="20" />;

export const FitCover = () => (
  <G>
    <Hills x={7} y={5} w={10} h={14} />
    <PageEdge />
  </G>
);
export const FitContain = () => (
  <G>
    <Hills x={7} y={8.5} w={10} h={7} />
    <PageEdge />
  </G>
);
export const FitFull = () => (
  <G>
    <Hills x={4} y={2} w={16} h={20} />
    <PageEdge />
  </G>
);
export const Across = () => (
  <G>
    <Hills x={3} y={7.5} w={18} h={9} />
    <path className="g-page" d="M1 5h22v14H1zM12 5v14" />
  </G>
);
export const Border = () => (
  <G>
    <PageEdge />
    <rect className="g-dash" x="7.5" y="5.5" width="9" height="13" />
  </G>
);
export const Poster = () => (
  <G>
    <Hills x={6} y={7} w={12} h={10} />
    <path className="g-page" d="M2 4h20v16H2z" />
    <path className="g-dash" d="M7 4v16M12 4v16M17 4v16M2 12h20" />
  </G>
);
const Sheet = ({ front, back }: { front?: boolean; back?: boolean }) => (
  <G>
    {/* A sheet with its lower right corner turned over, so both sides show. */}
    {back && <path className="g-photo" d="M11 19L22 8v11z" />}
    <path className="g-page" d="M2 5h20v3L11 19H2zM22 8v11H11" />
    {front && <path className="g-dash" d="M8.5 5v14M2 12h15" />}
    {back && <path className="g-dash" d="M17.5 19v-6M22 14.5h-6" />}
  </G>
);
export const FoldNone = () => <Sheet />;
export const FoldFront = () => <Sheet front />;
export const FoldBack = () => <Sheet back />;
export const FoldBoth = () => <Sheet front back />;
export const NumberOnPage = () => (
  <G>
    <Hills x={7} y={4.5} w={10} h={11} />
    <PageEdge />
    <path className="g-page" d="M15.5 17.5l1.5-.8v3.3" />
  </G>
);
export const NumberOnPhoto = () => (
  <G>
    <PageEdge />
    <Hills x={6} y={4} w={12} h={16} />
    <path className="g-over" d="M13.5 14.5l1.8-1v4.5" />
  </G>
);
export const NumberOff = () => (
  <G>
    <Hills x={7} y={4.5} w={10} h={11} />
    <PageEdge />
  </G>
);
/** Where the picture was, where it goes, and the way it moves. */
export const ShiftArrow = () => (
  <G>
    <rect className="g-dash" x="2.5" y="5" width="12" height="14" />
    <rect className="g-page" x="9.5" y="5" width="12" height="14" />
    <path className="g-page" d="M5.5 12h9m-3-3l3 3l-3 3" />
  </G>
);
/** Sheets folded inside each other: the inner ones stick out. */
export const Thickness = () => (
  <G>
    <path className="g-page" d="M17 4H7a8 8 0 0 0 0 16h10M19 7.5H8a4.5 4.5 0 0 0 0 9h11M21.5 11H9a1 1 0 0 0 0 2h12.5" />
  </G>
);
export const WordsBeside = () => (
  <G>
    <Hills x={7} y={4.5} w={10} h={9} />
    <PageEdge />
    <path className="g-page" d="M8 16.5h8M9.5 19h5" />
  </G>
);
export const WordsOver = () => (
  <G>
    <Hills x={4} y={2} w={16} h={20} />
    <PageEdge />
    <path className="g-over" d="M7.5 9.5h9M9 13h6" />
  </G>
);
export const WordsInGaps = () => (
  <G>
    <Hills x={6} y={4} w={6} h={7.5} />
    <Hills x={12.5} y={12.5} w={5.5} h={7.5} />
    <PageEdge />
    <path className="g-page" d="M14 6.5h3.5M14 9h2.5M6.5 14.5h3.5M6.5 17h2.5" />
  </G>
);
const Stroke = ({ d, className = 'g-page' }: { d: string; className?: string }) => (
  <G>
    <path className={className} d={d} />
  </G>
);
export const PenHighlighter = () => <Stroke className="g-thick" d="M3 15C8 9 13 17 21 9" />;
export const PenMarker = () => <Stroke className="g-pen" d="M4 15C8 8 14 18 20 9" />;
export const PenComic = () => (
  <G>
    <path className="g-thick" d="M4 15C8 8 14 18 20 9" />
    <path className="g-over" d="M4 15C8 8 14 18 20 9" />
  </G>
);
export const PenNegative = () => (
  <G>
    <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="8.5" className="g-page" />
  </G>
);
/** What the pen draws, by the pen itself. */
export function PenSample({ pen, size }: { pen: Pen; size: number }) {
  const points: Mark['points'] = Array.from({ length: 13 }, (_, i) => [0.1 + (i / 12) * 0.8, 0.5 - Math.sin((i / 12) * Math.PI * 2) * 0.1]);
  const mark: Mark = { kind: 'mark', id: '', pen, color: 'currentColor', size, points };
  const page = { w: 34, h: 26 };
  const pieces = pieceArt(mark, page);
  return (
    <svg className="pen-icon" viewBox="0 0 34 26" aria-hidden>
      {pieces.map((p, i) => (
        <path key={i} d={p.d} fill="currentColor" opacity={pen === 'shatter' ? 0.35 + ((i * 7) % 10) / 15 : 1} />
      ))}
      {pen !== 'melt' && <Lines paths={markArt(mark, page)} />}
    </svg>
  );
}
/** A line that turns out to be letters under a magnifier. */
export const WordLine = () => (
  <G>
    <path className="g-page" d="M1.5 17.5C4 13 5 12 7.5 11.5M17.5 9.5C20 9 21 7.5 22.5 5" />
    <circle className="g-page" cx="12.5" cy="10.5" r="5" />
    <path className="g-page" d="M16.2 14.2l4.3 4.8M10.4 9h4.2M12.5 9v4" />
  </G>
);
export const TinyWords = () => (
  <G>
    <PageEdge />
    <path className="g-page" d="M12.5 15h1.2M14.6 15h1.6M12.5 17h2.4" />
  </G>
);
export const RedFilm = () => (
  <G>
    <path className="g-page" d="M2 6h14v10H2z" />
    <path className="g-red" d="M9 9h13v11H9z" />
  </G>
);
const Flick = ({ children }: { children?: React.ReactNode }) => (
  <G>
    <PageEdge />
    {children}
  </G>
);
export const FlickOff = () => <Flick />;
export const FlickMoon = () => (
  <Flick>
    <path className="g-photo" d="M13.5 7a5 5 0 1 0 2.5 7.5A4.5 4.5 0 0 1 13.5 7z" />
  </Flick>
);
export const FlickFlower = () => (
  <Flick>
    <path className="g-page" d="M12 19v-7" />
    {[0, 1, 2, 3, 4].map((i) => (
      <circle key={i} className="g-photo" cx={12 + 2.6 * Math.sin((i * 2 * Math.PI) / 5)} cy={9 - 2.6 * Math.cos((i * 2 * Math.PI) / 5)} r="1.6" />
    ))}
  </Flick>
);
export const FlickBall = () => (
  <Flick>
    <path className="g-page" d="M7 18h10" />
    <path className="g-dash" d="M8 17q2-10 4-1q2-7 4-6" />
    <circle className="g-photo" cx="15.5" cy="8.5" r="2" />
  </Flick>
);
export const FlickEye = () => (
  <Flick>
    <path className="g-page" d="M7 12q5-6 10 0q-5 6-10 0z" />
    <circle className="g-photo" cx="12" cy="12" r="1.7" />
  </Flick>
);
