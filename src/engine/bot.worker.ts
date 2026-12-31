import { chooseBotMove, type BotDifficulty } from './bot';
import type { GameState, Move } from './types';

export interface BotWorkerRequest {
  requestId: number;
  state: GameState;
  difficulty: BotDifficulty;
}

export interface BotWorkerResponse {
  requestId: number;
  move: Move | null;
}

const workerScope = self as unknown as Worker;

workerScope.addEventListener('message', (event: MessageEvent<BotWorkerRequest>) => {
  const { requestId, state, difficulty } = event.data;
  const move = chooseBotMove(state, difficulty);
  const response: BotWorkerResponse = { requestId, move };
  workerScope.postMessage(response);
});
