export type Color = 'w' | 'b';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type PromotionType = 'q' | 'r' | 'b' | 'n';

export interface Piece {
  color: Color;
  type: PieceType;
  hasMoved: boolean;
}

export interface Coord {
  row: number;
  col: number;
}

export type CastlingSide = 'kingside' | 'queenside';

export interface Move {
  from: Coord;
  to: Coord;
  promotion?: PromotionType;
  castling?: CastlingSide;
}

export interface CapturedPiece {
  color: Color;
  type: PieceType;
  at: Coord;
  selfCaptured: boolean;
}

export interface MoveRecord {
  move: Move;
  piece: PieceType;
  color: Color;
  notation: string;
  enemyCaptures: CapturedPiece[];
  selfCaptures: CapturedPiece[];
}

export type GameStatus = 'playing' | 'white_wins' | 'black_wins' | 'draw';

export interface LibertyInfo {
  liberties: Coord[];
  enemyNeighbors: Coord[];
  friendlyNeighbors: Coord[];
  isSuffocated: boolean;
  /** True when the piece has exactly 1 liberty left. */
  inAtari: boolean;
}

export type Board = (Piece | null)[][];

export interface GameState {
  rows: number;
  cols: number;
  board: Board;
  turn: Color;
  status: GameStatus;
  moveHistory: MoveRecord[];
  captured: {
    /** White pieces captured (suffocated). */
    w: PieceType[];
    /** Black pieces captured (suffocated). */
    b: PieceType[];
  };
  lastMove: Move | null;
}
