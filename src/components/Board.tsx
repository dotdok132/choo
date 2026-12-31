import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  formatCoord,
  getLibertyInfo,
  previewMoveCaptures,
  type CapturedPiece,
  type Coord,
  type GameState,
  type GameStatus,
  type Move,
  type MoveRecord,
} from '../engine';
import { ChessPiece } from './ChessPiece';

export interface MoveEffect {
  id: number;
  record: MoveRecord;
  rookMove?: { from: Coord; to: Coord };
  outcome: GameStatus;
}

interface BoardProps {
  state: GameState;
  flipped: boolean;
  showLiberties: boolean;
  selected: Coord | null;
  legalMoves: Move[];
  interactive: boolean;
  moveEffect: MoveEffect | null;
  onSquareClick: (coord: Coord) => void;
}

interface PieceAnim {
  dx: number;
  dy: number;
  kind: 'slide' | 'knight' | 'promote';
}

interface ConfettiSpec {
  left: string;
  delay: string;
  duration: string;
  rotation: string;
  drift: string;
  color: string;
}

const CONFETTI_COLORS = ['#d97706', '#c62828', '#e9d97f', '#5c8f4f', '#2563eb', '#f59e0b'];

const CONFETTI_PIECES: ConfettiSpec[] = Array.from({ length: 26 }, (_, i) => {
  const left = 4 + ((i * 37) % 92);
  const delay = ((i * 7) % 10) * 0.055;
  const duration = 1.75 + ((i * 11) % 6) * 0.1;
  const rotation = (i % 2 === 0 ? 1 : -1) * (240 + ((i * 53) % 280));
  const drift = (i % 2 === 0 ? 1 : -1) * (12 + ((i * 13) % 34));
  return {
    left: `${left}%`,
    delay: `${delay.toFixed(2)}s`,
    duration: `${duration.toFixed(2)}s`,
    rotation: `${rotation}deg`,
    drift: `${drift}px`,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  };
});

const SPARK_ANGLES = [0, 60, 120, 180, 240, 300] as const;

function coordKey(c: Coord): string {
  return `${c.row},${c.col}`;
}

