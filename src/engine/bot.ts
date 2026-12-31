import {
  applyMoveUnchecked,
  findKing,
  getLibertyInfo,
  getPseudoLegalMovesForSquare,
  oppositeColor,
} from './rules';
import type { Color, Coord, GameState, Move, PieceType } from './types';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

const PIECE_VALUE: Record<PieceType, number> = {
  p: 100,
  n: 360,
  b: 310,
  r: 480,
  q: 880,
  k: 10000,
};

const WIN_SCORE = 100000;

function manhattan(a: Coord, b: Coord): number {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
}

export function evaluateState(state: GameState, perspective: Color, ply = 0): number {
  if (state.status === 'white_wins') {
    const score = WIN_SCORE - ply * 10;
    return perspective === 'w' ? score : -score;
  }
  if (state.status === 'black_wins') {
    const score = WIN_SCORE - ply * 10;
    return perspective === 'b' ? score : -score;
  }
  if (state.status === 'draw') {
    return 0;
  }

  const { board, rows, cols } = state;
  const enemyColor = oppositeColor(perspective);
  const myKing = findKing(board, perspective);
  const enemyKing = findKing(board, enemyColor);
  const centerR = (rows - 1) / 2;
  const centerC = (cols - 1) / 2;

  let score = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const piece = board[r][c];
      if (!piece) continue;

      const sign = piece.color === perspective ? 1 : -1;
      const lib = getLibertyInfo(board, r, c);
      if (!lib) continue;

      const libCount = lib.liberties.length;
      const enemyAdj = lib.enemyNeighbors.length;

      if (piece.type === 'k') {
        let kingScore = 0;
        if (libCount === 1 && enemyAdj > 0) {
          kingScore -= 450;
        } else if (libCount === 1) {
          kingScore -= 180;
        } else if (libCount === 0) {
          // Boxed in by friends only: slightly vulnerable to smothered mate
          kingScore -= 90;
        } else {
          kingScore += 30 * libCount;
        }
        kingScore -= enemyAdj * 120;
        score += sign * kingScore;
        continue;
      }

      const val = PIECE_VALUE[piece.type];
      let pieceScore = val;

      // Liberty safety for non-king pieces
      if (libCount === 1 && enemyAdj > 0) {
        pieceScore -= val * 0.45;
      } else if (libCount === 1) {
        pieceScore -= val * 0.12;
      } else {
        pieceScore += 8 * libCount;
      }

      // Slight central control bonus
      const distCenter = Math.abs(r - centerR) + Math.abs(c - centerC);
      const centerRadius = (rows + cols) / 4;
      pieceScore += Math.max(0, centerRadius - distCenter * 0.6) * 4;

      // Pawn advancement bonus
      if (piece.type === 'p') {
        const progress = piece.color === 'w' ? rows - 1 - r : r;
        pieceScore += progress * 9;
      }

      // Pressure toward enemy king (knights/rooks/queens especially)
      const targetKing = piece.color === perspective ? enemyKing : myKing;
      if (targetKing) {
        const dist = manhattan({ row: r, col: c }, targetKing);
        if (dist === 1) {
          pieceScore += piece.type === 'p' ? 28 : 42;
        } else if (dist <= 3) {
          pieceScore += (4 - dist) * (piece.type === 'n' ? 14 : 8);
        }
      }

      score += sign * pieceScore;
    }
  }

  return score;
}

interface ScoredCandidate {
  move: Move;
  nextState: GameState;
  orderScore: number;
}

function generateOrderedMoves(state: GameState): ScoredCandidate[] {
  const enemyKing = findKing(state.board, oppositeColor(state.turn));
  const candidates: ScoredCandidate[] = [];

  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const piece = state.board[r][c];
      if (!piece || piece.color !== state.turn) continue;
      const pseudo = getPseudoLegalMovesForSquare(state, r, c);
      for (const move of pseudo) {
        const { nextState, ownKingSuffocated, record } = applyMoveUnchecked(state, move);
        if (ownKingSuffocated) continue;

        let orderScore = 0;
        if (nextState.status === 'white_wins' || nextState.status === 'black_wins') {
          orderScore += 1000000;
        }
        for (const cap of record.enemyCaptures) {
          orderScore += PIECE_VALUE[cap.type] * 20;
        }
        for (const cap of record.selfCaptures) {
          orderScore -= PIECE_VALUE[cap.type] * 12;
        }
        if (move.promotion) {
          orderScore += PIECE_VALUE[move.promotion] * 5;
        }
        if (enemyKing && manhattan(move.to, enemyKing) === 1) {
          orderScore += 500;
        }

        candidates.push({ move, nextState, orderScore });
      }
    }
  }

  candidates.sort((a, b) => b.orderScore - a.orderScore);
  return candidates;
}

