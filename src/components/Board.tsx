import { useMemo, useState, type CSSProperties } from 'react';
import {
  formatCoord,
  getLibertyInfo,
  previewMoveCaptures,
  type Coord,
  type GameState,
  type Move,
} from '../engine';
import { ChessPiece } from './ChessPiece';

interface BoardProps {
  state: GameState;
  flipped: boolean;
  showLiberties: boolean;
  selected: Coord | null;
  legalMoves: Move[];
  interactive: boolean;
  onSquareClick: (coord: Coord) => void;
}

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
  onSquareClick,
}: BoardProps) {
  const [hoveredTargetKey, setHoveredTargetKey] = useState<string | null>(null);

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
      className="board-frame"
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

            const showRankLabel = visualCol === 0;
            const showFileLabel = visualRow === state.rows - 1;
            const fileChar = String.fromCharCode('a'.charCodeAt(0) + c);
            const rankLabel = state.rows - r;

            const classNames = [
              'square',
              isLight ? 'square--light' : 'square--dark',
              isLastMove ? 'square--last' : '',
              isSelected ? 'square--selected' : '',
              isPreviewEnemy ? 'square--preview-capture' : '',
              isPreviewSelf ? 'square--preview-self' : '',
              interactive && (isLegal || (piece && piece.color === state.turn))
                ? 'square--interactive'
                : '',
            ]
              .filter(Boolean)
              .join(' ');

            const squareLabel = [
              formatCoord(state.rows, { row: r, col: c }),
              piece ? `${piece.color === 'w' ? 'белая' : 'чёрная'} фигура` : 'пусто',
              lib ? `дыханий: ${libCount}` : '',
              willCaptureEnemy ? 'удушает фигуру соперника' : '',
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
                  <ChessPiece color={piece.color} type={piece.type} className="square-piece" />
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
                      willCaptureEnemy ? 'move-hint--capture' : '',
                      !willCaptureEnemy && willSelfCapture ? 'move-hint--suicide' : '',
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
    </div>
  );
}