export function Board({
  state,
  flipped,
  showLiberties,
  selected,
  legalMoves,
  interactive,
  moveEffect,
  onSquareClick,
}: BoardProps) {
  const [hoveredTargetKey, setHoveredTargetKey] = useState<string | null>(null);
  const [expiredEffectId, setExpiredEffectId] = useState(0);
  const [expiredCalloutId, setExpiredCalloutId] = useState(0);
  const [expiredConfettiId, setExpiredConfettiId] = useState(0);

  const effectId = moveEffect?.id ?? 0;
  const activeEffect = moveEffect !== null && effectId !== expiredEffectId ? moveEffect : null;
  const isWinEffect =
    moveEffect !== null &&
    (moveEffect.outcome === 'white_wins' || moveEffect.outcome === 'black_wins');
  const enemyCaptureCount = moveEffect ? moveEffect.record.enemyCaptures.length : 0;
  const calloutText =
    moveEffect !== null && effectId !== expiredCalloutId
      ? isWinEffect
        ? 'Король задушен!'
        : enemyCaptureCount >= 2
          ? enemyCaptureCount === 2
            ? 'Двойное удушение! ×2'
            : `Мега удушение! ×${enemyCaptureCount}`
          : null
      : null;
  const showConfetti = moveEffect !== null && isWinEffect && effectId !== expiredConfettiId;

  useEffect(() => {
    if (!moveEffect) return;

    const currentId = moveEffect.id;
    const isWin = moveEffect.outcome === 'white_wins' || moveEffect.outcome === 'black_wins';
    const hasCallout = isWin || moveEffect.record.enemyCaptures.length >= 2;

    const activeTimer = window.setTimeout(() => {
      setExpiredEffectId(currentId);
    }, 680);

    const calloutTimer = hasCallout
      ? window.setTimeout(() => {
          setExpiredCalloutId(currentId);
        }, 1250)
      : undefined;

    const confettiTimer = isWin
      ? window.setTimeout(() => {
          setExpiredConfettiId(currentId);
        }, 2400)
      : undefined;

    return () => {
      window.clearTimeout(activeTimer);
      if (calloutTimer !== undefined) window.clearTimeout(calloutTimer);
      if (confettiTimer !== undefined) window.clearTimeout(confettiTimer);
    };
  }, [moveEffect]);

  const pieceAnims = useMemo(() => {
    const map = new Map<string, PieceAnim>();
    if (!activeEffect) return map;

    const toVisual = (coord: Coord) => ({
      row: flipped ? state.rows - 1 - coord.row : coord.row,
      col: flipped ? state.cols - 1 - coord.col : coord.col,
    });

    const { move, piece } = activeEffect.record;
    const fromV = toVisual(move.from);
    const toV = toVisual(move.to);
    map.set(coordKey(move.to), {
      dx: fromV.col - toV.col,
      dy: fromV.row - toV.row,
      kind: move.promotion ? 'promote' : piece === 'n' ? 'knight' : 'slide',
    });

    if (activeEffect.rookMove) {
      const rFromV = toVisual(activeEffect.rookMove.from);
      const rToV = toVisual(activeEffect.rookMove.to);
      map.set(coordKey(activeEffect.rookMove.to), {
        dx: rFromV.col - rToV.col,
        dy: rFromV.row - rToV.row,
        kind: 'slide',
      });
    }

    return map;
  }, [activeEffect, flipped, state.rows, state.cols]);

  const captureBursts = useMemo(() => {
    const map = new Map<string, CapturedPiece>();
    if (!activeEffect) return map;
    for (const cap of [
      ...activeEffect.record.enemyCaptures,
      ...activeEffect.record.selfCaptures,
    ]) {
      map.set(coordKey(cap.at), cap);
    }
    return map;
  }, [activeEffect]);

  const shakeClass = useMemo(() => {
    if (!activeEffect) return '';
    const allCaps = [
      ...activeEffect.record.enemyCaptures,
      ...activeEffect.record.selfCaptures,
    ];
    if (allCaps.length === 0) return '';
    const isHeavy =
      activeEffect.outcome === 'white_wins' ||
      activeEffect.outcome === 'black_wins' ||
      activeEffect.record.enemyCaptures.length >= 2 ||
      allCaps.some((cap) => cap.type === 'q');
    const parity = activeEffect.id % 2 === 0 ? 'a' : 'b';
    return isHeavy ? `board-frame--shake-heavy-${parity}` : `board-frame--shake-${parity}`;
  }, [activeEffect]);

  const rowIndices = useMemo(
    () =>
      Array.from({ length: state.rows }, (_, i) =>
        flipped ? state.rows - 1 - i : i,
      ),
    [state.rows, flipped],
  );

  const colIndices = useMemo(
    () =>
      Array.from({ length: state.cols }, (_, i) =>
        flipped ? state.cols - 1 - i : i,
      ),
    [state.cols, flipped],
  );

  const legalByTarget = useMemo(() => {
    const map = new Map<
      string,
      { move: Move; enemyCaptures: Coord[]; selfCaptures: Coord[] }
    >();
    for (const move of legalMoves) {
      const key = coordKey(move.to);
      if (map.has(key)) continue; // promotion targets share one square
      const preview = previewMoveCaptures(state, move);
      map.set(key, { move, ...preview });
    }
    return map;
  }, [state, legalMoves]);

  const hoveredEnemyCaptures = useMemo(() => {
    if (!hoveredTargetKey) return new Set<string>();
    const info = legalByTarget.get(hoveredTargetKey);
    if (!info) return new Set<string>();
    return new Set(info.enemyCaptures.map(coordKey));
  }, [hoveredTargetKey, legalByTarget]);

  const hoveredSelfCaptures = useMemo(() => {
    if (!hoveredTargetKey) return new Set<string>();
    const info = legalByTarget.get(hoveredTargetKey);
    if (!info) return new Set<string>();
    return new Set(info.selfCaptures.map(coordKey));
  }, [hoveredTargetKey, legalByTarget]);

  const lastFromKey = state.lastMove ? coordKey(state.lastMove.from) : null;
  const lastToKey = state.lastMove ? coordKey(state.lastMove.to) : null;
  const selectedKey = selected ? coordKey(selected) : null;

  return (
    <div
      className={shakeClass ? `board-frame ${shakeClass}` : 'board-frame'}
      style={{ '--board-cols': state.cols, '--board-rows': state.rows } as CSSProperties}
    >
      <div
        className="board-grid"
        data-density={Math.max(state.rows, state.cols) >= 10 ? 'compact' : 'normal'}
        style={{
          gridTemplateColumns: `repeat(${state.cols}, 1fr)`,
          gridTemplateRows: `repeat(${state.rows}, 1fr)`,
          aspectRatio: `${state.cols} / ${state.rows}`,
        }}
        role="grid"
        aria-label="Шахматная доска Choo"
        onMouseLeave={() => setHoveredTargetKey(null)}
      >
        {rowIndices.map((r, visualRow) =>
          colIndices.map((c, visualCol) => {
            const key = `${r},${c}`;
            const piece = state.board[r][c];
            const isLight = (r + c) % 2 === 0;
            const isSelected = key === selectedKey;
            const isLastMove = key === lastFromKey || key === lastToKey;
            const legalEntry = legalByTarget.get(key);
            const isLegal = Boolean(legalEntry);
            const willCaptureEnemy = legalEntry ? legalEntry.enemyCaptures.length > 0 : false;
            const willSelfCapture = legalEntry ? legalEntry.selfCaptures.length > 0 : false;
            const isPreviewEnemy = hoveredEnemyCaptures.has(key);
            const isPreviewSelf = hoveredSelfCaptures.has(key);

            const lib = piece && showLiberties ? getLibertyInfo(state.board, r, c) : null;
            const libCount = lib ? lib.liberties.length : 0;
            const libDanger = lib ? lib.inAtari && lib.enemyNeighbors.length > 0 : false;
            const libAtari = lib ? lib.inAtari && lib.enemyNeighbors.length === 0 : false;
            const libBoxedSafe = lib ? libCount === 0 && lib.enemyNeighbors.length === 0 : false;
            const kingInDanger =
              piece?.type === 'k'
                ? (() => {
                    const kLib = lib ?? getLibertyInfo(state.board, r, c);
                    return kLib ? kLib.inAtari && kLib.enemyNeighbors.length > 0 : false;
                  })()
                : false;

            const anim = pieceAnims.get(key);
            const burst = captureBursts.get(key);

            const showRankLabel = visualCol === 0;
            const showFileLabel = visualRow === state.rows - 1;
            const fileChar = String.fromCharCode('a'.charCodeAt(0) + c);
            const rankLabel = state.rows - r;

            const isSelectable = interactive && Boolean(piece && piece.color === state.turn);
            const classNames = [
              'square',
              isLight ? 'square--light' : 'square--dark',
              isLastMove ? 'square--last' : '',
              isSelected ? 'square--selected' : '',
              kingInDanger ? 'square--king-danger' : '',
              isPreviewEnemy ? 'square--preview-capture' : '',
              isPreviewSelf ? 'square--preview-self' : '',
              isSelectable ? 'square--selectable' : '',
              isLegal || isSelectable ? 'square--interactive' : '',
            ]
              .filter(Boolean)
              .join(' ');

            const squareLabel = [
              formatCoord(state.rows, { row: r, col: c }),
              piece ? `${piece.color === 'w' ? 'белая' : 'чёрная'} фигура` : 'пусто',
              lib ? `дыханий: ${libCount}` : '',
              willCaptureEnemy ? 'удушает фигуру соперника' : '',
              willSelfCapture ? 'жертвует свою фигуру' : '',
            ]
              .filter(Boolean)
              .join(', ');

            return (
              <button
                key={key}
                type="button"
                className={classNames}
                aria-label={squareLabel}
                onClick={() => onSquareClick({ row: r, col: c })}
                onMouseEnter={() => {
                  if (isLegal) setHoveredTargetKey(key);
                  else setHoveredTargetKey(null);
                }}
                onFocus={() => {
                  if (isLegal) setHoveredTargetKey(key);
                }}
                onBlur={() => setHoveredTargetKey(null)}
              >
                {showRankLabel && (
                  <span className="coord coord--rank" aria-hidden="true">
                    {rankLabel}
                  </span>
                )}
                {showFileLabel && (
                  <span className="coord coord--file" aria-hidden="true">
                    {fileChar}
                  </span>
                )}

                {piece && (
                  <span
                    key={`${piece.color}-${piece.type}`}
                    className={
                      anim ? `piece-slot piece-slot--${anim.kind}` : 'piece-slot'
                    }
                    style={
                      anim
                        ? ({
                            '--move-dx': anim.dx,
                            '--move-dy': anim.dy,
                          } as CSSProperties)
                        : undefined
                    }
                  >
                    <ChessPiece color={piece.color} type={piece.type} className="square-piece" />
                  </span>
                )}

                {burst && activeEffect && (
                  <span
                    key={`burst-${activeEffect.id}-${key}`}
                    className={[
                      'capture-burst',
                      burst.type === 'k'
                        ? 'capture-burst--king'
                        : burst.selfCaptured
                          ? 'capture-burst--self'
                          : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-hidden="true"
                  >
                    <span className="capture-ring" />
                    <ChessPiece
                      color={burst.color}
                      type={burst.type}
                      className="capture-ghost-piece"
                    />
                    {SPARK_ANGLES.map((angle) => (
                      <span
                        key={angle}
                        className="capture-spark"
                        style={{ '--spark-angle': `${angle}deg` } as CSSProperties}
                      />
                    ))}
                    <span className="capture-float">
                      {burst.type === 'k' ? 'МАТ!' : burst.selfCaptured ? '−1' : '×'}
                    </span>
                  </span>
                )}

                {lib && (
                  <span
                    className={[
                      'liberty-badge',
                      libDanger ? 'liberty-badge--danger' : '',
                      libAtari ? 'liberty-badge--warn' : '',
                      libBoxedSafe ? 'liberty-badge--safe-zero' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    title={
                      libDanger
                        ? 'Опасно! 1 дыхание, враг рядом'
                        : libBoxedSafe
                          ? '0 дыханий, но рядом только свои'
                          : `Дыханий: ${libCount}`
                    }
                    aria-hidden="true"
                  >
                    {libCount}
                  </span>
                )}

                {isLegal && (
                  <span
                    className={[
                      'move-hint',
                      willCaptureEnemy && willSelfCapture
                        ? 'move-hint--trade'
                        : willCaptureEnemy
                          ? 'move-hint--capture'
                          : willSelfCapture
                            ? 'move-hint--suicide'
                            : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          }),
        )}
      </div>

      {calloutText && (
        <div
          key={`callout-${moveEffect?.id ?? 0}`}
          className="board-callout"
          aria-hidden="true"
        >
          {calloutText}
        </div>
      )}

      {showConfetti && (
        <div key={`confetti-${effectId}`} className="confetti-layer" aria-hidden="true">
          {CONFETTI_PIECES.map((spec, idx) => (
            <span
              key={idx}
              className="confetti-piece"
              style={
                {
                  '--cx': spec.left,
                  '--cdelay': spec.delay,
                  '--cdur': spec.duration,
                  '--crot': spec.rotation,
                  '--cdrift': spec.drift,
                  '--ccolor': spec.color,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
