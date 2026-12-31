import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  applyMove,
  chooseBotMove,
  createInitialState,
  findKing,
  getLegalMovesForSquare,
  getLibertyInfo,
  oppositeColor,
  type Board as BoardGrid,
  type BotDifficulty,
  type Color,
  type Coord,
  type GameState,
  type Move,
  type PieceType,
  type PromotionType,
} from './engine';
import type { BotWorkerRequest, BotWorkerResponse } from './engine/bot.worker';
import { Board, type MoveEffect } from './components/Board';
import { ChessPiece } from './components/ChessPiece';
import { PromotionDialog } from './components/PromotionDialog';
import { RulesDialog } from './components/RulesDialog';
import {
  playAtariSound,
  playCaptureSound,
  playCastleSound,
  playDrawSound,
  playLoseSound,
  playMoveSound,
  playPromoteSound,
  playSelectSound,
  playUndoSound,
  playWinSound,
} from './utils/sound';

type GameMode = 'bot' | 'local';

interface BoardSize {
  rows: number;
  cols: number;
}

const BOARD_PRESETS: readonly { label: string; rows: number; cols: number }[] = [
  { label: '6×6', rows: 6, cols: 6 },
  { label: '8×8', rows: 8, cols: 8 },
  { label: '10×10', rows: 10, cols: 10 },
  { label: '12×12', rows: 12, cols: 12 },
];

const DIMENSION_OPTIONS = [5, 6, 7, 8, 9, 10, 11, 12] as const;

function clampDimension(value: number): number {
  return Math.min(12, Math.max(5, Math.round(value)));
}

function computeCastlingRookMove(
  prevBoard: BoardGrid,
  move: Move,
): { from: Coord; to: Coord } | undefined {
  if (!move.castling) return undefined;
  const step = move.castling === 'kingside' ? 1 : -1;
  const row = prevBoard[move.from.row];
  for (let c = move.from.col + step; c >= 0 && c < row.length; c += step) {
    const cell = row[c];
    if (!cell) continue;
    if (cell.type === 'r') {
      const rookToCol = move.castling === 'kingside' ? move.to.col - 1 : move.to.col + 1;
      return {
        from: { row: move.from.row, col: c },
        to: { row: move.from.row, col: rookToCol },
      };
    }
    return undefined;
  }
  return undefined;
}

const PIECE_ORDER: Record<PieceType, number> = {
  q: 0,
  r: 1,
  b: 2,
  n: 3,
  p: 4,
  k: 5,
};

function sortCaptured(pieces: PieceType[]): PieceType[] {
  return [...pieces].sort((a, b) => PIECE_ORDER[a] - PIECE_ORDER[b]);
}

function getStatusText(state: GameState, botThinking: boolean, mode: GameMode, playerColor: Color): string {
  if (state.status === 'white_wins') return 'Белые победили! Король чёрных задушен.';
  if (state.status === 'black_wins') return 'Чёрные победили! Король белых задушен.';
  if (state.status === 'draw') return 'Ничья — у соперника нет легальных ходов.';
  if (botThinking) return 'Бот думает…';
  const sideLabel = state.turn === 'w' ? 'Ход белых' : 'Ход чёрных';
  if (mode === 'bot') {
    return state.turn === playerColor ? `${sideLabel} (ваш ход)` : `${sideLabel} (бот)`;
  }
  return sideLabel;
}

