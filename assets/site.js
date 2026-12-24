'use strict';
const find = selector => document.querySelector(selector);
const tr = document.documentElement.lang === 'tr';
const play = find('#demo');
const progress = find('#progress');
const point = find('#point');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const duration = 6000;
let elapsed = 0;
let frame = null;
let start;

function action(icon, text) {
  for (const child of play.querySelectorAll('[data-icon]')) child.hidden = child.dataset.icon !== icon;
  find('#action').textContent = text;
}

function render() {
  const minutes = 150 + Math.floor(90 * elapsed / duration);
  const percent = Math.round(minutes / 240 * 1000) / 10;
  progress.setAttribute('stroke-dasharray', minutes + ' 240');
  point.setAttribute('transform', 'rotate(' + minutes * 1.5 + ' 200 200)');
  find('#time').textContent = '0' + Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0');
  find('#percent').textContent = tr ? '%' + String(percent).replace('.', ',') : percent + '%';
}

function tick(now) {
  elapsed = reduceMotion.matches ? duration : Math.min(duration, Math.max(0, now - start));
  render();
  if (elapsed < duration) {
    frame = requestAnimationFrame(tick);
  } else {
    frame = null;
    action('restart', tr ? 'Sıfırla' : 'Reset');
    find('#result').textContent = tr ? '4 saatlik hedef tamamlandı.' : 'Four-hour goal reached.';
  }
}

play.hidden = false;
play.addEventListener('click', () => {
  if (frame !== null) {
    cancelAnimationFrame(frame);
    frame = null;
    action('play', tr ? 'Devam et' : 'Resume');
  } else if (elapsed >= duration) {
    elapsed = 0;
    render();
    action('play', tr ? 'Demoyu başlat' : 'Play demo');
    find('#result').textContent = '';
  } else {
    start = performance.now() - elapsed;
    action('pause', tr ? 'Duraklat' : 'Pause');
    frame = requestAnimationFrame(tick);
  }
});

const preview = find('.preview');
const image = preview.querySelector('img');
const views = document.querySelectorAll('.view');
const dialog = find('dialog');
const large = dialog.querySelector('img');
for (const view of views) {
  view.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    for (const other of views) other.removeAttribute('aria-current');
    view.setAttribute('aria-current', 'true');
    find('.view-note').textContent = view.querySelector('.explain').textContent;
    preview.classList.toggle('mini', view.href.endsWith('/mini.png'));
    preview.href = image.src = view.href;
    image.alt = 'Steam HourForge X — ' + view.querySelector('strong').textContent;
  });
}

if (typeof dialog.showModal === 'function') {
  preview.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    large.src = image.src;
    large.alt = image.alt;
    large.classList.toggle('compact', preview.classList.contains('mini'));
    dialog.showModal();
    find('.zoom').scrollTo(0, 0);
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
}
