// The 3D checkers board and pieces
import {
  CircleGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RingGeometry, Shape,
  Vector2, Vector3, type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Stage, type View } from '../board3d/stage.ts';
import { grain, texture } from '../board3d/wood.ts';
import { boardAfter, columnOf, jumped, opposite, rowOf, squareAt, type Board, type Move, type Piece } from './engine.ts';

/** What to point out on the board */
export interface Marks { last: number[]; ringed: number[]; targets: number[]; through: number[]; hint: number[]; path: number[]; picked: number | null }

const THICK = 0.19, EDGE = 4.4;

/** Half of a checker seen from the side, spun around to make it: a raised rim, a groove and a flat middle */
const PROFILE = [[0, 0], [0.37, 0], [0.4, 0.03], [0.4, 0.15], [0.37, 0.19], [0.32, 0.19], [0.3, 0.165], [0.25, 0.165], [0.235, 0.18], [0, 0.18]];

function crownShape() {
  const shape = new Shape();
  [[-0.17, -0.12], [0.17, -0.12], [0.21, 0.12], [0.1, 0.02], [0, 0.17], [-0.1, 0.02], [-0.21, 0.12]].forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  return shape;
}

export class CheckersScene {
  readonly stage: Stage;
  private pieces: (Group | null)[] = Array(32).fill(null);
  private shown: Board = Array(32).fill(0);
  private marks = new Group();
  /** Everything that turns: the board itself, the pieces and the marks */
  private world = new Group();
  private wood = new Group();
  /** Goes up whenever the board is set, which stops any move still being shown */
  private turn = 0;

