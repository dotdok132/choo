import { describe, expect, it } from 'vitest';
import { chooseBotMove } from './bot';
import {
  applyMove,
  createEmptyBoard,
  createInitialState,
  createStateFromBoard,
  getAllLegalMoves,
  movesEqual,
} from './rules';
import type { Board, Color, PieceType } from './types';

function place(board: Board, row: number, col: number, color: Color, type: PieceType, hasMoved = true): void {
  board[row][col] = { color, type, hasMoved };
}

describe('Choo bot', () => {
  it('returns legal moves on initial board for all difficulties', () => {
    const state = createInitialState();
    const legal = getAllLegalMoves(state);

    for (const diff of ['easy', 'medium', 'hard'] as const) {
      const move = chooseBotMove(state, diff);
      expect(move).not.toBeNull();
      expect(legal.some((m) => movesEqual(m, move!))).toBe(true);
    }
  });

  it('immediately plays a 1-move enemy king suffocation win', () => {
    const state0 = createInitialState();
    const board = state0.board.map((r) => r.map((c) => (c ? { ...c } : null)));
    board[6][4] = null; // open e2 right in front of white king
    place(board, 4, 3, 'b', 'n'); // black knight d4 -> e2 smothers white king!

    const state = createStateFromBoard(board, 'b');
    for (const diff of ['easy', 'medium', 'hard'] as const) {
      const move = chooseBotMove(state, diff);
      expect(move).not.toBeNull();
      const next = applyMove(state, move!);
      expect(next.status).toBe('black_wins');
    }
  });

  it('suffocates an unprotected enemy queen when available', () => {
    const board = createEmptyBoard(8, 8);
    place(board, 7, 7, 'w', 'k');
    place(board, 0, 7, 'b', 'k');
    // Black queen at (4,4) boxed in on 3 sides; white rook can close (4,5)
    place(board, 4, 4, 'b', 'q');
    place(board, 3, 4, 'b', 'p');
    place(board, 5, 4, 'b', 'p');
    place(board, 4, 3, 'b', 'p');
    place(board, 4, 7, 'w', 'r');

    const state = createStateFromBoard(board, 'w');
    const move = chooseBotMove(state, 'medium');
    expect(move).not.toBeNull();
    const next = applyMove(state, move!);
    expect(next.board[4][4]).toBeNull();
    expect(next.captured.b).toContain('q');
  });

  it('avoids leaving own king in a 1-move suffocation trap (medium/hard)', () => {
    const board = createEmptyBoard(8, 8);
    // White king at (0,0) with 2 liberties: (0,1) and (1,0); if white doesn't move king, black pawn/rook?
    // Set up classic smother threat: white king on e1 (7,4), boxed by d1/f1 pawns, e2 empty.
    // Black knight on c3 (5,2) threatens e2 (6,4) -> smothered mate!
    // White has a pawn on e3? Better: white can move king off e1? No, d1/f1 block it.
    // White rook on d2 (6,3) can step to e2 to block? Wait that would self-smother king if enemy adjacent — no enemy is adjacent yet!
    // Even simpler: black king far away, white king at (7,4) with white pieces at (7,3) and (7,5), e2 (6,4) empty,
    // white bishop at (5,3)? No, white queen/rook on a2 can move to e2, OR black threatens to smother next turn.
    // White king is on (6,4), black rook is on (6,0), white pawn on (5,4) and (7,4), (6,5) occupied by white piece.
    // Moving white king away from the trap avoids 1-move smother by black rook sliding to (6,3).
    place(board, 0, 7, 'b', 'k');
    place(board, 6, 4, 'w', 'k');
    place(board, 5, 4, 'w', 'p');
    place(board, 7, 4, 'w', 'p');
    place(board, 6, 5, 'w', 'p');
    place(board, 6, 0, 'b', 'r'); // threatens (6,3) -> instant smother of white king at (6,4)!

    const state = createStateFromBoard(board, 'w');
    for (const diff of ['medium', 'hard'] as const) {
      const move = chooseBotMove(state, diff);
      expect(move).not.toBeNull();
      const afterWhite = applyMove(state, move!);
      // Ensure black does NOT have an immediate 1-move win after white's move
      const blackReplies = getAllLegalMoves(afterWhite);
      const blackHasMateIn1 = blackReplies.some((r) => applyMove(afterWhite, r).status === 'black_wins');
      expect(blackHasMateIn1).toBe(false);
    }
  });

  it('returns legal moves on alternative board dimensions', () => {
    const sizes: [number, number][] = [
      [6, 6],
      [10, 10],
      [12, 12],
      [6, 10],
    ];
    for (const [rows, cols] of sizes) {
      const state = createInitialState(rows, cols);
      const legal = getAllLegalMoves(state);
      const move = chooseBotMove(state, 'medium');
      expect(move).not.toBeNull();
      expect(legal.some((m) => movesEqual(m, move!))).toBe(true);
    }
  });
});
