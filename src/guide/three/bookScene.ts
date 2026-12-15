import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ImpositionPlan } from '../../export/imposition';
import type { Production } from '../../model/types';
import type { GuideStep } from '../steps';

/**
 * 3D model of the book for the guide. Every leaf is a thin box hinged at the
 * spine (x = 0): folding a folded sheet and turning a page are the same motion,
 * a rotation of the leaf around the spine. States (flat, folded, stacked,
 * bound, open) are interpolated for the step animations.
 */

export type PageImage = CanvasImageSource | null;

interface Leaf {
  mesh: THREE.Mesh;
  recto: number | null;
  verso: number | null;
  /** Which printed form (folded sheet / leaf) it belongs to. */
  form: number;
  /** For folded sheets: 0 = first half (turns when folding), 1 = second half. */
  half: 0 | 1;
  section: number;
  /** Fore-edge fold: the folded-under panel. */
  under?: THREE.Mesh;
}

interface LeafPose {
  theta: number;
  x: number;
  y: number;
  z: number;
  under: number; // fore-edge panel fold angle (0 flat beside, PI folded under)
  opacity: number;
}

export interface ViewParams {
  /** 0 = assembled, 1 = fully exploded. */
  explode: number;
  /** Spread to open the book at (0 = closed). */
  open: number;
}

const PAPER_EDGE = new THREE.Color('#ece8de');

export class BookScene {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  private leaves: Leaf[] = [];
  private extras = new THREE.Group();
  private sheets = new THREE.Group();
  private chain: THREE.Object3D[] = [];
  private zine: { group: THREE.Group; top: THREE.Object3D; slit: THREE.Mesh } | null = null;
  private W: number;
  private H: number;
  private t: number;
  private raf = 0;
  private stepAnim: { step: GuideStep; start: number; duration: number } | null = null;
  private onFrame: ((t: number) => void) | null = null;
  private table!: THREE.Mesh;
  private camGoal: { target: THREE.Vector3; position: THREE.Vector3; start: number } | null = null;
  private mode: 'none' | 'book' | 'step' = 'none';
  private fittedExplode = -1;
  structure: string;

