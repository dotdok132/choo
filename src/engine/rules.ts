import type {
  Board,
  CapturedPiece,
  Color,
  Coord,
  GameState,
  GameStatus,
  LibertyInfo,
  Move,
  MoveRecord,
  Piece,
  PieceType,
  PromotionType,
} from './types';

export const ORTHOGONAL_DIRS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const KNIGHT_DIRS: readonly [number, number][] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const BISHOP_DIRS: readonly [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const KING_DIRS: readonly [number, number][] = [
  ...ORTHOGONAL_DIRS,
  ...BISHOP_DIRS,
];

const PROMOTION_TYPES: readonly PromotionType[] = ['q', 'r', 'b', 'n'];

export function oppositeColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function inBounds(rows: number, cols: number, row: number, col: number): boolean {
  return row >= 0 && row < rows && col >= 0 && col < cols;
}

export function cloneBoard(board: Board): Board {
  return board.map((rank) => rank.map((cell) => (cell ? { ...cell } : null)));
}

export function createEmptyBoard(rows: number, cols: number): Board {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
}

const BACK_RANK_PRESETS: Record<number, readonly PieceType[]> = {
  4: ['r', 'n', 'k', 'r'],
  5: ['r', 'n', 'k', 'n', 'r'],
  6: ['r', 'n', 'q', 'k', 'n', 'r'],
  7: ['r', 'n', 'q', 'k', 'b', 'n', 'r'],
  8: ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'],
  9: ['r', 'n', 'b', 'q', 'k', 'q', 'b', 'n', 'r'],
  10: ['r', 'n', 'b', 'n', 'q', 'k', 'n', 'b', 'n', 'r'],
  11: ['r', 'n', 'b', 'n', 'q', 'k', 'q', 'n', 'b', 'n', 'r'],
  12: ['r', 'n', 'b', 'n', 'b', 'q', 'k', 'b', 'n', 'b', 'n', 'r'],
};

function backRankLayout(cols: number): PieceType[] {
  const preset = BACK_RANK_PRESETS[cols];
  if (preset) {
    return [...preset];
  }
  const layout: PieceType[] = [];
  const kingCol = Math.floor(cols / 2);
  const isOdd = cols % 2 === 1;
  for (let c = 0; c < cols; c++) {
    if (c === kingCol) {
      layout.push('k');
    } else if (c === 0 || c === cols - 1) {
      layout.push('r');
    } else if (c === kingCol - 1 || (isOdd && c === kingCol + 1)) {
      layout.push('q');
    } else {
      const dist = Math.min(c, cols - 1 - c);
      layout.push(dist % 2 === 1 ? 'n' : 'b');
    }
  }
  return layout;
}

export function createInitialState(rows = 8, cols = 8): GameState {
  if (
    !Number.isInteger(rows) ||
    !Number.isInteger(cols) ||
    rows < 4 ||
    cols < 4 ||
    rows > 26 ||
    cols > 26
  ) {
    throw new Error(`Board dimensions must be integers between 4 and 26 (got ${rows}x${cols})`);
  }

  const board = createEmptyBoard(rows, cols);
  const backRank = backRankLayout(cols);
  const includePawns = rows >= 5;

  for (let c = 0; c < cols; c++) {
    board[0][c] = { color: 'b', type: backRank[c], hasMoved: false };
    if (includePawns) {
      board[1][c] = { color: 'b', type: 'p', hasMoved: false };
      board[rows - 2][c] = { color: 'w', type: 'p', hasMoved: false };
    }
    board[rows - 1][c] = { color: 'w', type: backRank[c], hasMoved: false };
  }

  return {
    rows,
    cols,
    board,
    turn: 'w',
    status: 'playing',
    moveHistory: [],
    captured: { w: [], b: [] },
    lastMove: null,
  };
}

export function createStateFromBoard(
  board: Board,
  turn: Color = 'w',
  status: GameStatus = 'playing',
): GameState {
  const rows = board.length;
  const cols = rows > 0 ? board[0].length : 0;
  return {
    rows,
    cols,
    board: cloneBoard(board),
    turn,
    status,
    moveHistory: [],
    captured: { w: [], b: [] },
    lastMove: null,
  };
}

export function getLibertyInfo(board: Board, row: number, col: number): LibertyInfo | null {
  const rows = board.length;
  const cols = rows > 0 ? board[0].length : 0;
  if (!inBounds(rows, cols, row, col)) return null;
  const piece = board[row][col];
  if (!piece) return null;

  const liberties: Coord[] = [];
  const enemyNeighbors: Coord[] = [];
  const friendlyNeighbors: Coord[] = [];

  for (const [dr, dc] of ORTHOGONAL_DIRS) {
    const nr = row + dr;
    const nc = col + dc;
    if (!inBounds(rows, cols, nr, nc)) continue;
    const neighbor = board[nr][nc];
    if (!neighbor) {
      liberties.push({ row: nr, col: nc });
    } else if (neighbor.color === piece.color) {
      friendlyNeighbors.push({ row: nr, col: nc });
    } else {
      enemyNeighbors.push({ row: nr, col: nc });
    }
  }

  const isSuffocated = liberties.length === 0 && enemyNeighbors.length >= 1;
  const inAtari = liberties.length === 1;

  return {
    liberties,
    enemyNeighbors,
    friendlyNeighbors,
    isSuffocated,
    inAtari,
  };
}

function isPieceSuffocated(board: Board, row: number, col: number): boolean {
  const piece = board[row][col];
  if (!piece) return false;
  const rows = board.length;
  const cols = board[0].length;
  let hasEnemy = false;

  for (const [dr, dc] of ORTHOGONAL_DIRS) {
    const nr = row + dr;
    const nc = col + dc;
    if (!inBounds(rows, cols, nr, nc)) continue;
    const neighbor = board[nr][nc];
    if (!neighbor) {
      return false;
    }
    if (neighbor.color !== piece.color) {
      hasEnemy = true;
    }
  }

  return hasEnemy;
}

export function findKing(board: Board, color: Color): Coord | null {
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const piece = board[r][c];
      if (piece && piece.color === color && piece.type === 'k') {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

function collectSlidingMoves(
  board: Board,
  row: number,
  col: number,
  dirs: readonly [number, number][],
  out: Move[],
): void {
  const rows = board.length;
  const cols = board[0].length;
  const from: Coord = { row, col };

  for (const [dr, dc] of dirs) {
    let nr = row + dr;
    let nc = col + dc;
    while (inBounds(rows, cols, nr, nc) && board[nr][nc] === null) {
      out.push({ from, to: { row: nr, col: nc } });
      nr += dr;
      nc += dc;
    }
  }
}

export function getPseudoLegalMovesForSquare(state: GameState, row: number, col: number): Move[] {
  if (state.status !== 'playing') return [];
  const { board, rows, cols, turn } = state;
  if (!inBounds(rows, cols, row, col)) return [];
  const piece = board[row][col];
  if (!piece || piece.color !== turn) return [];

  const moves: Move[] = [];
  const from: Coord = { row, col };

  switch (piece.type) {
    case 'p': {
      const dir = piece.color === 'w' ? -1 : 1;
      const startRow = piece.color === 'w' ? rows - 2 : 1;
      const promoRow = piece.color === 'w' ? 0 : rows - 1;
      const oneRow = row + dir;

      if (inBounds(rows, cols, oneRow, col) && board[oneRow][col] === null) {
        if (oneRow === promoRow) {
          for (const promotion of PROMOTION_TYPES) {
            moves.push({ from, to: { row: oneRow, col }, promotion });
          }
        } else {
          moves.push({ from, to: { row: oneRow, col } });
        }

        const twoRow = row + dir * 2;
        if (
          !piece.hasMoved &&
          row === startRow &&
          inBounds(rows, cols, twoRow, col) &&
          board[twoRow][col] === null
        ) {
          moves.push({ from, to: { row: twoRow, col } });
        }
      }
      break;
    }

    case 'n': {
      for (const [dr, dc] of KNIGHT_DIRS) {
        const nr = row + dr;
        const nc = col + dc;
        if (inBounds(rows, cols, nr, nc) && board[nr][nc] === null) {
          moves.push({ from, to: { row: nr, col: nc } });
        }
      }
      break;
    }

    case 'b': {
      collectSlidingMoves(board, row, col, BISHOP_DIRS, moves);
      break;
    }

    case 'r': {
      collectSlidingMoves(board, row, col, ORTHOGONAL_DIRS, moves);
      break;
    }

    case 'q': {
      collectSlidingMoves(board, row, col, KING_DIRS, moves);
      break;
    }

    case 'k': {
      for (const [dr, dc] of KING_DIRS) {
        const nr = row + dr;
        const nc = col + dc;
        if (inBounds(rows, cols, nr, nc) && board[nr][nc] === null) {
          moves.push({ from, to: { row: nr, col: nc } });
        }
      }

      if (!piece.hasMoved) {
        // Kingside castling (toward higher column index)
        for (let rc = col + 1; rc < cols; rc++) {
          const occupant = board[row][rc];
          if (occupant === null) continue;
          if (
            occupant.color === piece.color &&
            occupant.type === 'r' &&
            !occupant.hasMoved &&
            rc - col >= 2
          ) {
            const kingDestCol = Math.min(col + 2, rc - 1);
            if (kingDestCol > col) {
              moves.push({
                from,
                to: { row, col: kingDestCol },
                castling: 'kingside',
              });
            }
          }
          break;
        }

        // Queenside castling (toward lower column index)
        for (let rc = col - 1; rc >= 0; rc--) {
          const occupant = board[row][rc];
          if (occupant === null) continue;
          if (
            occupant.color === piece.color &&
            occupant.type === 'r' &&
            !occupant.hasMoved &&
            col - rc >= 2
          ) {
            const kingDestCol = Math.max(col - 2, rc + 1);
            if (kingDestCol < col) {
              moves.push({
                from,
                to: { row, col: kingDestCol },
                castling: 'queenside',
              });
            }
          }
          break;
        }
      }
      break;
    }
  }

  return moves;
}

export function formatCoord(rows: number, coord: Coord): string {
  const file = String.fromCharCode('a'.charCodeAt(0) + coord.col);
  const rank = rows - coord.row;
  return `${file}${rank}`;
}

const PIECE_LETTER: Record<PieceType, string> = {
  p: '',
  n: 'N',
  b: 'B',
  r: 'R',
  q: 'Q',
  k: 'K',
};

function buildMoveNotation(
  rows: number,
  pieceType: PieceType,
  move: Move,
  enemyCaptures: CapturedPiece[],
  selfCaptures: CapturedPiece[],
): string {
  let base: string;
  if (move.castling === 'kingside') {
    base = 'O-O';
  } else if (move.castling === 'queenside') {
    base = 'O-O-O';
  } else {
    const prefix = PIECE_LETTER[pieceType];
    const fromStr = formatCoord(rows, move.from);
    const toStr = formatCoord(rows, move.to);
    const promoStr = move.promotion ? `=${move.promotion.toUpperCase()}` : '';
    base = `${prefix}${fromStr}-${toStr}${promoStr}`;
  }

  const parts: string[] = [base];
  if (enemyCaptures.length > 0) {
    const targets = enemyCaptures.map((c) => formatCoord(rows, c.at)).join(',');
    parts.push(`×${targets}`);
  }
  if (selfCaptures.length > 0) {
    const targets = selfCaptures.map((c) => formatCoord(rows, c.at)).join(',');
    parts.push(`(−${targets})`);
  }
  return parts.join(' ');
}

function findCastlingRookCol(board: Board, row: number, kingCol: number, side: 'kingside' | 'queenside'): number {
  const step = side === 'kingside' ? 1 : -1;
  for (let c = kingCol + step; c >= 0 && c < board[row].length; c += step) {
    const occupant = board[row][c];
    if (occupant !== null) {
      if (occupant.type === 'r') return c;
      return -1;
    }
  }
  return -1;
}

export interface UncheckedApplyResult {
  nextState: GameState;
  ownKingSuffocated: boolean;
  record: MoveRecord;
}

function resolveMoveOnBoard(
  board: Board,
  move: Move,
  moverColor: Color,
): {
  nextBoard: Board;
  movedPieceType: PieceType;
  enemyCaptures: CapturedPiece[];
  selfCaptures: CapturedPiece[];
  ownKingSuffocated: boolean;
  enemyKingSuffocated: boolean;
} {
  const nextBoard = cloneBoard(board);
  const rows = nextBoard.length;
  const cols = nextBoard[0].length;
  const movingPiece = nextBoard[move.from.row][move.from.col];
  if (!movingPiece) {
    throw new Error('No piece at move origin');
  }

  const movedPieceType = movingPiece.type;
  const updatedPiece: Piece = {
    color: movingPiece.color,
    type: move.promotion ?? movingPiece.type,
    hasMoved: true,
  };

  nextBoard[move.from.row][move.from.col] = null;
  nextBoard[move.to.row][move.to.col] = updatedPiece;

  if (move.castling) {
    const rookFromCol = findCastlingRookCol(board, move.from.row, move.from.col, move.castling);
    if (rookFromCol >= 0) {
      const rook = nextBoard[move.from.row][rookFromCol];
      if (rook) {
        const rookToCol = move.castling === 'kingside' ? move.to.col - 1 : move.to.col + 1;
        nextBoard[move.from.row][rookFromCol] = null;
        nextBoard[move.from.row][rookToCol] = { ...rook, hasMoved: true };
      }
    }
  }

  const enemyColor = oppositeColor(moverColor);

  // Step 2: Enemy pass — find and remove ALL suffocated enemy pieces simultaneously
  const enemyCaptures: CapturedPiece[] = [];
  let enemyKingSuffocated = false;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = nextBoard[r][c];
      if (p && p.color === enemyColor && isPieceSuffocated(nextBoard, r, c)) {
        enemyCaptures.push({ color: p.color, type: p.type, at: { row: r, col: c }, selfCaptured: false });
        if (p.type === 'k') {
          enemyKingSuffocated = true;
        }
      }
    }
  }
  for (const cap of enemyCaptures) {
    nextBoard[cap.at.row][cap.at.col] = null;
  }

  // Step 3: Friendly pass — check mover's pieces for suffocation simultaneously
  const selfCaptures: CapturedPiece[] = [];
  let ownKingSuffocated = false;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = nextBoard[r][c];
      if (p && p.color === moverColor && isPieceSuffocated(nextBoard, r, c)) {
        selfCaptures.push({ color: p.color, type: p.type, at: { row: r, col: c }, selfCaptured: true });
        if (p.type === 'k') {
          ownKingSuffocated = true;
        }
      }
    }
  }

  if (!ownKingSuffocated) {
    for (const cap of selfCaptures) {
      nextBoard[cap.at.row][cap.at.col] = null;
    }
  }

  return {
    nextBoard,
    movedPieceType,
    enemyCaptures,
    selfCaptures,
    ownKingSuffocated,
    enemyKingSuffocated,
  };
}

