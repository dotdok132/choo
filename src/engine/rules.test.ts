import { describe, expect, it } from 'vitest';
import {
  applyMove,
  createEmptyBoard,
  createInitialState,
  createStateFromBoard,
  getAllLegalMoves,
  getLegalMovesForSquare,
  getLibertyInfo,
} from './rules';
import type { Board, Color, PieceType } from './types';

function place(board: Board, row: number, col: number, color: Color, type: PieceType, hasMoved = true): void {
  board[row][col] = { color, type, hasMoved };
}

describe('Choo engine rules', () => {
  it('initializes standard 8x8 position with 0 suffocated pieces despite 0 liberties on back rank', () => {
    const state = createInitialState();
    expect(state.rows).toBe(8);
    expect(state.cols).toBe(8);
    expect(state.turn).toBe('w');
    expect(state.status).toBe('playing');

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const info = getLibertyInfo(state.board, r, c);
        if (info) {
          expect(info.isSuffocated).toBe(false);
        }
      }
    }

    // White king on e1 (row 7, col 4) has 0 liberties and 0 enemy neighbors
    const whiteKingInfo = getLibertyInfo(state.board, 7, 4);
    expect(whiteKingInfo).not.toBeNull();
    expect(whiteKingInfo!.liberties).toHaveLength(0);
    expect(whiteKingInfo!.enemyNeighbors).toHaveLength(0);
    expect(whiteKingInfo!.isSuffocated).toBe(false);
  });

  it('prohibits ordinary chess captures including diagonal pawn captures', () => {
    const board = createEmptyBoard(8, 8);
    place(board, 7, 4, 'w', 'k');
    place(board, 0, 4, 'b', 'k');
    place(board, 4, 4, 'w', 'p', true);
    place(board, 3, 4, 'b', 'p', true); // directly ahead
    place(board, 3, 3, 'b', 'n', true); // diagonal left
    place(board, 3, 5, 'b', 'b', true); // diagonal right
    place(board, 4, 2, 'w', 'r', true);
    place(board, 4, 3, 'b', 'p', true); // orthogonal enemy next to rook

    const state = createStateFromBoard(board, 'w');
    // Pawn is completely blocked and cannot capture diagonally
    expect(getLegalMovesForSquare(state, 4, 4)).toHaveLength(0);
    // Rook cannot land on enemy pawn at (4,3)
    const rookMoves = getLegalMovesForSquare(state, 4, 2);
    expect(rookMoves.some((m) => m.to.row === 4 && m.to.col === 3)).toBe(false);
  });

  it('handles pawn 1-step, initial 2-step, blocked 2-step, and promotions', () => {
    const board = createEmptyBoard(8, 8);
    place(board, 7, 4, 'w', 'k');
    place(board, 0, 4, 'b', 'k');
    place(board, 6, 0, 'w', 'p', false); // can move 1 or 2
    place(board, 6, 1, 'w', 'p', false); // blocked on 2nd square
    place(board, 4, 1, 'b', 'n', true);
    place(board, 1, 7, 'w', 'p', true); // ready to promote

    const state = createStateFromBoard(board, 'w');
    const pawnA = getLegalMovesForSquare(state, 6, 0);
    expect(pawnA.map((m) => `${m.to.row},${m.to.col}`)).toEqual(['5,0', '4,0']);

    const pawnB = getLegalMovesForSquare(state, 6, 1);
    expect(pawnB.map((m) => `${m.to.row},${m.to.col}`)).toEqual(['5,1']);

    const promoMoves = getLegalMovesForSquare(state, 1, 7);
    expect(promoMoves).toHaveLength(4);
    expect(promoMoves.map((m) => m.promotion).sort()).toEqual(['b', 'n', 'q', 'r']);

    const promoted = applyMove(state, promoMoves.find((m) => m.promotion === 'q')!);
    expect(promoted.board[0][7]?.type).toBe('q');
    expect(promoted.board[0][7]?.color).toBe('w');
  });

  it('suffocates enemy pieces in center (4), edge (3), and corner (2) with >=1 enemy neighbor', () => {
    // Center suffocation
    const center = createEmptyBoard(8, 8);
    place(center, 7, 7, 'w', 'k');
    place(center, 0, 7, 'b', 'k');
    place(center, 4, 4, 'b', 'q');
    place(center, 3, 4, 'b', 'p');
    place(center, 5, 4, 'b', 'p');
    place(center, 4, 3, 'b', 'p');
    place(center, 4, 1, 'w', 'r'); // moves to (4,5) -> suffocates (4,4)
    // Wait: rook moves horizontally from (4,6) to (4,5)
    center[4][1] = null;
    place(center, 4, 6, 'w', 'r');

    const sCenter = createStateFromBoard(center, 'w');
    const afterCenter = applyMove(sCenter, { from: { row: 4, col: 6 }, to: { row: 4, col: 5 } });
    expect(afterCenter.board[4][4]).toBeNull();
    expect(afterCenter.captured.b).toContain('q');

    // Edge suffocation
    const edge = createEmptyBoard(8, 8);
    place(edge, 7, 7, 'w', 'k');
    place(edge, 0, 7, 'b', 'k');
    place(edge, 4, 0, 'b', 'n');
    place(edge, 3, 0, 'w', 'p');
    place(edge, 5, 0, 'w', 'p');
    place(edge, 4, 2, 'w', 'r');
    const sEdge = createStateFromBoard(edge, 'w');
    const afterEdge = applyMove(sEdge, { from: { row: 4, col: 2 }, to: { row: 4, col: 1 } });
    expect(afterEdge.board[4][0]).toBeNull();

    // Corner suffocation
    const corner = createEmptyBoard(8, 8);
    place(corner, 7, 7, 'w', 'k');
    place(corner, 7, 0, 'b', 'k');
    place(corner, 0, 0, 'b', 'r');
    place(corner, 1, 0, 'w', 'p');
    place(corner, 0, 2, 'w', 'r');
    const sCorner = createStateFromBoard(corner, 'w');
    const afterCorner = applyMove(sCorner, { from: { row: 0, col: 2 }, to: { row: 0, col: 1 } });
    expect(afterCorner.board[0][0]).toBeNull();
  });

  it('removes suffocated enemy pieces BEFORE checking mover pieces (mover survives)', () => {
    const board = createEmptyBoard(8, 8);
    place(board, 7, 7, 'w', 'k');
    place(board, 7, 0, 'b', 'k');
    // Black knight at (3,3) is surrounded on 3 sides by black pieces; only liberty is (3,4)
    place(board, 3, 3, 'b', 'n');
    place(board, 2, 3, 'b', 'p');
    place(board, 4, 3, 'b', 'p');
    place(board, 3, 2, 'b', 'p');
    // Square (3,4) is surrounded by black pieces at (2,4), (4,4), (3,5)
    place(board, 2, 4, 'b', 'p');
    place(board, 4, 4, 'b', 'p');
    place(board, 3, 5, 'b', 'p');
    // White rook jumps into (3,4) from (3,7)? Blocked by (3,5), so use knight from (1,3) -> (3,4)
    place(board, 1, 3, 'w', 'n');

    const state = createStateFromBoard(board, 'w');
    const next = applyMove(state, { from: { row: 1, col: 3 }, to: { row: 3, col: 4 } });
    // Enemy knight at (3,3) is suffocated and removed first, opening a liberty for white knight!
    expect(next.board[3][3]).toBeNull();
    expect(next.board[3][4]?.color).toBe('w');
    expect(next.board[3][4]?.type).toBe('n');
  });

  it('allows self-suffocation of a non-king piece', () => {
    const board = createEmptyBoard(8, 8);
    place(board, 7, 7, 'w', 'k');
    place(board, 0, 7, 'b', 'k');
    // Corner (0,0) surrounded by black pawns
    place(board, 1, 0, 'b', 'p');
    place(board, 0, 1, 'b', 'p');
    // White knight can jump into (0,0) from (2,1) and immediately suffocate itself
    place(board, 2, 1, 'w', 'n');

    const state = createStateFromBoard(board, 'w');
    const legal = getLegalMovesForSquare(state, 2, 1);
    const suicide = legal.find((m) => m.to.row === 0 && m.to.col === 0);
    expect(suicide).toBeDefined();

    const next = applyMove(state, suicide!);
    expect(next.board[0][0]).toBeNull();
    expect(next.captured.w).toContain('n');
    expect(next.status).toBe('playing');
  });

  it('forbids king suicide directly and by closing own king last liberty', () => {
    const board = createEmptyBoard(8, 8);
    place(board, 0, 7, 'b', 'k');
    // White king at (0,0) has 1 liberty at (0,1), and enemy pawn at (1,0)
    place(board, 0, 0, 'w', 'k');
    place(board, 1, 0, 'b', 'p');
    // White rook at (3,1) could try to move to (0,1), sealing own king's last liberty
    place(board, 3, 1, 'w', 'r');

    const state = createStateFromBoard(board, 'w');
    const rookMoves = getLegalMovesForSquare(state, 3, 1);
    expect(rookMoves.some((m) => m.to.row === 0 && m.to.col === 1)).toBe(false);

    // King stepping diagonally into a suffocated corner (7,0) surrounded by black pawn (6,0) and white pawn (7,1)
    const b2 = createEmptyBoard(8, 8);
    place(b2, 0, 7, 'b', 'k');
    place(b2, 6, 1, 'w', 'k');
    place(b2, 6, 0, 'b', 'p');
    place(b2, 7, 1, 'w', 'p');
    const s2 = createStateFromBoard(b2, 'w');
    const kingMoves = getLegalMovesForSquare(s2, 6, 1);
    expect(kingMoves.some((m) => m.to.row === 7 && m.to.col === 0)).toBe(false);
  });

  it('ends game immediately when enemy king is suffocated (smothered back-rank king)', () => {
    const state0 = createInitialState();
    // Put a black knight on g4 ready to jump to f2? Actually e2 smothers white king at e1 (row 7, col 4)!
    // Place black knight on d4 (row 4, col 3) and remove white e-pawn to leave e2 empty.
    const board = state0.board.map((r) => r.map((c) => (c ? { ...c } : null)));
    board[6][4] = null; // remove white e2 pawn
    place(board, 4, 3, 'b', 'n'); // d4 knight can jump to e2 (row 6, col 4)

    const state = createStateFromBoard(board, 'b');
    const next = applyMove(state, { from: { row: 4, col: 3 }, to: { row: 6, col: 4 } });
    expect(next.board[7][4]).toBeNull(); // white king suffocated
    expect(next.status).toBe('black_wins');
    expect(getAllLegalMoves(next)).toHaveLength(0);
  });

  it('supports castling and checks king liberties on arrival', () => {
    const board = createEmptyBoard(8, 8);
    place(board, 0, 4, 'b', 'k', false);
    place(board, 7, 4, 'w', 'k', false);
    place(board, 7, 7, 'w', 'r', false);
    place(board, 7, 0, 'w', 'r', false);

    const state = createStateFromBoard(board, 'w');
    const kMoves = getLegalMovesForSquare(state, 7, 4);
    const kingside = kMoves.find((m) => m.castling === 'kingside');
    const queenside = kMoves.find((m) => m.castling === 'queenside');
    expect(kingside).toBeDefined();
    expect(queenside).toBeDefined();

    const afterCastle = applyMove(state, kingside!);
    expect(afterCastle.board[7][6]?.type).toBe('k');
    expect(afterCastle.board[7][5]?.type).toBe('r');
    expect(afterCastle.board[7][4]).toBeNull();
    expect(afterCastle.board[7][7]).toBeNull();

    // Even with an enemy pawn on g2, castling kingside leaves h1 empty so king has 1 liberty (legal in Choo!)
    const trapped = createEmptyBoard(8, 8);
    place(trapped, 0, 4, 'b', 'k', false);
    place(trapped, 7, 4, 'w', 'k', false);
    place(trapped, 7, 7, 'w', 'r', false);
    place(trapped, 6, 6, 'b', 'p', true);
    const sTrapped = createStateFromBoard(trapped, 'w');
    const cMove = getLegalMovesForSquare(sTrapped, 7, 4).find((m) => m.castling === 'kingside');
    expect(cMove).toBeDefined();
    const afterTrapped = applyMove(sTrapped, cMove!);
    expect(afterTrapped.board[7][6]?.type).toBe('k');
    expect(getLibertyInfo(afterTrapped.board, 7, 6)?.liberties).toEqual([{ row: 7, col: 7 }]);
    expect(getLibertyInfo(afterTrapped.board, 7, 6)?.inAtari).toBe(true);
  });

  it('supports non-8x8 board dimensions cleanly', () => {
    const sizes: [number, number][] = [
      [4, 4],
      [5, 5],
      [6, 6],
      [8, 8],
      [10, 10],
      [12, 12],
      [6, 10],
      [10, 6],
    ];

    for (const [rows, cols] of sizes) {
      const state = createInitialState(rows, cols);
      expect(state.rows).toBe(rows);
      expect(state.cols).toBe(cols);
      expect(getAllLegalMoves(state).length).toBeGreaterThan(0);

      // Rooks on all four corners
      expect(state.board[0][0]?.type).toBe('r');
      expect(state.board[0][cols - 1]?.type).toBe('r');
      expect(state.board[rows - 1][0]?.type).toBe('r');
      expect(state.board[rows - 1][cols - 1]?.type).toBe('r');

      // Exactly one king per side and zero pieces suffocated at start
      let wk = 0;
      let bk = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cell = state.board[r][c];
          if (cell?.type === 'k') {
            if (cell.color === 'w') wk++;
            else bk++;
          }
          const info = getLibertyInfo(state.board, r, c);
          if (info) {
            expect(info.isSuffocated).toBe(false);
          }
        }
      }
      expect(wk).toBe(1);
      expect(bk).toBe(1);
    }

    // Castling on narrow (5x5) board
    const s5 = createInitialState(5, 5);
    const b5 = s5.board.map((r) => r.map((c) => (c ? { ...c } : null)));
    b5[4][1] = null;
    b5[4][3] = null;
    const narrow = createStateFromBoard(b5, 'w');
    const narrowKingMoves = getLegalMovesForSquare(narrow, 4, 2);
    const nKs = narrowKingMoves.find((m) => m.castling === 'kingside');
    const nQs = narrowKingMoves.find((m) => m.castling === 'queenside');
    expect(nKs).toBeDefined();
    expect(nQs).toBeDefined();
    const afterNKs = applyMove(narrow, nKs!);
    expect(afterNKs.board[4][3]?.type).toBe('k');
    expect(afterNKs.board[4][2]?.type).toBe('r');

    // Castling on wide (10x10) board
    const s10 = createInitialState(10, 10);
    const b10 = s10.board.map((r) => r.map((c) => (c ? { ...c } : null)));
    for (const col of [1, 2, 3, 4, 6, 7, 8]) {
      b10[9][col] = null;
    }
    const wide = createStateFromBoard(b10, 'w');
    const wideKingMoves = getLegalMovesForSquare(wide, 9, 5);
    const wKs = wideKingMoves.find((m) => m.castling === 'kingside');
    const wQs = wideKingMoves.find((m) => m.castling === 'queenside');
    expect(wKs).toBeDefined();
    expect(wQs).toBeDefined();
    const afterWQs = applyMove(wide, wQs!);
    expect(afterWQs.board[9][3]?.type).toBe('k');
    expect(afterWQs.board[9][4]?.type).toBe('r');
  });
});
