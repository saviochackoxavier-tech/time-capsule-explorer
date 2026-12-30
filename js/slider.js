// slider.js - "Then vs. Now" split slider, no dependencies
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

const picture = (photo, className) => el('img', {
  src: photo.url, alt: photo.title, className, draggable: false,
  onerror() { this.alt = 'Image failed to load. Try another photo.'; },
});

const tag = (text, side) => el('span', { className: `vs-tag vs-${side}`, textContent: text });

const credit = (label, p) => !p.isPlaceholder && el('p', {},
  el('strong', { textContent: `${label}${p.year ? `, ${p.year}` : ''}: ` }),
  el('a', { href: p.page, textContent: p.title, target: '_blank', rel: 'noopener' }),
  ` by ${p.author}. ${p.license}. `,
  p.match === 'name' && el('span', { className: 'badge', textContent: 'Location unverified' }),
);

function splitStage(then, now, state) {
  const handle = el('div', { className: 'vs-handle' });
  const stage = el('div', { className: 'vs-stage', tabIndex: 0 },
    picture(now, 'vs-img'), picture(then, 'vs-img vs-then'), handle,
    tag(`THEN (${then.year})`, 'left'), tag('NOW', 'right'));
  stage.setAttribute('role', 'slider');
  stage.setAttribute('aria-label', 'Then and now divider');
  stage.setAttribute('aria-valuemin', 0);
  stage.setAttribute('aria-valuemax', 100);

  const set = value => {
    state.pos = Math.min(100, Math.max(0, value));
    stage.style.setProperty('--pos', `${state.pos}%`);
    stage.setAttribute('aria-valuenow', Math.round(state.pos));
    stage.setAttribute('aria-valuetext', `${Math.round(state.pos)}% then`);
  };
  const drag = e => {
    const box = stage.getBoundingClientRect();
    set((e.clientX - box.left) / box.width * 100);
  };

  // Pointer events cover mouse, touch and pen
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    stage.setPointerCapture(e.pointerId);
    drag(e);
  });
  stage.addEventListener('pointermove', e => {
    if (stage.hasPointerCapture(e.pointerId)) drag(e);
  });
  stage.addEventListener('keydown', e => {
    const step = e.shiftKey ? 20 : 5;
    const next = { ArrowLeft: state.pos - step, ArrowRight: state.pos + step, Home: 0, End: 100 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    set(next);
  });

  set(state.pos);
  return stage;
}

function singleStage(then, now) {
  const hasThen = !then.isPlaceholder, hasNow = !now.isPlaceholder;
  const photo = hasThen ? then : now;
  const note = hasThen ? 'No recent photo found, so only the old one is shown.'
    : hasNow ? 'No historic photo found, so only the recent one is shown.'
    : 'No dated photos found here. Try a nearby landmark.';
  return [
    el('div', { className: 'vs-stage' },
      picture(photo, 'vs-img'),
      hasThen ? tag(`THEN (${then.year})`, 'left') : hasNow && tag('NOW', 'right')),
    el('p', { className: 'empty text-sm', textContent: note }),
  ];
}

export function renderSlider(container, photos) {
  const state = { pos: 50, then: 0, now: 0 };
  const view = el('div');

  const draw = () => {
    const then = photos.then[state.then], now = photos.now[state.now];
    const stages = then.isPlaceholder || now.isPlaceholder
      ? singleStage(then, now) : [splitStage(then, now, state)];
    view.replaceChildren(...stages, el('div', { className: 'vs-credits' },
      ...[credit('Then', then), credit('Now', now)].filter(Boolean)));
  };

  const picker = (side, label) => {
    const list = photos[side];
    if (list.length < 2) return null;
    const select = el('select', { onchange: () => { state[side] = select.selectedIndex; draw(); } },
      ...list.map(p => el('option', {
        textContent: `${p.year}: ${p.title.slice(0, 50)}${p.match === 'name' ? ' (unverified)' : ''}`,
      })));
    return el('label', { className: 'vs-picker' }, `${label} photo`, select);
  };

  draw();
  container.replaceChildren(view,
    el('div', { className: 'vs-pickers' }, ...[picker('then', 'Then'), picker('now', 'Now')].filter(Boolean)));
}
