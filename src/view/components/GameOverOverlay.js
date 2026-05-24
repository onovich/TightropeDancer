import { UI_TEXT } from '../../data/gameConfig.js';

export function createGameOverOverlay() {
  const overlay = document.createElement('div');
  overlay.id = 'game-over';
  overlay.innerHTML = `
    <h1 id="game-over-text">${UI_TEXT.fall}</h1>
    <button type="button">${UI_TEXT.restart}</button>
  `;
  return overlay;
}
