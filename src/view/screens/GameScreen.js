import { mountTightropeGame } from '../../logic/hooks/useTightropeGame.js';
import { createHud } from '../components/Hud.js';
import { createGameOverOverlay } from '../components/GameOverOverlay.js';

export function renderGameScreen(root) {
  root.replaceChildren();

  const hud = createHud();
  const overlay = createGameOverOverlay();
  const canvas = document.createElement('canvas');
  canvas.id = 'gameCanvas';

  root.append(hud, overlay, canvas);

  return mountTightropeGame({
    canvas,
    scoreDisplay: hud.querySelector('#score-display'),
    healthDisplay: hud.querySelector('#health-display'),
    balanceDisplay: hud.querySelector('#balance-display'),
    gameOver: overlay,
    gameOverText: overlay.querySelector('#game-over-text'),
    restartButton: overlay.querySelector('button'),
  });
}