  constructor(
    private canvas: HTMLCanvasElement,
    private plan: ImpositionPlan,
    private prod: Production,
    private pageImage: (page: number | null) => PageImage,
    private sheetImage: (sheetIndex: number, back: boolean) => PageImage,
  ) {
    this.structure = plan.technique.structure;
    const first = plan.forms[0]?.front.find((s) => s.kind === 'page');
    this.W = first?.w ?? 150;
    this.H = first?.h ?? 200;
    this.t = Math.max(0.35, prod.paper.caliperMm * 2);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color('#26262a');
    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 10000);
    const chainLength = plan.technique.structure === 'accordion' ? plan.pages * this.W * 0.55 : 0;
    const d = Math.max(this.W * 2.4, this.H * 1.8, plan.sheetW * 1.15, chainLength);
    this.camera.position.set(this.W * 0.1, d * 0.85, d * 0.95);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 0, 0);
    this.controls.enableDamping = true;
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#8a857a', 2.2));
    const sun = new THREE.DirectionalLight('#ffffff', 1.4);
    sun.position.set(-200, 500, 300);
    this.scene.add(sun);
    const table = (this.table = new THREE.Mesh(new THREE.PlaneGeometry(this.W * 8, this.H * 6), new THREE.MeshStandardMaterial({ color: '#3a3a40', roughness: 1 })));
    table.rotation.x = -Math.PI / 2;
    table.position.y = -2;
    this.scene.add(table);
    this.scene.add(this.extras);
    this.scene.add(this.sheets);
    this.build();
    this.resize();
    this.loop();
  }

  // ------------------------------------------------------------ materials

  private pageMaterial(page: number | null, mirror: boolean): THREE.Material {
    const img = page === null ? null : this.pageImage(page);
    const roughness = this.prod.paper.finish === 'gloss' ? 0.35 : this.prod.paper.finish === 'lustre' || this.prod.paper.finish === 'satin' ? 0.55 : 0.92;
    const color = new THREE.Color(this.prod.paper.tone);
    if (!img) return new THREE.MeshStandardMaterial({ color, roughness });
    const tex = new THREE.CanvasTexture(img as HTMLCanvasElement);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    if (mirror) {
      // seen from below after the leaf turns: rotate the picture so it reads upright
      tex.center.set(0.5, 0.5);
      tex.repeat.set(-1, -1);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    return new THREE.MeshStandardMaterial({ map: tex, roughness, transparent: true });
  }

  private leafMesh(recto: number | null, verso: number | null, w = this.W, depth = this.H): THREE.Mesh {
    const g = new THREE.BoxGeometry(w, this.t, depth);
    g.translate(w / 2, this.t / 2, 0);
    const edge = new THREE.MeshStandardMaterial({ color: PAPER_EDGE, roughness: 1, transparent: true });
    // BoxGeometry faces: +x, -x, +y, -y, +z, -z
    const mats = [edge, edge, this.pageMaterial(recto, false), this.pageMaterial(verso, true), edge, edge];
    return new THREE.Mesh(g, mats);
  }

  // ------------------------------------------------------------ model

  private build() {
    const p = this.plan;
    const s = this.structure;
    if (s === 'accordion' || s === 'flag') {
      this.buildChain();
      this.buildSheets();
      return;
    }
    // Reading leaves with their physical grouping
    if (s === 'folio-sections') {
      const sections = p.sections.length ? p.sections : [p.forms.map((f) => f.id)];
      sections.forEach((ids, si) => {
        const first: Leaf[] = [];
        const second: Leaf[] = [];
        ids.forEach((id) => {
          const f = p.forms[id];
          const [fl, fr] = f.front.map((x) => x.page);
          const [bl, br] = (f.back ?? []).map((x) => x.page);
          first.push({ mesh: this.leafMesh(fr, bl), recto: fr, verso: bl, form: id, half: 0, section: si });
          second.unshift({ mesh: this.leafMesh(br, fl), recto: br, verso: fl, form: id, half: 1, section: si });
        });
        this.leaves.push(...first, ...second);
      });
    } else if (s === 'spread-sheets') {
      p.forms.forEach((f, i) => {
        const [a, b] = f.front.map((x) => x.page);
        this.leaves.push({ mesh: this.leafMesh(null, a), recto: null, verso: a, form: i, half: 0, section: i });
        this.leaves.push({ mesh: this.leafMesh(b, null), recto: b, verso: null, form: i, half: 1, section: i });
      });
    } else if (s === 'fore-edge-fold') {
      p.forms.forEach((f, i) => {
        const [a, b] = f.front.map((x) => x.page);
        const mesh = this.leafMesh(a, null);
        const under = this.leafMesh(b, null);
        under.position.x = this.W; // hinge at the fore-edge
        mesh.add(under);
        this.leaves.push({ mesh, recto: a, verso: b, form: i, half: 0, section: i, under });
      });
    } else {
      // single leaves, mounted leaves, zines and the lab book: read as leaves of consecutive pages
      const n = Math.max(1, Math.ceil(p.pages / 2));
      for (let j = 1; j <= n; j++) this.leaves.push({ mesh: this.leafMesh(pg(2 * j - 1, p.pages), pg(2 * j, p.pages)), recto: pg(2 * j - 1, p.pages), verso: pg(2 * j, p.pages), form: j - 1, half: 0, section: 0 });
    }
    for (const l of this.leaves) this.scene.add(l.mesh);
    this.buildSheets();
    this.buildExtras();
    if (s === 'zine-grid') this.buildZineSheet();
  }

  /** One-sheet zines: the printed sheet as two halves hinged at the middle line. */
  private buildZineSheet() {
    const img = this.sheetImage(0, false);
    const SW = this.plan.sheetW;
    const SH = this.plan.sheetH;
    const half = (top: boolean) => {
      const g = new THREE.BoxGeometry(SW, 0.3, SH / 2);
      g.translate(0, 0.15, top ? -SH / 4 : SH / 4);
      let mat: THREE.Material = new THREE.MeshStandardMaterial({ color: this.prod.paper.tone, transparent: true });
      if (img) {
        const tex = new THREE.CanvasTexture(img as HTMLCanvasElement);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.repeat.set(1, 0.5);
        tex.offset.set(0, top ? 0.5 : 0);
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, transparent: true });
      }
      const edge = new THREE.MeshStandardMaterial({ color: PAPER_EDGE, transparent: true });
      return new THREE.Mesh(g, [edge, edge, mat, edge, edge, edge]);
    };
    const group = new THREE.Group();
    const topHinge = new THREE.Object3D();
    topHinge.add(half(true));
    group.add(topHinge, half(false));
    const slitLen = this.plan.technique.id === 'mini-zine-8' ? SW / 2 : SH / 2;
    const slit = new THREE.Mesh(new THREE.BoxGeometry(this.plan.technique.id === 'mini-zine-8' ? slitLen : 1.6, 0.6, this.plan.technique.id === 'mini-zine-8' ? 1.6 : slitLen), new THREE.MeshStandardMaterial({ color: '#d0453a' }));
    slit.position.set(0, 0.6, this.plan.technique.id === 'mini-zine-8' ? 0 : SH / 4);
    group.add(slit);
    group.visible = false;
    this.scene.add(group);
    this.zine = { group, top: topHinge, slit };
  }

  private animateZine(step: GuideStep, t: number): boolean {
    if (!this.zine) return false;
    const z = this.zine;
    const k = step.kind;
    if (k !== 'fold' && k !== 'accordion' && k !== 'slit' && k !== 'collapse') return false;
    for (const l of this.leaves) l.mesh.visible = k === 'collapse';
    z.group.visible = true;
    z.slit.visible = k === 'slit' || k === 'collapse';
    z.slit.scale.set(k === 'slit' ? Math.max(0.01, t) : 1, 1, k === 'slit' ? Math.max(0.01, t) : 1);
    if (k === 'fold' || k === 'accordion') z.top.rotation.x = -Math.PI * 0.98 * t;
    if (k === 'slit') z.top.rotation.x = 0;
    // the half folds behind: lift the sheet so it does not pass through the table
    z.group.position.y = k === 'fold' || k === 'accordion' ? (this.plan.sheetH / 2) * Math.abs(Math.sin(z.top.rotation.x)) + 1 : 0;
    if (k === 'collapse') {
      z.top.rotation.x = -Math.PI * 0.98;
      z.group.scale.setScalar(Math.max(0.01, 1 - t));
      this.apply(this.bookPoses({ explode: 0, open: 0 }).map((p) => ({ ...p, opacity: t })));
    } else z.group.scale.setScalar(1);
    return true;
  }

  /** Accordion and flag-book spine: a chain of panels hinged at their edges. */
  private buildChain() {
    const pages = this.plan.forms.filter((f) => f.kind === 'strip').flatMap((f) => f.front.filter((x) => x.kind === 'page').map((x) => x.page));
    const backs = this.plan.forms.filter((f) => f.kind === 'strip').flatMap((f) => [...(f.back ?? [])].filter((x) => x.kind === 'page').reverse().map((x) => x.page));
    const n = this.structure === 'flag' ? Math.max(4, Math.ceil(this.plan.forms.filter((f) => f.kind === 'card').length / 3) * 2 + 1) : Math.max(1, pages.length);
    const w = this.structure === 'flag' ? Math.max(15, Math.min(30, this.W * 0.3)) : this.W;
    let parent: THREE.Object3D = this.scene;
    for (let i = 0; i < n; i++) {
      const hinge = new THREE.Object3D();
      if (i > 0) hinge.position.x = w;
      const m = this.structure === 'flag' ? this.leafMesh(null, null, w, 3 * this.H + 24) : this.leafMesh(pages[i] ?? null, backs[i] ?? null, w);
      hinge.add(m);
      parent.add(hinge);
      this.chain.push(hinge);
      parent = hinge;
    }
    if (this.structure === 'flag') {
      const cards = this.plan.forms.filter((f) => f.kind === 'card');
      cards.forEach((c, i) => {
        const col = Math.floor(i / 3);
        const row = i % 3;
        const hinge = this.chain[Math.min(this.chain.length - 1, col * 2 + 1)];
        const flag = this.leafMesh(c.front[0].page, null, this.W * 0.8);
        // top and bottom rows face one way, the middle row the other
        flag.position.set(0, this.t, (row - 1) * (this.H + 6));
        flag.rotation.z = row === 1 ? Math.PI - 0.25 : 0.25;
        flag.userData.flag = true;
        hinge.add(flag);
      });
    }
  }

  private buildSheets() {
    // flat printed sheets for the "print" and "cut" steps
    this.plan.sheets.slice(0, 6).forEach((sh, i) => {
      const img = this.sheetImage(sh.index, false);
      const g = new THREE.BoxGeometry(this.plan.sheetW, 0.3, this.plan.sheetH);
      const mat = img ? new THREE.MeshStandardMaterial({ map: Object.assign(new THREE.CanvasTexture(img as HTMLCanvasElement), { colorSpace: THREE.SRGBColorSpace }), roughness: 0.9, transparent: true }) : new THREE.MeshStandardMaterial({ color: this.prod.paper.tone, transparent: true });
      const edge = new THREE.MeshStandardMaterial({ color: PAPER_EDGE, transparent: true });
      const m = new THREE.Mesh(g, [edge, edge, mat, edge, edge, edge]);
      m.userData.index = i;
      this.sheets.add(m);
    });
    this.sheets.visible = false;
  }

  private buildExtras() {
    const t = this.plan.technique;
    const dark = new THREE.MeshStandardMaterial({ color: '#2b2a28' });
    const n = Math.max(2, this.prod.sewingStations);
    const holes = new THREE.Group();
    holes.name = 'holes';
    const edgeHoles = t.holes === 'edge';
    const xHole = edgeHoles ? Math.min(12, (this.prod.bindingMarginMm ?? t.bindingMarginMm) * 0.6) : 0.5;
    for (let i = 0; i < (t.id === 'coil' ? 18 : n); i++) {
      const z = -this.H / 2 + (t.id === 'coil' ? 6 + (i * (this.H - 12)) / 17 : 15 + (i * (this.H - 30)) / (n - 1));
      const c = new THREE.Mesh(new THREE.CylinderGeometry(t.id === 'coil' ? 1.8 : 0.9, t.id === 'coil' ? 1.8 : 0.9, 40, 10), dark);
      c.position.set(xHole, 10, z);
      holes.add(c);
    }
    holes.visible = false;
    this.extras.add(holes);

    // thread / staples / posts / coil / glue / cover / weight / knife
    const stack = this.stackHeight();
    const threadPts: THREE.Vector3[] = [];
    holes.children.forEach((h, i) => {
      const z = h.position.z;
      threadPts.push(new THREE.Vector3(xHole, stack + 0.8, z));
      threadPts.push(new THREE.Vector3(xHole + (i % 2 ? -6 : 6), stack / 2, z + 4));
    });
    if (threadPts.length > 1) {
      const thread = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(threadPts), threadPts.length * 12, 0.6, 6), new THREE.MeshStandardMaterial({ color: '#c8452f' }));
      thread.name = 'thread';
      thread.visible = false;
      this.extras.add(thread);
    }
    const staples = new THREE.Group();
    staples.name = 'staples';
    for (const f of [-0.25, 0.25]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 14), new THREE.MeshStandardMaterial({ color: '#9aa0a6', metalness: 0.8, roughness: 0.3 }));
      s.position.set(0.5, stack + 0.6, f * this.H);
      staples.add(s);
    }
    staples.visible = false;
    this.extras.add(staples);
    const posts = new THREE.Group();
    posts.name = 'posts';
    for (const f of [-0.3, 0.3]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, stack + 6, 16), new THREE.MeshStandardMaterial({ color: '#b8a47a', metalness: 0.7, roughness: 0.35 }));
      s.position.set(xHole, stack / 2, f * this.H);
      posts.add(s);
    }
    posts.visible = false;
    this.extras.add(posts);
    const coilPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 18 * 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      coilPts.push(new THREE.Vector3(xHole - 4 + Math.cos(a) * 6, stack / 2 + Math.sin(a) * Math.max(6, stack / 2 + 3), -this.H / 2 + 6 + (i / (18 * 24)) * (this.H - 12)));
    }
    const coil = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 600, 0.7, 6), new THREE.MeshStandardMaterial({ color: '#333', metalness: 0.5 }));
    coil.name = 'coil';
    coil.visible = false;
    this.extras.add(coil);
    const glueMat = new THREE.MeshStandardMaterial({ color: '#e8b23a', transparent: true, opacity: 0.75 });
    const glue = new THREE.Group();
    glue.name = 'glue';
    const gs = new THREE.Mesh(new THREE.BoxGeometry(6, stack + 1, this.H), glueMat);
    gs.position.set(3, stack / 2, 0);
    glue.add(gs);
    if (this.structure === 'spread-sheets') {
      const ge = gs.clone();
      ge.position.x = this.W - 3;
      glue.add(ge);
    }
    glue.visible = false;
    this.extras.add(glue);
    const coverMat = new THREE.MeshStandardMaterial({ color: '#7d6a4f', roughness: 0.8 });
    const cover = new THREE.Group();
    cover.name = 'cover';
    const board = (y: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(this.W + 4, 2, this.H + 4), coverMat);
      b.position.set((this.W + 4) / 2, y, 0);
      return b;
    };
    cover.add(board(-2.2), board(stack + 1.2));
    const spine = new THREE.Mesh(new THREE.BoxGeometry(2, stack + 4.4, this.H + 4), coverMat);
    spine.position.set(-1, stack / 2, 0);
    cover.add(spine);
    cover.visible = false;
    this.extras.add(cover);
    const weight = new THREE.Mesh(new THREE.BoxGeometry(this.W * 0.7, 30, this.H * 0.6), new THREE.MeshStandardMaterial({ color: '#55534e', metalness: 0.3 }));
    weight.name = 'weight';
    weight.visible = false;
    this.extras.add(weight);
    const knife = new THREE.Mesh(new THREE.BoxGeometry(0.6, 40, 18), new THREE.MeshStandardMaterial({ color: '#c9cdd2', metalness: 0.9, roughness: 0.2 }));
    knife.name = 'knife';
    knife.visible = false;
    this.extras.add(knife);
    const folder = new THREE.Mesh(new THREE.CapsuleGeometry(4, 50, 4, 8), new THREE.MeshStandardMaterial({ color: '#d9cdb0' }));
    folder.rotation.x = Math.PI / 2;
    folder.name = 'folder';
    folder.visible = false;
    this.extras.add(folder);
  }

  private stackHeight(): number {
    return this.leaves.length * this.t;
  }

  // ------------------------------------------------------------ poses

  /** Assembled or exploded book, opened at a spread. */
  bookPoses(view: ViewParams): LeafPose[] {
    const n = this.leaves.length;
    const turned = this.turnedCount(view.open);
    const gapSection = 40 * view.explode;
    const gapLeaf = 9 * view.explode;
    return this.leaves.map((l, i) => {
      const isTurned = i < turned;
      // stack heights on both sides
      const yRight = (n - 1 - i) * (this.t + gapLeaf) + (this.leaves.length ? (this.leaves[n - 1].section - l.section) * gapSection : 0);
      const yLeft = i * (this.t + gapLeaf) + l.section * gapSection;
      // exploded folded sheets open slightly into a V
      let theta = isTurned ? Math.PI : 0;
      if (view.explode > 0 && !isTurned && (this.structure === 'folio-sections' || this.structure === 'spread-sheets') && l.half === 0) theta = 0.55 * view.explode;
      return { theta, x: 0, y: isTurned ? yLeft : yRight, z: 0, under: Math.PI, opacity: 1 };
    });
  }

  private turnedCount(open: number): number {
    if (open <= 0) return 0;
    if (this.structure === 'spread-sheets') return Math.min(this.leaves.length, 2 * open - 1);
    return Math.min(this.leaves.length, open);
  }

  /** Flat forms laid out on the table (before folding), inside facing up for folded sheets. */
  private flatPoses(): LeafPose[] {
    const n = this.plan.forms.length;
    const perRow = Math.max(1, Math.ceil(Math.sqrt(n)));
    const pairs = this.structure === 'folio-sections' || this.structure === 'spread-sheets' || this.structure === 'fore-edge-fold';
    const spacingX = pairs ? 2 * this.W + 14 : this.W + 12;
    const spacingZ = this.H + 14;
    return this.leaves.map((l) => {
      const k = l.form;
      const col = k % perRow;
      const row = Math.floor(k / perRow);
      const cx = (col - (perRow - 1) / 2) * spacingX;
      const cz = (row - (Math.ceil(n / perRow) - 1) / 2) * spacingZ;
      const folded = this.structure === 'folio-sections' || this.structure === 'spread-sheets';
      const x = folded ? cx : this.structure === 'fore-edge-fold' ? cx - this.W : cx - this.W / 2;
      return { theta: folded && l.half === 0 ? Math.PI : 0, x, y: 0, z: cz, under: 0, opacity: 1 };
    });
  }

  /** Folded sheets, still separate. */
  private foldedPoses(): LeafPose[] {
    return this.flatPoses().map((p, i) => ({ ...p, theta: 0, under: Math.PI, y: this.leaves[i].half === 0 ? this.t : 0 }));
  }

  private apply(poses: LeafPose[]) {
    this.leaves.forEach((l, i) => {
      const p = poses[i];
      l.mesh.position.set(p.x, p.y, p.z);
      l.mesh.rotation.set(0, 0, p.theta);
      if (l.under) l.under.rotation.z = p.under;
      const mats = l.mesh.material as THREE.Material[];
      for (const m of mats) m.opacity = p.opacity;
    });
  }

  private lerpPoses(a: LeafPose[], b: LeafPose[], t: number): LeafPose[] {
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    return a.map((p, i) => ({
      theta: p.theta + (b[i].theta - p.theta) * e,
      x: p.x + (b[i].x - p.x) * e,
      // lift leaves while they swing over, so they do not pass through each other
      y: p.y + (b[i].y - p.y) * e + Math.sin(Math.PI * e) * (Math.abs(b[i].theta - p.theta) > 0.5 ? 6 + i * 0.4 : 0),
      z: p.z + (b[i].z - p.z) * e,
      under: p.under + (b[i].under - p.under) * e,
      opacity: p.opacity + (b[i].opacity - p.opacity) * e,
    }));
  }

  private chainFold(amount: number, open = 0) {
    // amount 0 = flat strip, 1 = closed zigzag; open > 0 stands it up like a display
    const max = Math.PI * 0.97;
    const w = this.structure === 'flag' ? Math.max(15, Math.min(30, this.W * 0.3)) : this.W;
    const effective = 1 - Math.min(1, amount * (1 - open * 0.65));
    this.chain.forEach((h, i) => {
      if (i === 0) {
        h.position.set(-(this.chain.length * w * Math.max(0.12, effective)) / 2, 0, 0);
        h.rotation.z = 0;
        return;
      }
      const sign = i % 2 ? 1 : -1;
      h.rotation.z = sign * max * amount * (1 - open * 0.65);
    });
  }

  // ------------------------------------------------------------ public views

  showBook(view: ViewParams) {
    this.stepAnim = null;
    this.sheets.visible = false;
    if (this.zine) this.zine.group.visible = false;
    for (const l of this.leaves) l.mesh.visible = true;
    this.hideExtras();
    const pose = (v: ViewParams) => {
      if (this.chain.length) {
        this.chain[0].visible = true;
        this.setChainOpacity(1);
        this.chain.forEach((h) => h.children.forEach((c) => c.userData.flag && (c.visible = true)));
        this.chainFold(1 - Math.max(v.explode, v.open > 0 ? 0.7 : 0), v.open > 0 ? 1 : 0);
      } else this.apply(this.bookPoses(v));
    };
    if (this.mode !== 'book' || Math.abs(view.explode - this.fittedExplode) > 0.25) {
      // frame the book closed and open at this explode level, so turning pages keeps the camera still;
      // larger explode changes reframe smoothly
      const most = Math.max(1, Math.ceil(this.plan.pages / 2));
      this.fit([0, Math.min(2, most)].map((open) => () => pose({ explode: view.explode, open })), this.mode !== 'none');
      this.fittedExplode = view.explode;
      this.mode = 'book';
    }
    pose(view);
  }

  private setChainOpacity(o: number) {
    this.chain[0]?.traverse((c) => {
      if (c instanceof THREE.Mesh) for (const m of c.material as THREE.Material[]) m.opacity = o;
    });
  }

  /** Box of everything visible except the table. */
  private visibleBox(): THREE.Box3 {
    const box = new THREE.Box3();
    this.scene.updateMatrixWorld(true);
    const visit = (o: THREE.Object3D) => {
      if (!o.visible || o === this.table) return;
      const mats = o instanceof THREE.Mesh ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      if (o instanceof THREE.Mesh && mats.some((m) => m.opacity > 0.3)) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box.union(o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld));
      }
      o.children.forEach(visit);
    };
    visit(this.scene);
    return box;
  }

  /**
   * Points the camera at everything the given states show, keeping the current
   * viewing direction (the user may have orbited) and moving smoothly.
   */
  private fit(states: (() => void)[], smooth: boolean) {
    const box = new THREE.Box3();
    for (const st of states) {
      st();
      box.union(this.visibleBox());
    }
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const radius = Math.max(20, Math.hypot(size.x, size.z, size.y) / 2);
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const dist = (radius / Math.sin(Math.min(vFov, hFov) / 2)) * 0.92;
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const goal = { target: centre, position: centre.clone().add(dir.multiplyScalar(dist)), start: performance.now() };
    if (smooth) this.camGoal = goal;
    else {
      this.controls.target.copy(goal.target);
      this.camera.position.copy(goal.position);
      this.camGoal = null;
    }
  }

  private hideExtras() {
    for (const c of this.extras.children) c.visible = false;
  }

  private extra(name: string): THREE.Object3D {
    return this.extras.getObjectByName(name)!;
  }

  /** Starts the animation of one step (loops). */
  playStep(step: GuideStep, onFrame?: (t: number) => void) {
    this.fit([0, 0.5, 1].map((t) => () => this.animateStep(step, t)), this.mode !== 'none');
    this.mode = 'step';
    this.stepAnim = { step, start: performance.now(), duration: 3200 };
    this.onFrame = onFrame ?? null;
  }

  private animateStep(step: GuideStep, t: number) {
    const k = step.kind;
    this.hideExtras();
    this.sheets.visible = false;
    if (this.zine) this.zine.group.visible = false;
    for (const l of this.leaves) l.mesh.visible = true;
    if (this.animateZine(step, t)) return;
    const assembled = this.chain.length ? null : this.bookPoses({ explode: 0, open: 0 });
    const stacked = this.chain.length ? null : this.bookPoses({ explode: 0.25, open: 0 });
    if (this.chain.length) {
      const amount = k === 'print' || k === 'test' || k === 'cut' || k === 'score' ? 0 : k === 'accordion' ? t : 1;
      this.chainFold(amount, k === 'press' || k === 'flags' || (k === 'cover' && this.structure === 'flag') ? Math.min(1, t * 1.5) : 0);
      const flagsOn = k === 'flags' ? t > 0.3 : k === 'cover' || k === 'press';
      this.chain.forEach((h) => h.children.forEach((c) => c.userData.flag && (c.visible = flagsOn)));
      this.chain[0].visible = k !== 'print' && k !== 'test';
      this.setChainOpacity(k === 'cut' ? Math.min(1, t * 1.6) : 1);
      if (k === 'print' || k === 'test') this.showSheets(t, false);
      if (k === 'cut') this.showSheets(1 - t, true);
      return;
    }
    switch (k) {
      case 'print':
      case 'test':
        this.leaves.forEach((l) => (l.mesh.visible = false));
        this.showSheets(t, false);
        return;
      case 'cut':
        this.showSheets(1 - t, true);
        this.apply(this.flatPoses().map((p) => ({ ...p, opacity: Math.min(1, t * 1.6) })));
        return;
      case 'score': {
        this.apply(this.flatPoses());
        const f = this.extra('folder');
        f.visible = true;
        const first = this.flatPoses()[0];
        f.position.set(first.x, 4, first.z - this.H / 2 + this.H * t);
        return;
      }
      case 'fold':
      case 'slit':
        this.apply(this.lerpPoses(this.flatPoses(), this.foldedPoses(), t));
        return;
      case 'collapse':
        this.apply(this.lerpPoses(this.foldedPoses(), assembled!, t));
        return;
      case 'nest':
      case 'stack':
      case 'mount':
        this.apply(this.lerpPoses(this.foldedPoses(), stacked!, t));
        return;
      case 'punch': {
        this.apply(stacked!.map((p) => ({ ...p, theta: 0 })));
        const holes = this.extra('holes');
        holes.visible = true;
        holes.children.forEach((c, i) => (c.visible = i / holes.children.length <= t));
        return;
      }
      case 'sew':
      case 'staple':
      case 'screw':
      case 'coil':
      case 'glue-spine':
      case 'glue-sheets': {
        this.apply(this.lerpPoses(stacked!.map((p) => ({ ...p, theta: 0 })), assembled!, Math.min(1, t * 1.4)));
        const name = k === 'sew' ? 'thread' : k === 'staple' ? 'staples' : k === 'screw' ? 'posts' : k === 'coil' ? 'coil' : 'glue';
        const o = this.extras.getObjectByName(name);
        if (o) {
          o.visible = true;
          if (o instanceof THREE.Mesh && o.geometry instanceof THREE.TubeGeometry) o.geometry.setDrawRange(0, Math.floor(o.geometry.index!.count * Math.min(1, t * 1.2)));
          else o.position.y = (1 - Math.min(1, t * 1.5)) * 40;
        }
        return;
      }
      case 'cover': {
        this.apply(assembled!);
        const c = this.extra('cover');
        c.visible = true;
        c.position.y = (1 - t) * 60;
        this.keepBinding();
        return;
      }
      case 'trim': {
        const sticking = assembled!.map((p, i) => ({ ...p, x: this.structure === 'folio-sections' ? Math.min(i, this.leaves.length - 1 - i) * 0.4 * (1 - t) : 0 }));
        this.apply(sticking);
        const kn = this.extra('knife');
        kn.visible = true;
        kn.position.set(this.W + 0.5, 10, -this.H / 2 + this.H * t);
        this.keepBinding();
        return;
      }
      case 'press': {
        const open = t > 0.6 ? Math.min(1, (t - 0.6) / 0.4) : 0;
        this.apply(this.lerpPoses(assembled!, this.bookPoses({ explode: 0, open: Math.max(1, Math.round(this.leaves.length / 2)) }), open));
        const w = this.extra('weight');
        w.visible = t < 0.6;
        w.position.set(this.W / 2, this.stackHeight() + 15 + Math.abs(Math.sin(t * Math.PI * 1.6)) * 20, 0);
        this.keepBinding();
        return;
      }
    }
  }

  /** Keep the chosen binding visible after it has been made. */
  private keepBinding() {
    const id = this.plan.technique.id;
    const v = this.prod.variant;
    const name = id === 'saddle' && v === 'staples' ? 'staples' : id === 'coil' ? 'coil' : id === 'screw-post' || v === 'posts' ? 'posts' : id === 'glue' || id === 'drum-leaf' || v === 'glue' ? 'glue' : id === 'zine-16-minibook' ? 'staples' : this.structure === 'folio-sections' || id === 'stab' || id === 'japanese-fold' ? 'thread' : null;
    if (!name) return;
    const o = this.extras.getObjectByName(name);
    if (o) {
      o.visible = true;
      o.position.y = 0;
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.TubeGeometry) o.geometry.setDrawRange(0, Infinity);
    }
  }

  private showSheets(t: number, cutting: boolean) {
    this.sheets.visible = true;
    const n = this.sheets.children.length;
    this.sheets.children.forEach((m, i) => {
      const mesh = m as THREE.Mesh;
      const appear = Math.max(0, Math.min(1, t * n - i * 0.6));
      // a pile of printed sheets, each dropping onto the previous one
      mesh.position.set(i * 6, cutting ? i * 0.4 : i * 0.4 + (1 - appear) * 140, i * 6);
      for (const mat of mesh.material as THREE.Material[]) mat.opacity = cutting ? Math.max(0, t) : appear;
    });
  }

  // ------------------------------------------------------------ loop

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    if (this.stepAnim) {
      const el = (performance.now() - this.stepAnim.start) / this.stepAnim.duration;
      const t = Math.min(1, el % 1.35);
      this.animateStep(this.stepAnim.step, t);
      this.onFrame?.(t);
    }
    if (this.camGoal) {
      const k = Math.min(1, (performance.now() - this.camGoal.start) / 700);
      this.controls.target.lerp(this.camGoal.target, 0.15);
      this.camera.position.lerp(this.camGoal.position, 0.15);
      if (k >= 1) {
        this.controls.target.copy(this.camGoal.target);
        this.camera.position.copy(this.camGoal.position);
        this.camGoal = null;
      }
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  resize() {
    const w = this.canvas.clientWidth || 640;
    const h = this.canvas.clientHeight || 420;
    if (w < 2 || h < 2) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.controls.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          (m as THREE.MeshStandardMaterial).map?.dispose();
          m.dispose();
        }
      }
    });
    this.renderer.dispose();
  }
}

function pg(n: number, total: number): number | null {
  return n >= 1 && n <= total ? n : null;
}
