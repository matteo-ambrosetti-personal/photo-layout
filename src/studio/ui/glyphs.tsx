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
export const FoldFront = () => (
  <G>
    <path className="g-page" d="M2 5h20v14H2z" />
    <path className="g-dash" d="M8.7 5v14M15.3 5v14M2 12h20" />
  </G>
);
/** The sheet with a corner turned over, and the lines on the side underneath. */
export const FoldBack = () => (
  <G>
    <path className="g-photo" d="M10 19L22 7v12z" />
    <path className="g-page" d="M2 5h20v2L10 19H2zM22 7v12H10" />
    <path className="g-dash" d="M16 19v-6M22 14.5h-7" />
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