export function App() {
  const [boardSize, setBoardSize] = useState<BoardSize>({ rows: 8, cols: 8 });
  const [customSizeOpen, setCustomSizeOpen] = useState(false);
  const [draftCols, setDraftCols] = useState(8);
  const [draftRows, setDraftRows] = useState(8);
  const [history, setHistory] = useState<GameState[]>(() => [createInitialState(8, 8)]);
  const [mode, setMode] = useState<GameMode>('bot');
  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [difficulty, setDifficulty] = useState<BotDifficulty>('medium');
  const [flipped, setFlipped] = useState(false);
  const [showLiberties, setShowLiberties] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [selected, setSelected] = useState<Coord | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<Move[] | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [botThinking, setBotThinking] = useState(false);
  const [moveEffect, setMoveEffect] = useState<MoveEffect | null>(null);

  const botTimerRef = useRef<number | null>(null);
  const botWorkerRef = useRef<Worker | null>(null);
  const botReqIdRef = useRef(0);
  const historyEndRef = useRef<HTMLDivElement>(null);
  const effectIdRef = useRef(0);
  const soundEnabledRef = useRef(soundEnabled);
  const modeRef = useRef(mode);
  const playerColorRef = useRef(playerColor);

  soundEnabledRef.current = soundEnabled;
  modeRef.current = mode;
  playerColorRef.current = playerColor;

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    const worker = new Worker(new URL('./engine/bot.worker.ts', import.meta.url), {
      type: 'module',
    });
    botWorkerRef.current = worker;
    return () => {
      worker.terminate();
      botWorkerRef.current = null;
    };
  }, []);

  const currentState = history[history.length - 1];
  const botColor = oppositeColor(playerColor);
  const isHumanTurn =
    currentState.status === 'playing' && (mode === 'local' || currentState.turn === playerColor);

  const clearBotTimer = useCallback(() => {
    botReqIdRef.current += 1;
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    setBotThinking(false);
  }, []);

  const legalMoves = useMemo(() => {
    if (!selected || !isHumanTurn) return [];
    return getLegalMovesForSquare(currentState, selected.row, selected.col);
  }, [currentState, selected, isHumanTurn]);

  const triggerMoveFeedback = useCallback((prevState: GameState, nextState: GameState) => {
    const record = nextState.moveHistory[nextState.moveHistory.length - 1];
    if (!record) return;

    const rookMove = computeCastlingRookMove(prevState.board, record.move);
    effectIdRef.current += 1;
    setMoveEffect({
      id: effectIdRef.current,
      record,
      rookMove,
      outcome: nextState.status,
    });

    if (!soundEnabledRef.current) return;

    if (record.move.castling) {
      playCastleSound();
    } else if (record.move.promotion) {
      playPromoteSound();
    } else {
      playMoveSound(record.piece === 'n');
    }

    if (record.enemyCaptures.length > 0) {
      playCaptureSound(record.enemyCaptures.length, false);
    } else if (record.selfCaptures.length > 0) {
      playCaptureSound(record.selfCaptures.length, true);
    }

    if (nextState.status === 'white_wins' || nextState.status === 'black_wins') {
      const winner: Color = nextState.status === 'white_wins' ? 'w' : 'b';
      const humanWon = modeRef.current === 'local' || winner === playerColorRef.current;
      if (humanWon) {
        playWinSound(0.12);
      } else {
        playLoseSound(0.12);
      }
    } else if (nextState.status === 'draw') {
      playDrawSound(0.1);
    } else {
      const anyKingInDanger = (['w', 'b'] as const).some((c) => {
        const kingCoord = findKing(nextState.board, c);
        if (!kingCoord) return false;
        const info = getLibertyInfo(nextState.board, kingCoord.row, kingCoord.col);
        return Boolean(info && info.inAtari && info.enemyNeighbors.length > 0);
      });
      if (anyKingInDanger) {
        playAtariSound(0.09);
      }
    }
  }, []);

  const commitMove = useCallback(
    (move: Move) => {
      const next = applyMove(currentState, move);
      setHistory((prev) => (prev[prev.length - 1] === currentState ? [...prev, next] : prev));
      triggerMoveFeedback(currentState, next);
      setSelected(null);
      setPendingPromotion(null);
    },
    [currentState, triggerMoveFeedback],
  );

  // Bot turn scheduler (offloaded to Web Worker so animations stay smooth)
  useEffect(() => {
    if (
      mode !== 'bot' ||
      currentState.status !== 'playing' ||
      currentState.turn !== botColor
    ) {
      setBotThinking(false);
      return;
    }

    setBotThinking(true);
    const snapshot = currentState;
    const lastRecord = snapshot.moveHistory[snapshot.moveHistory.length - 1];
    const hadCapture = Boolean(
      lastRecord && (lastRecord.enemyCaptures.length > 0 || lastRecord.selfCaptures.length > 0),
    );
    const minDelayMs = hadCapture ? 460 : 260;
    const startedAt = performance.now();
    const requestId = (botReqIdRef.current += 1);
    let cancelled = false;

    const applyBotChoice = (move: Move | null) => {
      if (cancelled || botReqIdRef.current !== requestId) return;
      setBotThinking(false);
      if (move) {
        const next = applyMove(snapshot, move);
        setHistory((prev) => (prev[prev.length - 1] === snapshot ? [...prev, next] : prev));
        triggerMoveFeedback(snapshot, next);
      }
    };

    const worker = botWorkerRef.current;
    if (worker) {
      const handleMessage = (event: MessageEvent<BotWorkerResponse>) => {
        if (event.data.requestId !== requestId || cancelled) return;
        worker.removeEventListener('message', handleMessage);
        const remaining = Math.max(0, minDelayMs - (performance.now() - startedAt));
        if (remaining === 0) {
          applyBotChoice(event.data.move);
        } else {
          const timer = window.setTimeout(() => {
            botTimerRef.current = null;
            applyBotChoice(event.data.move);
          }, remaining);
          botTimerRef.current = timer;
        }
      };

      worker.addEventListener('message', handleMessage);
      const payload: BotWorkerRequest = { requestId, state: snapshot, difficulty };
      worker.postMessage(payload);

      return () => {
        cancelled = true;
        botReqIdRef.current += 1;
        worker.removeEventListener('message', handleMessage);
        if (botTimerRef.current !== null) {
          window.clearTimeout(botTimerRef.current);
          botTimerRef.current = null;
        }
      };
    }

    const timer = window.setTimeout(() => {
      botTimerRef.current = null;
      const move = chooseBotMove(snapshot, difficulty);
      applyBotChoice(move);
    }, minDelayMs);

    botTimerRef.current = timer;
    return () => {
      cancelled = true;
      botReqIdRef.current += 1;
      window.clearTimeout(timer);
      if (botTimerRef.current === timer) {
        botTimerRef.current = null;
      }
    };
  }, [mode, currentState, botColor, difficulty, triggerMoveFeedback]);

  // Auto-scroll move history to latest move
  useEffect(() => {
    historyEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [currentState.moveHistory.length]);

  const resetGame = useCallback(
    (options?: { flip?: boolean; size?: BoardSize }) => {
      clearBotTimer();
      const target = options?.size ?? boardSize;
      setHistory([createInitialState(target.rows, target.cols)]);
      setSelected(null);
      setPendingPromotion(null);
      setMoveEffect(null);
      if (typeof options?.flip === 'boolean') {
        setFlipped(options.flip);
      }
    },
    [clearBotTimer, boardSize],
  );

  const handlePresetSize = (rows: number, cols: number) => {
    setBoardSize({ rows, cols });
    setDraftCols(cols);
    setDraftRows(rows);
    setCustomSizeOpen(false);
    resetGame({ size: { rows, cols } });
  };

  const handleCustomSizeSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cols = clampDimension(draftCols);
    const rows = clampDimension(draftRows);
    setDraftCols(cols);
    setDraftRows(rows);
    setBoardSize({ rows, cols });
    resetGame({ size: { rows, cols } });
  };

  const handleModeChange = (nextMode: GameMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    resetGame({ flip: nextMode === 'bot' ? playerColor === 'b' : false });
  };

  const handleColorChange = (nextColor: Color) => {
    if (nextColor === playerColor) return;
    setPlayerColor(nextColor);
    resetGame({ flip: nextColor === 'b' });
  };

  const handleUndo = () => {
    clearBotTimer();
    setSelected(null);
    setPendingPromotion(null);
    setMoveEffect(null);
    if (soundEnabled && history.length > 1) {
      playUndoSound();
    }
    setHistory((prev) => {
      if (prev.length <= 1) return prev;
      if (mode === 'bot' && prev.length >= 3 && prev[prev.length - 1].turn === playerColor) {
        return prev.slice(0, -2);
      }
      return prev.slice(0, -1);
    });
  };

  const handleSquareClick = (coord: Coord) => {
    if (!isHumanTurn) return;

    const matchingMoves = legalMoves.filter(
      (m) => m.to.row === coord.row && m.to.col === coord.col,
    );

    if (matchingMoves.length > 0) {
      if (matchingMoves.length > 1 && matchingMoves[0].promotion) {
        setPendingPromotion(matchingMoves);
      } else {
        commitMove(matchingMoves[0]);
      }
      return;
    }

    const clickedPiece = currentState.board[coord.row][coord.col];
    if (clickedPiece && clickedPiece.color === currentState.turn) {
      if (selected && selected.row === coord.row && selected.col === coord.col) {
        setSelected(null);
      } else {
        setSelected(coord);
        if (soundEnabled) {
          playSelectSound();
        }
      }
    } else {
      setSelected(null);
    }
  };

  const handlePromotionSelect = (pieceType: PromotionType) => {
    if (!pendingPromotion) return;
    const chosen = pendingPromotion.find((m) => m.promotion === pieceType);
    if (chosen) commitMove(chosen);
    else setPendingPromotion(null);
  };

  // Group move history into pairs (1. white  black)
  const movePairs = useMemo(() => {
    const pairs: { number: number; white: string; black?: string }[] = [];
    const list = currentState.moveHistory;
    for (let i = 0; i < list.length; i += 2) {
      pairs.push({
        number: Math.floor(i / 2) + 1,
        white: list[i].notation,
        black: list[i + 1]?.notation,
      });
    }
    return pairs;
  }, [currentState.moveHistory]);

  const statusText = getStatusText(currentState, botThinking, mode, playerColor);
  const statusTone =
    currentState.status === 'white_wins' || currentState.status === 'black_wins'
      ? 'status-banner--win'
      : currentState.status === 'draw'
        ? 'status-banner--draw'
        : '';

  const capturedWhite = useMemo(() => sortCaptured(currentState.captured.w), [currentState.captured.w]);
  const capturedBlack = useMemo(() => sortCaptured(currentState.captured.b), [currentState.captured.b]);

  const isPresetSize = BOARD_PRESETS.some(
    (preset) => preset.rows === boardSize.rows && preset.cols === boardSize.cols,
  );

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <h1 className="brand-title">Choo</h1>
          <span className="brand-tagline">
            Шахматы + Го · {currentState.cols}×{currentState.rows}
          </span>
        </div>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => setRulesOpen(true)}
        >
          Правила
        </button>
      </header>

      <main className="game-layout">
        <section className="board-column" aria-label="Игровая доска">
          <div
            className={`status-banner ${statusTone} ${botThinking ? 'status-banner--thinking' : ''}`}
            role="status"
            aria-live="polite"
          >
            <span
              className={`turn-dot ${
                currentState.turn === 'w' ? 'turn-dot--white' : 'turn-dot--black'
              }`}
              aria-hidden="true"
            />
            <span>{statusText}</span>
          </div>

          <Board
            state={currentState}
            flipped={flipped}
            showLiberties={showLiberties}
            selected={selected}
            legalMoves={legalMoves}
            interactive={isHumanTurn}
            moveEffect={moveEffect}
            onSquareClick={handleSquareClick}
          />

          <div className="captured-panel">
            <div className="captured-row">
              <span className="captured-label">Задушены чёрные:</span>
              <div className="captured-pieces">
                {capturedBlack.length === 0 ? (
                  <span className="captured-empty">—</span>
                ) : (
                  capturedBlack.map((t, idx) => (
                    <ChessPiece key={`b-${idx}`} color="b" type={t} className="captured-piece" />
                  ))
                )}
              </div>
            </div>
            <div className="captured-row">
              <span className="captured-label">Задушены белые:</span>
              <div className="captured-pieces">
                {capturedWhite.length === 0 ? (
                  <span className="captured-empty">—</span>
                ) : (
                  capturedWhite.map((t, idx) => (
                    <ChessPiece key={`w-${idx}`} color="w" type={t} className="captured-piece" />
                  ))
                )}
              </div>
            </div>
          </div>
        </section>

        <aside className="side-panel" aria-label="Настройки и история ходов">
          <div className="panel-card controls-card">
            <div className="control-group">
              <span className="control-label">Режим</span>
              <div className="segmented">
                <button
                  type="button"
                  className={`seg-btn ${mode === 'bot' ? 'is-active' : ''}`}
                  onClick={() => handleModeChange('bot')}
                >
                  Против бота
                </button>
                <button
                  type="button"
                  className={`seg-btn ${mode === 'local' ? 'is-active' : ''}`}
                  onClick={() => handleModeChange('local')}
                >
                  Вдвоём
                </button>
              </div>
            </div>

            <div className="control-group">
              <span className="control-label">Размер доски</span>
              <div className="segmented segmented--sizes">
                {BOARD_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className={`seg-btn ${
                      !customSizeOpen &&
                      boardSize.rows === preset.rows &&
                      boardSize.cols === preset.cols
                        ? 'is-active'
                        : ''
                    }`}
                    onClick={() => handlePresetSize(preset.rows, preset.cols)}
                  >
                    {preset.label}
                  </button>
                ))}
                <button
                  type="button"
                  className={`seg-btn ${customSizeOpen || !isPresetSize ? 'is-active' : ''}`}
                  aria-expanded={customSizeOpen}
                  aria-controls="custom-board-size-form"
                  onClick={() => setCustomSizeOpen((open) => !open)}
                >
                  Свой
                </button>
              </div>

              {customSizeOpen && (
                <form
                  id="custom-board-size-form"
                  className="custom-size-form"
                  onSubmit={handleCustomSizeSubmit}
                >
                  <div className="custom-size-fields">
                    <div className="custom-size-field">
                      <label htmlFor="board-cols">Ширина</label>
                      <select
                        id="board-cols"
                        name="cols"
                        className="size-select"
                        value={draftCols}
                        onChange={(e) => setDraftCols(Number(e.target.value))}
                      >
                        {DIMENSION_OPTIONS.map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="custom-size-field">
                      <label htmlFor="board-rows">Высота</label>
                      <select
                        id="board-rows"
                        name="rows"
                        className="size-select"
                        value={draftRows}
                        onChange={(e) => setDraftRows(Number(e.target.value))}
                      >
                        {DIMENSION_OPTIONS.map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <button type="submit" className="btn btn--secondary custom-size-apply">
                    Применить
                  </button>
                </form>
              )}
            </div>

            {mode === 'bot' && (
              <>
                <div className="control-group">
                  <span className="control-label">Ваш цвет</span>
                  <div className="segmented">
                    <button
                      type="button"
                      className={`seg-btn ${playerColor === 'w' ? 'is-active' : ''}`}
                      onClick={() => handleColorChange('w')}
                    >
                      Белые
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${playerColor === 'b' ? 'is-active' : ''}`}
                      onClick={() => handleColorChange('b')}
                    >
                      Чёрные
                    </button>
                  </div>
                </div>

                <div className="control-group">
                  <span className="control-label">Сложность бота</span>
                  <div className="segmented">
                    <button
                      type="button"
                      className={`seg-btn ${difficulty === 'easy' ? 'is-active' : ''}`}
                      onClick={() => setDifficulty('easy')}
                    >
                      Лёгкий
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${difficulty === 'medium' ? 'is-active' : ''}`}
                      onClick={() => setDifficulty('medium')}
                    >
                      Средний
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${difficulty === 'hard' ? 'is-active' : ''}`}
                      onClick={() => setDifficulty('hard')}
                    >
                      Сложный
                    </button>
                  </div>
                </div>
              </>
            )}

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={showLiberties}
                onChange={(e) => setShowLiberties(e.target.checked)}
              />
              <span>Показывать дыхания</span>
            </label>

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
              />
              <span>Звук</span>
            </label>

            <div className="action-buttons">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={handleUndo}
                disabled={history.length <= 1}
              >
                Отменить ход
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  setMoveEffect(null);
                  setFlipped((f) => !f);
                }}
              >
                Перевернуть
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => resetGame()}
              >
                Новая игра
              </button>
            </div>
          </div>

          <div className="panel-card history-card">
            <h2 className="panel-title">История ходов</h2>
            <div className="move-history">
              {movePairs.length === 0 ? (
                <p className="history-empty">Ходов пока нет.</p>
              ) : (
                <ol className="history-list">
                  {movePairs.map((pair) => (
                    <li key={pair.number} className="history-row">
                      <span className="history-num">{pair.number}.</span>
                      <span className="history-move">{pair.white}</span>
                      <span className="history-move">{pair.black ?? ''}</span>
                    </li>
                  ))}
                </ol>
              )}
              <div ref={historyEndRef} />
            </div>
          </div>
        </aside>
      </main>

      <PromotionDialog
        open={pendingPromotion !== null}
        color={currentState.turn}
        onSelect={handlePromotionSelect}
        onCancel={() => setPendingPromotion(null)}
      />

      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
