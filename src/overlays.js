// Overlays live outside #app: app re-renders would otherwise reset a slider mid-drag or close a dialog.
const percent = volume => `${Math.round(volume * 100)}%`;

export function createSoundPanel({ document, sound, onChange, returnFocus }) {
  const panel = document.createElement('div');
  panel.className = 'sound-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'sound-title');
  panel.innerHTML = `<div class="sound-row"><h2 id="sound-title">Âm thanh</h2><button class="switch" role="switch" data-sound="toggle" aria-label="Bật âm thanh"><span></span></button></div>
    <label class="volume"><span>Âm lượng <output></output></span><input type="range" min="0" max="100" step="5" data-sound="volume"></label>
    <button class="subtle" data-sound="test">Nghe thử tiếng quân</button>
    <p class="hint sound-error" role="status" hidden>Trình duyệt chưa cho phát âm thanh. Ván cờ vẫn chơi bình thường.</p>`;
  document.body.appendChild(panel);
  const toggle = panel.querySelector('[data-sound="toggle"]'), range = panel.querySelector('input'), output = panel.querySelector('output');
  const silent = () => sound.settings.muted || sound.settings.volume === 0;

  function sync() {
    const { muted, volume } = sound.settings;
    toggle.setAttribute('aria-checked', String(!muted));
    range.value = String(Math.round(volume * 100));
    range.disabled = muted;
    output.textContent = percent(volume);
  }
  function preview() {
    sound.unlock();
    const played = sound.play('move');
    panel.querySelector('.sound-error').hidden = played || silent();
  }
  function update(change) {
    const wasSilent = silent();
    change();
    sync();
    if (silent() !== wasSilent) onChange();
  }
  panel.addEventListener('click', event => {
    const action = event.target.closest('[data-sound]')?.dataset.sound;
    if (action === 'toggle') { update(() => sound.setMuted(!sound.settings.muted)); if (!sound.settings.muted) preview(); }
    if (action === 'test') preview();
  });
  range.addEventListener('input', () => update(() => sound.setVolume(Number(range.value) / 100)));
  range.addEventListener('change', preview);

  const onPointer = event => {
    if (!panel.contains(event.target) && !event.target.closest?.('[data-action="sound"]')) close();
  };
  const onKey = event => {
    if (event.key === 'Escape') { event.preventDefault(); close(true); }
  };
  function open(anchor) {
    sync();
    const rect = anchor.getBoundingClientRect();
    panel.style.top = `${Math.round(rect.bottom + 8)}px`;
    panel.style.right = `${Math.max(12, Math.round(document.documentElement.clientWidth - rect.right))}px`;
    panel.hidden = false;
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey);
    toggle.focus({ preventScroll: true });
  }
  function close(forceFocus = false) {
    if (panel.hidden) return;
    const hadFocus = forceFocus || panel.contains(document.activeElement);
    panel.hidden = true;
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('keydown', onKey);
    if (hadFocus) returnFocus();
  }
  return { open, close, toggle: anchor => (panel.hidden ? open(anchor) : close()), get isOpen() { return !panel.hidden; } };
}

export function createHelpDialog({ document, sections, onOpen, onClose }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'help-dialog';
  dialog.setAttribute('aria-labelledby', 'help-title');
  const escape = text => text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  dialog.innerHTML = `<form method="dialog"><div class="help-head"><h2 id="help-title">Hướng dẫn nhanh</h2><button class="icon-button" value="close" aria-label="Đóng hướng dẫn"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div>
    <dl class="help-list">${sections.map(([title, body]) => `<div><dt>${escape(title)}</dt><dd>${escape(body)}</dd></div>`).join('')}</dl>
    <div class="help-actions"><button value="close">Đóng</button><button class="primary" value="tour">Xem tour giới thiệu</button></div></form>`;
  document.body.appendChild(dialog);
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close('close'); });
  dialog.addEventListener('close', () => onClose(dialog.returnValue === 'tour' ? 'tour' : 'close'));
  return {
    open() {
      if (dialog.open) return;
      dialog.returnValue = '';
      onOpen();
      dialog.showModal();
    },
    get isOpen() { return dialog.open; },
  };
}
