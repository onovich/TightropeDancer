import { UI_TEXT } from '../../data/gameConfig.js';

export function createHud() {
  const hud = document.createElement('div');
  hud.id = 'ui';
  hud.innerHTML = `
    <div class="stat" id="score-display">${UI_TEXT.scorePrefix}: 0</div>
    <div class="stat" id="health-display">${UI_TEXT.healthPrefix}: 3</div>
    <div class="stat" id="balance-display" style="font-size: 14px; opacity: 0.6;">${UI_TEXT.balancePrefix}: |||</div>
  `;
  return hud;
}