function hasAnyLegalMove(state: GameState): boolean {
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const p = state.board[r][c];
      if (!p || p.color !== state.turn) continue;
      const pseudo = getPseudoLegalMovesForSquare(state, r, c);
      for (const move of pseudo) {
        const res = resolveMoveOnBoard(state.board, move, state.turn);
        if (!res.ownKingSuffocated) {
          return true;
        }
      }
    }
  }
  return false;
}

export function applyMoveUnchecked(state: GameState, move: Move): UncheckedApplyResult {
  const moverColor = state.turn;
  const resolved = resolveMoveOnBoard(state.board, move, moverColor);

  const notation = buildMoveNotation(
    state.rows,
    resolved.movedPieceType,
    move,
    resolved.enemyCaptures,
    resolved.selfCaptures,
  );

  const record: MoveRecord = {
    move,
    piece: resolved.movedPieceType,
    color: moverColor,
    notation,
    enemyCaptures: resolved.enemyCaptures,
    selfCaptures: resolved.selfCaptures,
  };

  if (resolved.ownKingSuffocated) {
    return {
      nextState: state,
      ownKingSuffocated: true,
      record,
    };
  }

  const capturedW = [...state.captured.w];
  const capturedB = [...state.captured.b];
  for (const cap of [...resolved.enemyCaptures, ...resolved.selfCaptures]) {
    if (cap.color === 'w') capturedW.push(cap.type);
    else capturedB.push(cap.type);
  }

  const nextTurn = oppositeColor(moverColor);
  let nextStatus: GameStatus = 'playing';
  if (resolved.enemyKingSuffocated) {
    nextStatus = moverColor === 'w' ? 'white_wins' : 'black_wins';
  }

  const nextState: GameState = {
    rows: state.rows,
    cols: state.cols,
    board: resolved.nextBoard,
    turn: nextTurn,
    status: nextStatus,
    moveHistory: [...state.moveHistory, record],
    captured: { w: capturedW, b: capturedB },
    lastMove: move,
  };

  if (nextStatus === 'playing' && !hasAnyLegalMove(nextState)) {
    nextState.status = 'draw';
  }

  return {
    nextState,
    ownKingSuffocated: false,
    record,
  };
}