interface SearchContext {
  deadline: number;
  aborted: boolean;
  nodes: number;
}

function alphabeta(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  perspective: Color,
  ply: number,
  ctx: SearchContext,
): number {
  ctx.nodes++;
  if ((ctx.nodes & 31) === 0 && Date.now() >= ctx.deadline) {
    ctx.aborted = true;
    return evaluateState(state, perspective, ply);
  }

  if (depth === 0 || state.status !== 'playing') {
    return evaluateState(state, perspective, ply);
  }

  const candidates = generateOrderedMoves(state);
  if (candidates.length === 0) {
    return evaluateState(state, perspective, ply);
  }

  if (maximizing) {
    let best = -Infinity;
    for (const cand of candidates) {
      const val = alphabeta(cand.nextState, depth - 1, alpha, beta, false, perspective, ply + 1, ctx);
      if (ctx.aborted) return best === -Infinity ? val : best;
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const cand of candidates) {
    const val = alphabeta(cand.nextState, depth - 1, alpha, beta, true, perspective, ply + 1, ctx);
    if (ctx.aborted) return best === Infinity ? val : best;
    if (val < best) best = val;
    if (val < beta) beta = val;
    if (beta <= alpha) break;
  }
  return best;
}

function searchAtDepth(
  candidates: ScoredCandidate[],
  depth: number,
  perspective: Color,
  ctx: SearchContext,
): { move: Move; score: number }[] {
  const results: { move: Move; score: number }[] = [];
  let alpha = -Infinity;
  const beta = Infinity;

  for (const cand of candidates) {
    const score = alphabeta(
      cand.nextState,
      depth - 1,
      alpha,
      beta,
      false,
      perspective,
      1,
      ctx,
    );
    if (ctx.aborted) break;
    results.push({ move: cand.move, score });
    if (score > alpha) alpha = score;
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

export function chooseBotMove(state: GameState, difficulty: BotDifficulty): Move | null {
  if (state.status !== 'playing') return null;

  const candidates = generateOrderedMoves(state);
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0].move;

  // Immediate forced win? Take it right away on every difficulty.
  if (candidates[0].nextState.status === 'white_wins' || candidates[0].nextState.status === 'black_wins') {
    return candidates[0].move;
  }

  const perspective = state.turn;

  if (difficulty === 'easy') {
    const scored = candidates
      .map((cand) => ({
        move: cand.move,
        score: evaluateState(cand.nextState, perspective, 1),
      }))
      .sort((a, b) => b.score - a.score);

    const bestScore = scored[0].score;
    const window = 65;
    const pool = scored.filter((s) => s.score >= bestScore - window).slice(0, 5);
    return pool[Math.floor(Math.random() * pool.length)].move;
  }

  if (difficulty === 'medium') {
    const ctx: SearchContext = {
      deadline: Date.now() + 350,
      aborted: false,
      nodes: 0,
    };
    const depth1 = searchAtDepth(candidates, 1, perspective, {
      deadline: Date.now() + 200,
      aborted: false,
      nodes: 0,
    });
    const depth2 = searchAtDepth(candidates, 2, perspective, ctx);
    if (!ctx.aborted && depth2.length > 0) {
      return depth2[0].move;
    }
    return depth1[0]?.move ?? candidates[0].move;
  }

  // 'hard': iterative deepening up to depth 3 within 600ms budget
  const deadline = Date.now() + 600;
  let bestMove = candidates[0].move;
  let ordered = candidates;

  for (let depth = 1; depth <= 3; depth++) {
    const ctx: SearchContext = { deadline, aborted: false, nodes: 0 };
    const results = searchAtDepth(ordered, depth, perspective, ctx);
    if (results.length > 0 && !ctx.aborted) {
      bestMove = results[0].move;
      if (results[0].score >= WIN_SCORE - 200) {
        break;
      }
      // Reorder candidates for the next iteration
      const byKey = new Map<string, number>();
      for (const r of results) {
        byKey.set(
          `${r.move.from.row},${r.move.from.col}-${r.move.to.row},${r.move.to.col}-${r.move.promotion ?? ''}`,
          r.score,
        );
      }
      ordered = [...ordered].sort((a, b) => {
        const ka = `${a.move.from.row},${a.move.from.col}-${a.move.to.row},${a.move.to.col}-${a.move.promotion ?? ''}`;
        const kb = `${b.move.from.row},${b.move.from.col}-${b.move.to.row},${b.move.to.col}-${b.move.promotion ?? ''}`;
        return (byKey.get(kb) ?? -Infinity) - (byKey.get(ka) ?? -Infinity);
      });
    } else if (depth === 1 && results.length > 0) {
      bestMove = results[0].move;
      break;
    } else {
      break;
    }
  }

  return bestMove;
}