  private disc = new LatheGeometry(PROFILE.map(([x, y]) => new Vector2(x, y)), 48);
  private crown = new ExtrudeGeometry(crownShape(), { depth: 0.025, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
  private red = new MeshStandardMaterial({ color: '#a80f1c', roughness: 0.3 });
  private white = new MeshStandardMaterial({ color: '#eadbb8', roughness: 0.34 });
  private gold = new MeshStandardMaterial({ color: '#ffc02e', roughness: 0.3, metalness: 0.35 });
  private flat = {
    square: new PlaneGeometry(1, 1), dot: new CircleGeometry(0.2, 32), small: new CircleGeometry(0.15, 24), ring: new RingGeometry(0.43, 0.49, 48),
  };
  private inks = new Map<string, MeshBasicMaterial>();

  /** The board is turned around, with white nearest. That swaps each square with the one opposite. */
  private flipped = false;
  private spot = (s: number) => (this.flipped ? opposite(s) : s);
  private xOf = (s: number) => columnOf(this.spot(s)) - 3.5;
  private zOf = (s: number) => rowOf(this.spot(s)) - 3.5;
  private squareOn({ x, z }: Vector3) {
    const s = squareAt(Math.floor(z + 4), Math.floor(x + 4));
    return s < 0 ? s : this.spot(s);
  }

  constructor(host: HTMLElement) {
    const corners = [-EDGE, EDGE].flatMap((x) => [new Vector3(x, -0.45, EDGE), new Vector3(x, 0.02, EDGE), new Vector3(x, 0.02, -EDGE), new Vector3(x * 0.88, 0.4, -4)]);
    this.stage = new Stage(host, corners, -0.5);
    const { scene } = this.stage;

    const walnut = texture(512, (c) => grain(c, 0, 0, 512, 512, '#5a2f1a', '#1f0d05', 5));
    const frame = new Mesh(new RoundedBoxGeometry(EDGE * 2, 0.5, EDGE * 2, 4, 0.09), new MeshStandardMaterial({ map: walnut, roughness: 0.42 }));
    frame.position.y = -0.25;
    frame.receiveShadow = frame.castShadow = true;
    const top = texture(2048, (c) => {
      const line = 24, one = (2048 - line * 2) / 8;
      c.fillStyle = '#d9a441';
      c.fillRect(0, 0, 2048, 2048);
      for (let row = 0; row < 8; row++) for (let column = 0; column < 8; column++) {
        const dark = (row + column) % 2 === 1;
        grain(c, line + column * one, line + row * one, one + 0.5, one + 0.5, dark ? '#7a4526' : '#e8c48f', dark ? '#331606' : '#a8733a', row * 8 + column + 11);
      }
    });
    const play = new Mesh(new PlaneGeometry(8 * (2048 / 2000), 8 * (2048 / 2000)), new MeshStandardMaterial({ map: top, roughness: 0.36 }));
    play.rotation.x = -Math.PI / 2;
    play.position.y = 0.004;
    play.receiveShadow = true;
    this.wood.add(frame, play);
    this.world.add(this.wood, this.marks);
    scene.add(this.world);
  }

  /** Puts red or white nearest at once. Call set after it. */
  face(flipped: boolean) {
    this.flipped = flipped;
    this.wood.rotation.y = flipped ? Math.PI : 0;
  }

  /** Swings the board halfway around. Call face and set after it. */
  async spin() {
    const turn = ++this.turn;
    await this.stage.animate(750, (t) => {
      if (this.turn !== turn) return;
      this.world.rotation.y = Math.PI * t;
      this.world.scale.setScalar(1 - 0.27 * Math.sin(Math.PI * t)); // so its corners stay in view
      for (const piece of this.pieces) if (piece) piece.rotation.y = -Math.PI * t; // keeps crowns upright
    });
  }

  // ---- Pieces ----

  private make(piece: Piece) {
    const group = new Group(), material = piece > 0 ? this.red : this.white, king = Math.abs(piece) === 2;
    const add = (shape: BufferGeometry, y: number, m = material) => {
      const mesh = new Mesh(shape, m);
      mesh.position.y = y;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    add(this.disc, 0);
    if (king) {
      add(this.disc, THICK);
      add(this.crown, THICK * 2, this.gold).rotation.x = -Math.PI / 2;
    }
    return group;
  }

  /** Puts the pieces where they belong at once */
  set(board: Board) {
    this.turn++;
    this.world.rotation.y = 0;
    this.world.scale.setScalar(1);
    for (let s = 0; s < 32; s++) {
      if (board[s] !== this.shown[s] || !this.pieces[s] !== !board[s]) {
        this.pieces[s]?.removeFromParent();
        this.pieces[s] = board[s] ? this.make(board[s]) : null;
        if (this.pieces[s]) this.world.add(this.pieces[s]!);
      }
      this.pieces[s]?.position.set(this.xOf(s), 0, this.zOf(s));
      this.pieces[s]?.scale.setScalar(1);
      this.pieces[s]?.rotation.set(0, 0, 0);
    }
    this.shown = board.slice();
    this.stage.draw();
  }

  /** Shows a move from the board as it was, one jump at a time */
  async move(before: Board, move: Move) {
    const piece = this.pieces[move[0]], after = boardAfter(before, move);
    if (!piece) return this.set(after);
    const turn = ++this.turn, current = () => this.turn === turn;
    for (let k = 1; k < move.length; k++) {
      const from = k === 1 ? piece.position.clone() : new Vector3(this.xOf(move[k - 1]), 0, this.zOf(move[k - 1]));
      const over = jumped(move[k - 1], move[k]), taken = over < 0 ? null : this.pieces[over];
      await this.stage.animate(over < 0 ? 240 : 330, (t) => {
        if (!current()) return;
        const y = from.y * (1 - t) + Math.sin(t * Math.PI) * (over < 0 ? 0.12 : 0.85);
        piece.position.set(from.x + (this.xOf(move[k]) - from.x) * t, y, from.z + (this.zOf(move[k]) - from.z) * t);
        if (taken) taken.scale.setScalar(Math.max(0.001, 1 - Math.max(0, t - 0.45) / 0.55));
      });
      if (!current()) return;
    }
    this.set(after); // also crowns a new king
  }

  /** Holds a piece over a point on the screen, for dragging */
  carry(square: number, x: number, y: number) {
    const at = this.stage.onLevel(x, y, 0.3);
    if (at) this.pieces[square]?.position.set(Math.max(-EDGE, Math.min(EDGE, at.x)), 0.3, Math.max(-EDGE, Math.min(EDGE, at.z)));
    this.stage.draw();
  }
  putBack(square: number) {
    const piece = this.pieces[square], from = piece?.position.clone(), turn = this.turn;
    if (piece && from) void this.stage.animate(180, (t) => { if (this.turn === turn) piece.position.lerpVectors(from, new Vector3(this.xOf(square), 0, this.zOf(square)), t); });
  }

  /** Every piece on a side hops, starting from one end */
  celebrate(side: number) {
    const turn = this.turn;
    this.pieces.forEach((piece, s) => {
      if (!piece || this.shown[s] * side <= 0) return;
      const wait = (columnOf(this.spot(s)) + rowOf(this.spot(s))) * 45;
      void this.stage.animate(1900, (t) => {
        if (this.turn !== turn) return;
        const own = Math.max(0, Math.min(1, (t * 1900 - wait) / 1100));
        piece.position.y = Math.abs(Math.sin(own * Math.PI * 2)) * (1 - own) * 1.3;
      });
    });
  }

  // ---- Marks ----

  private ink(color: string, opacity: number) {
    const key = color + opacity;
    if (!this.inks.has(key)) this.inks.set(key, new MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false }));
    return this.inks.get(key)!;
  }

  mark({ last, ringed, targets, through, hint, path, picked }: Marks) {
    this.marks.clear();
    const add = (squares: number[], shape: keyof typeof this.flat, color: string, opacity: number, y: number) => squares.forEach((s) => {
      const mesh = new Mesh(this.flat[shape], this.ink(color, opacity));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(this.xOf(s), y, this.zOf(s));
      mesh.renderOrder = y * 1000;
      this.marks.add(mesh);
    });
    add(last, 'square', '#ffd76a', 0.28, 0.01);
    add(hint, 'square', '#58c4ff', 0.6, 0.012);
    add(ringed, 'ring', '#ffd76a', 1, 0.014);
    add(picked === null ? [] : [picked, ...path], 'square', '#7dffb0', 0.55, 0.016);
    add(targets, 'dot', '#7dffb0', 0.95, 0.018);
    add(through, 'small', '#7dffb0', 0.8, 0.018);
    this.stage.draw();
  }

  // ---- Finding squares ----

  /** The piece at a point on the screen, and the square behind it, or -1 */
  at(x: number, y: number) {
    const found = this.stage.hit(x, y, this.pieces.filter((p) => p !== null));
    const floor = this.stage.onLevel(x, y, 0);
    return { piece: found ? this.pieces.indexOf(found as Group) : -1, square: floor ? this.squareOn(floor) : -1 };
  }
  /** The square under a piece that's being carried */
  under(square: number) {
    return this.squareOn(this.pieces[square]!.position);
  }
  /** The box around a square on the screen: left, top, width and height */
  box(square: number) {
    const points = [-0.5, 0.5].flatMap((dx) => [-0.5, 0.5].map((dz) => this.stage.onScreen(new Vector3(this.xOf(square) + dx, 0, this.zOf(square) + dz))));
    const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
    const left = Math.min(...xs), top = Math.min(...ys);
    return [left, top, Math.max(...xs) - left, Math.max(...ys) - top];
  }

  look(view: View) { this.stage.look(view); }
}
