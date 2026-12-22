import {
  BufferAttribute, BufferGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Group, HemisphereLight,
  Matrix4, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShadowMaterial, SRGBColorSpace, Vector3, Vector4, WebGLRenderer, type Texture,
} from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { SheetPicture } from './export';
import { Folding, smooth, type Creases, type FoldPlan, type Move, type P3, type Panel } from './folding';
import type { PaperSort, PrintSheet, SheetLine, Size } from './types';

/** Everything the scene has to know about a book. */
export interface FoldModel {
  plan: FoldPlan;
  sheet: Size;
  /** The printed sheets, to find the cover and the cuts. */
  made: PrintSheet[];
  creases: Creases | null;
  mm: number;
  sort: PaperSort;
}

/** How each sort of paper takes the light. */
const SHINE: Record<PaperSort, { roughness: number }> = { plain: { roughness: 0.95 }, photo: { roughness: 0.38 }, art: { roughness: 1 } };
const ACCENT = '#0aa5b5';
/** Points along a rounded fold. */
const ROUND = 12;
const V = 24;

interface Leaf {
  panel: Panel;
  geometry: BufferGeometry;
  xs: number[];
  ys: number[];
}

/** Where the paper is trimmed, in the shut book. */
interface Trim {
  step: number;
  open: { at: number; keep: 1 | -1 } | null;
  top: number | null;
}