export function getLegalMovesForSquare(state: GameState, row: number, col: number): Move[] {
  const pseudo = getPseudoLegalMovesForSquare(state, row, col);
  return pseudo.filter((move) => !resolveMoveOnBoard(state.board, move, state.turn).ownKingSuffocated);
}

export function getAllLegalMoves(state: GameState): Move[] {
  if (state.status !== 'playing') return [];
  const moves: Move[] = [];
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const piece = state.board[r][c];
      if (!piece || piece.color !== state.turn) continue;
      moves.push(...getLegalMovesForSquare(state, r, c));
    }
  }
  return moves;
}

export function movesEqual(a: Move, b: Move): boolean {
  return (
    a.from.row === b.from.row &&
    a.from.col === b.from.col &&
    a.to.row === b.to.row &&
    a.to.col === b.to.col &&
    a.promotion === b.promotion &&
    a.castling === b.castling
  );
}

export function applyMove(state: GameState, move: Move): GameState {
  if (state.status !== 'playing') {
    throw new Error('Cannot apply move when game is over');
  }
  const legal = getLegalMovesForSquare(state, move.from.row, move.from.col);
  const match = legal.find((m) => movesEqual(m, move));
  if (!match) {
    throw new Error(
      `Illegal move: ${formatCoord(state.rows, move.from)}-${formatCoord(state.rows, move.to)}`,
    );
  }
  return applyMoveUnchecked(state, match).nextState;
}

export function previewMoveCaptures(
  state: GameState,
  move: Move,
): { enemyCaptures: Coord[]; selfCaptures: Coord[] } {
  const res = resolveMoveOnBoard(state.board, move, state.turn);
  return {
    enemyCaptures: res.enemyCaptures.map((c) => c.at),
    selfCaptures: res.ownKingSuffocated ? [] : res.selfCaptures.map((c) => c.at),
  };
}