/** Draws the folding of a book. It only draws when something changes. */
export class FoldStage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(V, 1, 40, 8000);
  private book = new Group();
  private light = new DirectionalLight('#ffffff', 2.1);
  private table = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.22 }));
  private marks = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ color: ACCENT, linewidth: 3 }));
  private blade = new Group();
  private staples: Mesh[] = [];
  private staplesAt: { panel: Panel; x: number; y: number; off: number }[] = [];
  private leaves: Leaf[] = [];
  private materials: { front: MeshStandardMaterial; back: MeshStandardMaterial }[] = [];
  private edge = new MeshStandardMaterial({ roughness: 1, side: DoubleSide, vertexColors: true });
  private textures: { front: Texture; lined: Texture; back: Texture | null }[] = [];
  private uTrim = { open: { value: new Vector4(0, 0, 0, 0) }, top: { value: new Vector4(0, 0, 0, 0) } };
  private trim: Trim | null = null;
  private model!: FoldModel;
  private folding!: Folding;
  private facing = new Quaternion();
  private where = { step: 0, t: 0 };
  private frame = 0;
  private aim = { theta: -0.35, phi: 0.35, zoom: 1 };
  private view = { theta: -0.35, phi: 0.35, zoom: 1, centre: new Vector3(), radius: 0 };
  private spineView = false;
  private turned = false;
  private last = 0;
  private watcher: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    this.light.shadow.normalBias = 0.35;
    this.light.shadow.radius = 5;
    this.table.receiveShadow = true;
    const steel = new MeshStandardMaterial({ color: '#9aa1a5', roughness: 0.35, metalness: 0.7 });
    const tip = new Mesh(new ConeGeometry(2.4, 16, 4), steel);
    tip.rotation.x = -Math.PI / 2;
    tip.position.z = 8;
    const grip = new Mesh(new CylinderGeometry(3.4, 3.4, 60, 20), new MeshStandardMaterial({ color: ACCENT, roughness: 0.6 }));
    grip.rotation.x = Math.PI / 2;
    grip.position.z = 46;
    this.blade.add(tip, grip);
    this.blade.traverse((o) => (o.castShadow = true));
    this.blade.rotation.set(-0.5, 0.5, 0);
    for (let i = 0; i < 4; i++) {
      const wire = new Mesh(new CylinderGeometry(0.32, 0.32, 1, 10), steel);
      wire.castShadow = true;
      this.staples.push(wire);
    }
    this.book.add(this.marks, this.blade, ...this.staples);
    this.scene.add(this.book, this.table, new HemisphereLight('#ffffff', '#d8d4cc', 1.75), this.light, this.light.target);
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas.parentElement!);
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    this.resize();
  }

  setModel(model: FoldModel): void {
    this.model = model;
    const { plan, sheet, made, mm, sort } = model;
    this.folding = new Folding(plan, sheet, made.length, mm, sort, model.creases);
    for (const l of this.leaves) l.geometry.dispose();
    for (const m of [...this.book.children]) if (m instanceof Mesh && m.userData.leaf) this.book.remove(m);
    for (const m of this.materials) [m.front, m.back].forEach((x) => x.dispose());
    this.materials = made.map(() => ({ front: this.paper(sort), back: this.paper(sort) }));
    this.trimmed(this.edge);
    this.leaves = this.folding.panels().map((panel) => this.leaf(panel));
    this.findCover();
    this.findStaples();
    this.findTrim();
    // The last pictures stay on until the new ones are drawn.
    if (this.textures.length === made.length) this.dress();
    else this.setPictures(null);
    this.view.radius = 0;
    this.show(this.where);
  }

  /** The sheets as printed. Without them the paper is white. */
  setPictures(pictures: SheetPicture[] | null): void {
    const make = (c: OffscreenCanvas) => {
      const t = new CanvasTexture(c);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      return t;
    };
    for (const t of this.textures) [t.front, t.lined, t.back].forEach((x) => x?.dispose());
    this.textures = (pictures ?? []).map((p) => ({ front: make(p.front), lined: make(p.lined), back: p.back && make(p.back) }));
    this.dress();
    this.redraw();
  }

  /** Lines are printed on the model while there is something to fold along them. */
  private dress() {
    const lined = this.where.step < this.model.plan.steps.length - 1;
    this.materials.forEach((m, i) => {
      const t = this.textures[i];
      const [front, back] = [t ? (lined ? t.lined : t.front) : null, t?.back ?? null];
      for (const [mat, map] of [[m.front, front], [m.back, back]] as const) {
        if (mat.map === map) continue;
        if (!mat.map !== !map) mat.needsUpdate = true;
        mat.map = map;
      }
    });
  }

  show(where: { step: number; t: number }): void {
    const before = this.where.step;
    this.where = where;
    const move = this.moveNow();
    if (before !== where.step || this.view.radius === 0) {
      this.turned = false;
      this.dress();
    }
    if (!this.turned && !this.spineView) {
      const above = move?.kind === 'push' || move?.kind === 'wrap';
      this.aim = above ? { theta: -0.25, phi: 0.95, zoom: 1 } : move?.kind === 'staple' ? { theta: 0.3, phi: 0.4, zoom: 1 } : move?.kind === 'rest' ? { theta: -0.5, phi: 0.42, zoom: 1 } : { theta: -0.35, phi: 0.35, zoom: 1 };
    }
    this.pose();
    this.redraw();
  }

  /** Looks at the spine from above, close enough to see the paper's edges. */
  look(spine: boolean): void {
    this.spineView = spine;
    this.turned = false;
    if (spine) this.aim = { theta: -0.12, phi: 1.2, zoom: 1 };
    this.show(this.where);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.watcher.disconnect();
    for (const l of this.leaves) l.geometry.dispose();
    for (const t of this.textures) [t.front, t.lined, t.back].forEach((x) => x?.dispose());
    this.renderer.dispose();
  }

  private paper(sort: PaperSort) {
    return this.trimmed(new MeshStandardMaterial({ ...SHINE[sort], side: DoubleSide }));
  }

  /** Leaves out what has been trimmed off, by where it was in the shut book. */
  private trimmed(m: MeshStandardMaterial) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uOpen = this.uTrim.open;
      shader.uniforms.uTop = this.uTrim.top;
      shader.vertexShader = `attribute vec3 shut;\nvarying vec3 vShut;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShut = shut;');
      // x: where, y: which side goes, z: how far along the edge the knife has come, w: whether there is a cut.
      shader.fragmentShader = `uniform vec4 uOpen;\nuniform vec4 uTop;\nvarying vec3 vShut;\n${shader.fragmentShader}`.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (uOpen.w > .5 && (vShut.x - uOpen.x) * uOpen.y > 0. && vShut.y < uOpen.z) discard;\nif (uTop.w > .5 && vShut.y < uTop.x && vShut.x < uTop.z) discard;',
      );
    };
    return m;
  }

  private moveNow = (): Move | undefined => {
    const mine = this.folding.moves.filter((m) => m.step === this.where.step);
    return mine[Math.min(mine.length - 1, Math.floor(this.where.t * mine.length))]?.move;
  };

  /** A panel as a thin slab, with more points where it bends. */
  private leaf(panel: Panel): Leaf {
    const { plan, sheet, mm, made } = this.model;
    const b = this.folding.box(panel);
    const deep = (Math.PI / 2) * (made.length * plan.cols * plan.rows + 1) * mm;
    const spread = (from: number, to: number, bends: [boolean, boolean]) => {
      const reach = Math.min(deep, (to - from) * 0.45);
      const near = Array.from({ length: ROUND + 1 }, (_, i) => reach * (i / ROUND) ** 1.6);
      return [...(bends[0] ? near.map((d) => from + d) : [from]), (from + to) / 2, ...(bends[1] ? near.map((d) => to - d).reverse() : [to])];
    };
    const xs = spread(b.x0, b.x1, [panel.col > 0, panel.col < plan.cols - 1]);
    const ys = spread(b.y0, b.y1, [panel.row > 0, panel.row < plan.rows - 1]);
    const [nx, ny] = [xs.length, ys.length];
    const rim = this.rimOf(nx, ny);
    const count = 2 * nx * ny + 2 * rim.length;
    const g = new BufferGeometry();
    for (const name of ['position', 'normal', 'shut']) {
      const a = new BufferAttribute(new Float32Array(count * 3), 3);
      if (name !== 'shut') a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    const uv = new Float32Array(count * 2);
    const index: number[] = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const [u, v] = [xs[i] / sheet.w, 1 - ys[j] / sheet.h];
        uv.set([u, v], 2 * k);
        uv.set([1 - u, v], 2 * (k + nx * ny));
      }
    const grid = (from: number, flip: boolean) => {
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = from + j * nx + i;
          const quad = [a, a + nx, a + 1, a + 1, a + nx, a + nx + 1];
          index.push(...(flip ? quad.reverse() : quad));
        }
    };
    grid(0, false);
    grid(nx * ny, true);
    const face = index.length / 2;
    for (let i = 0; i < rim.length - 1; i++) {
      const a = 2 * nx * ny + 2 * i;
      index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    // The cut edge is a little darker towards one side, so that sheets lying on each other can be told apart.
    const shade = new Float32Array(count * 3).fill(1);
    for (let i = 0; i < rim.length; i++) shade.set([0.97, 0.955, 0.93, 0.6, 0.58, 0.55], 3 * (2 * nx * ny + 2 * i));
    g.setAttribute('color', new BufferAttribute(shade, 3));
    g.setIndex(index);
    g.addGroup(0, face, 0);
    g.addGroup(face, face, 1);
    g.addGroup(2 * face, index.length - 2 * face, 2);
    const m = this.materials[panel.sheet];
    const mesh = new Mesh(g, [m.front, m.back, this.edge]);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData = { leaf: true };
    this.book.add(mesh);
    return { panel, geometry: g, xs, ys };
  }

  private write(leaf: Leaf, name: 'position' | 'shut') {
    const { panel, geometry: g, xs, ys } = leaf;
    const [nx, ny] = [xs.length, ys.length];
    const all = nx * ny;
    const out = g.getAttribute(name).array as Float32Array;
    const normal = name === 'position' ? (g.getAttribute('normal').array as Float32Array) : null;
    const half = this.model.mm / 2;
    for (let j = 0; j < ny; j++) {
      const at = this.folding.along(panel, ys[j]);
      for (let i = 0; i < nx; i++) {
        const k = 3 * (j * nx + i);
        const [a, b] = [at(xs[i], half), at(xs[i], -half)];
        // three has y going up.
        const flip = name === 'position' ? -1 : 1;
        out.set([a[0], flip * a[1], a[2]], k);
        out.set([b[0], flip * b[1], b[2]], k + 3 * all);
        if (normal) {
          const [x, y, z] = [a[0] - b[0], b[1] - a[1], a[2] - b[2]].map((v) => v / this.model.mm);
          normal.set([x, y, z], k);
          normal.set([-x, -y, -z], k + 3 * all);
        }
      }
    }
    const rim = this.rimOf(nx, ny);
    rim.forEach(([i, j], n) => {
      const k = 3 * (j * nx + i);
      const w = 3 * (2 * all + 2 * n);
      for (let c = 0; c < 3; c++) {
        out[w + c] = out[k + c];
        out[w + 3 + c] = out[k + 3 * all + c];
      }
      if (!normal) return;
      const within = 3 * (Math.min(ny - 2, Math.max(1, j)) * nx + Math.min(nx - 2, Math.max(1, i)));
      const d = new Vector3(out[k] - out[within], out[k + 1] - out[within + 1], out[k + 2] - out[within + 2]).normalize();
      normal.set([d.x, d.y, d.z, d.x, d.y, d.z], w);
    });
    g.getAttribute(name).needsUpdate = true;
    if (normal) g.getAttribute('normal').needsUpdate = true;
  }

  private rims = new Map<string, number[][]>();
  private rimOf(nx: number, ny: number) {
    const key = `${nx},${ny}`;
    if (!this.rims.has(key)) {
      const [xs, ys] = [Array.from({ length: nx }, (_, i) => i), Array.from({ length: ny }, (_, j) => j)];
      this.rims.set(key, [...xs.map((i) => [i, 0]), ...ys.map((j) => [nx - 1, j]), ...xs.map((i) => [nx - 1 - i, ny - 1]), ...ys.map((j) => [0, ny - 1 - j])]);
    }
    return this.rims.get(key)!;
  }

  /** The step in which the book is shut for the first time. */
  private shutStep() {
    const { moves } = this.folding;
    return Math.max(...moves.filter(({ move: { kind } }) => kind === 'fold' || kind === 'wrap').map((m) => m.step));
  }

  /** The panel page 1 is on, and which way it faces and reads. */
  private cover() {
    const { made, sheet, plan } = this.model;
    for (const panel of this.folding.panels()) {
      const [x, y] = [((panel.col + 0.5) * sheet.w) / plan.cols, ((panel.row + 0.5) * sheet.h) / plan.rows];
      for (const [side, at] of [[1, x], [-1, sheet.w - x]] as const) {
        const slot = (side === 1 ? made[panel.sheet].front : made[panel.sheet].back)?.slots.find((s) => s.page === 1 && at > s.x && at < s.x + s.w && y > s.y && y < s.y + s.h);
        if (slot) return { panel, side, turned: slot.turned };
      }
    }
    return { panel: { sheet: 0, row: 0, col: 0 }, side: 1 as const, turned: false };
  }

  /** How the finished book has to be turned for its front to face you, the right way up. */
  private findCover() {
    const { panel, side, turned } = this.cover();
    this.folding.to({ step: this.shutStep(), t: 1 });
    const b = this.folding.box(panel);
    const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const at = (px: number, py: number, off = 0) => this.up(this.folding.follow(panel, px, py, off));
    const out = at(x, y, side).sub(at(x, y)).normalize();
    const top = at(x, y - 1).sub(at(x, y)).normalize().multiplyScalar(turned ? -1 : 1);
    const right = top.clone().cross(out);
    this.facing = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right, top, out)).invert();
  }

  private up = ([x, y, z]: P3) => new Vector3(x, -y, z);

  /** Two staples through the line of the next fold: their backs outside, their legs shut inside. */
  private findStaples() {
    this.staplesAt = [];
    const { moves } = this.folding;
    const i = moves.findIndex((m) => m.move.kind === 'staple');
    const fold = moves.slice(i + 1).find((m) => m.move.kind === 'fold')?.move;
    if (i < 0 || fold?.kind !== 'fold') return;
    this.folding.to({ step: moves[i].step, t: 0 });
    const on = this.folding.panels().filter((p) => p.col === fold.line);
    const spots = on.flatMap((panel) => {
      const b = this.folding.box(panel);
      return [1, -1].map((s) => ({ panel, b, off: s * (this.model.mm / 2 + 0.3), z: this.folding.follow(panel, b.x0, (b.y0 + b.y1) / 2, (s * this.model.mm) / 2)[2] }));
    });
    const by = (way: number) => spots.reduce((a, s) => (s.z * way > a.z * way ? s : a));
    for (const { panel, b, off } of [by(1), by(-1)]) for (const f of [0.25, 0.75]) this.staplesAt.push({ panel, x: b.x0, y: b.y0 + (b.y1 - b.y0) * f, off });
  }

  private findTrim() {
    this.trim = null;
    const m = this.folding.moves.find((x) => x.move.kind === 'trim');
    if (m?.move.kind === 'trim') {
      this.folding.to({ step: m.step, t: 0 });
      const { panel, side, turned } = this.cover();
      const b = this.folding.box(panel);
      const y = (b.y0 + b.y1) / 2;
      // The way the front reads, from the spine to the open side.
      const keep = Math.sign(this.folding.follow(panel, b.x1, y, 0)[0] - this.folding.follow(panel, b.x0, y, 0)[0]) * side * (turned ? -1 : 1) as 1 | -1;
      const pts = this.leaves.map((l) => {
        const h = (l.ys[0] + l.ys[l.ys.length - 1]) / 2;
        const far = l.xs.map((x) => this.folding.follow(l.panel, x, h, 0)[0] * keep);
        return { x: Math.max(...far), y: Math.min(...l.ys.map((v) => this.folding.follow(l.panel, (b.x0 + b.x1) / 2, v, 0)[1])) };
      });
      const stack = this.leaves.length * this.model.mm;
      // A stack of loose edges is cut level with the shortest. Folds have to come off whole.
      const folded = this.model.made.length === 1;
      this.trim = {
        step: m.step,
        open: m.move.open ? { at: keep * (Math.min(...pts.map((p) => p.x)) - (folded ? stack + 1 : 0.05)), keep } : null,
        top: m.move.top ? Math.min(...pts.map((p) => p.y)) + stack + 1 : null,
      };
    } else this.folding.to({ step: this.shutStep(), t: 1 });
    for (const l of this.leaves) this.write(l, 'shut');
  }

  private pose() {
    const { step, t } = this.where;
    this.folding.to(this.where);
    for (const l of this.leaves) this.write(l, 'position');
    // At the end the book turns its front to you.
    const last = this.model.plan.steps.length - 1;
    this.book.quaternion.identity().slerp(this.facing, step < last ? 0 : smooth(t * 1.6));

    const cut = this.trim && (step > this.trim.step ? 1 : step === this.trim.step ? smooth(t) : 0);
    const { sheet } = this.model;
    const part = (from: number, to: number) => Math.min(1, Math.max(0, ((cut || 0) - from) / (to - from)));
    const both = !!(this.trim?.open && this.trim.top !== null);
    const [open, top] = [part(0, both ? 0.5 : 1), part(both ? 0.5 : 0, 1)];
    if (this.trim?.open) this.uTrim.open.value.set(this.trim.open.at, this.trim.open.keep, open * (sheet.h + 2) - 1, open > 0 ? 1 : 0);
    else this.uTrim.open.value.w = 0;
    if (this.trim && this.trim.top !== null) this.uTrim.top.value.set(this.trim.top, 0, top * (sheet.w + 2) - 1, top > 0 ? 1 : 0);
    else this.uTrim.top.value.w = 0;

    this.drawMarks();
    this.placeStaples();
  }

  /** The cut as it is made, or the line being folded. */
  private drawMarks() {
    const { t } = this.where;
    const move = this.moveNow();
    const f = this.folding;
    const points: number[] = [];
    this.blade.visible = false;
    const add = (a: P3, b: P3) => points.push(a[0], -a[1], a[2], b[0], -b[1], b[2]);
    if (move?.kind === 'cut') {
      const cuts = this.model.made.flatMap((s, sheet) => s.front.lines.filter((l) => l.kind === 'cut').map((l) => ({ ...l, sheet })));
      const long = (l: SheetLine) => Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
      let left = smooth(t) * cuts.reduce((sum, l) => sum + long(l), 0);
      for (const l of cuts) {
        if (left <= 0) break;
        const k = Math.min(1, left / long(l));
        left -= long(l);
        const end: P3 = [l.x1 + (l.x2 - l.x1) * k, l.y1 + (l.y2 - l.y1) * k, this.model.mm / 2 + 0.1];
        add([l.x1, l.y1, end[2]], end);
        this.blade.position.set(end[0], -end[1], end[2]);
        this.blade.visible = t < 1;
      }
    } else if (move?.kind === 'fold' && t < 1) {
      for (const p of f.panels()) {
        const across = move.axis === 'x';
        const line = across ? p.col : p.row;
        if (!move.bends(p) || (line !== move.line && line !== move.line - 1) || (move.row !== undefined && p.row !== move.row)) continue;
        const b = f.box(p);
        const first = line === move.line;
        for (const off of [1, -1])
          for (let i = 0; i < 12; i++) {
            const at = (k: number) => (across ? f.follow(p, first ? b.x0 : b.x1, b.y0 + (b.y1 - b.y0) * k, off * (this.model.mm / 2 + 0.12)) : f.follow(p, b.x0 + (b.x1 - b.x0) * k, first ? b.y0 : b.y1, off * (this.model.mm / 2 + 0.12)));
            add(at(i / 12), at((i + 1) / 12));
          }
      }
    }
    this.marks.visible = points.length > 0;
    if (points.length) {
      this.marks.geometry.dispose();
      this.marks.geometry = new LineSegmentsGeometry().setPositions(points);
    }
  }

  private placeStaples() {
    const { step, t } = this.where;
    const at = this.folding.moves.find((m) => m.move.kind === 'staple')?.step ?? Infinity;
    const down = step > at ? 1 : step === at ? smooth(t * 1.3 - 0.3) : 0;
    this.staples.forEach((wire, i) => {
      const s = this.staplesAt[i];
      wire.visible = !!s && down > 0 && (i < 2 || down === 1);
      if (!wire.visible) return;
      const long = 5.5;
      const [a, b] = [-long, long].map((d) => this.up(this.folding.follow(s.panel, s.x, s.y + d, s.off)));
      wire.position.copy(a).add(b).multiplyScalar(0.5);
      wire.position.z += (1 - down) * 40;
      wire.scale.y = a.distanceTo(b);
      wire.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.sub(a).normalize());
    });
  }

  /** Middle and size of the paper as it stands. */
  private bounds() {
    const [lo, hi] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
    const p = new Vector3();
    for (const l of this.leaves) {
      const a = l.geometry.getAttribute('position').array;
      for (let i = 0; i < l.xs.length * l.ys.length * 3; i += 3) {
        p.set(a[i], a[i + 1], a[i + 2]).applyQuaternion(this.book.quaternion);
        lo.min(p);
        hi.max(p);
      }
    }
    return { lo, hi, centre: lo.clone().add(hi).multiplyScalar(0.5), radius: lo.distanceTo(hi) / 2 };
  }

  private spineTop() {
    const { panel, side, turned } = this.cover();
    const b = this.folding.box(panel);
    // Odd pages have their spine on the left as they are read.
    const left = (side === 1) !== turned;
    const at = (x: number) => this.up(this.folding.follow(panel, x, turned ? b.y1 : b.y0, 0)).applyQuaternion(this.book.quaternion);
    const spine = at(left ? b.x0 : b.x1);
    return { spine, inward: at((b.x0 + b.x1) / 2).sub(spine).normalize() };
  }

  private redraw = () => {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  };

  private draw = (now: number) => {
    this.frame = 0;
    const dt = Math.min(0.05, (now - this.last) / 1000) || 0.016;
    this.last = now;
    const b = this.bounds();
    const stack = this.leaves.length * this.model.mm;
    const near = Math.max(4, stack * 3.5);
    const top = this.spineView ? this.spineTop() : null;
    const goal = top ? { centre: top.spine.addScaledVector(top.inward, near * 0.9), radius: near } : { centre: b.centre, radius: b.radius };
    const v = this.view;
    const k = v.radius === 0 ? 1 : 1 - Math.exp(-dt * 6);
    v.centre.lerp(goal.centre, k);
    v.radius += (goal.radius - v.radius) * k;
    v.theta += (this.aim.theta - v.theta) * k;
    v.phi += (this.aim.phi - v.phi) * k;
    v.zoom += (this.aim.zoom - v.zoom) * k;
    const { width, height } = this.canvas;
    const narrow = Math.min(1, width / Math.max(1, height));
    const away = (v.radius * (this.spineView ? 1 : 0.96)) / Math.sin((V * Math.PI) / 360) / narrow / v.zoom;
    this.camera.position.set(Math.sin(v.theta) * Math.cos(v.phi), Math.sin(v.phi), Math.cos(v.theta) * Math.cos(v.phi)).multiplyScalar(away).add(v.centre);
    // As close round the paper as can be: its two sides are a tenth of a millimetre apart.
    const far = this.camera.position.distanceTo(b.centre);
    this.camera.near = Math.max(2, far - b.radius * 1.05);
    this.camera.far = far + b.radius * 5;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(v.centre);

    this.light.position.copy(b.centre).add(new Vector3(-0.45, 0.75, 1).multiplyScalar(b.radius * 2.4));
    this.light.target.position.copy(b.centre);
    Object.assign(this.light.shadow.camera, { left: -b.radius * 1.3, right: b.radius * 1.3, top: b.radius * 1.3, bottom: -b.radius * 1.3, near: 1, far: b.radius * 6 });
    this.light.shadow.camera.updateProjectionMatrix();
    this.table.position.set(b.centre.x, b.centre.y, b.lo.z - 0.15);
    this.table.scale.setScalar(b.radius * 12);
    this.renderer.render(this.scene, this.camera);
    const still = Math.abs(v.theta - this.aim.theta) + Math.abs(v.phi - this.aim.phi) + Math.abs(v.zoom - this.aim.zoom) < 1e-3 && v.centre.distanceTo(goal.centre) < v.radius * 1e-3 && Math.abs(v.radius - goal.radius) < v.radius * 1e-3;
    if (!still) this.redraw();
  };

  private resize() {
    const box = this.canvas.parentElement!;
    const [w, h] = [Math.max(1, box.clientWidth), Math.max(1, box.clientHeight)];
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    (this.marks.material as LineMaterial).resolution.set(w, h);
    if (this.model) this.redraw();
  }

  /** Turn it by dragging. */
  private down = (e: PointerEvent) => {
    let [x, y] = [e.clientX, e.clientY];
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      this.turn(-(m.clientX - x) * 0.008, (m.clientY - y) * 0.008);
      [x, y] = [m.clientX, m.clientY];
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  turn(theta: number, phi: number) {
    this.turned = true;
    this.aim = { ...this.aim, theta: this.aim.theta + theta, phi: Math.min(1.5, Math.max(-1.5, this.aim.phi + phi)) };
    this.redraw();
  }

  zoom(by: number) {
    this.turned = true;
    this.aim = { ...this.aim, zoom: Math.min(30, Math.max(0.5, this.aim.zoom * by)) };
    this.redraw();
  }

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoom(Math.exp(-e.deltaY * 0.0015));
  };
}

