const direction = {
  left: { x:-1,y:0 }, right: { x:1,y:0 },
  up: { x:0,y:-1 }, down: { x:0,y:1 },
};

export function attachJoystick(pad,knob,{ enabled,move,stop }) {
  let drag = null;

  function reset() {
    if (!drag) return;
    const { id } = drag;
    drag = null;
    pad.removeAttribute('data-active');
    pad.style.removeProperty('--stick-x');
    pad.style.removeProperty('--stick-y');
    if (pad.hasPointerCapture(id)) pad.releasePointerCapture(id);
    stop();
  }

  function steer(event) {
    if (drag?.id !== event.pointerId) return;
    if (!enabled()) { reset(); return; }
    const x = event.clientX-drag.centerX;
    const y = event.clientY-drag.centerY;
    const distance = Math.hypot(x,y);
    const scale = distance > drag.travel ? drag.travel/distance : 1;
    const neutral = distance < (drag.axis ? drag.releaseRadius : drag.startRadius);
    pad.style.setProperty('--stick-x',Math.round(neutral ? 0 : x*scale)+'px');
    pad.style.setProperty('--stick-y',Math.round(neutral ? 0 : y*scale)+'px');
    if (neutral) {
      drag.axis = null;
      stop();
      return;
    }

    // Keep an active cardinal direction through small diagonal thumb adjustments.
    const horizontal = Math.abs(x);
    const vertical = Math.abs(y);
    if (!drag.axis) drag.axis = horizontal > vertical ? 'x' : 'y';
    else if (drag.axis === 'x' && vertical > horizontal*1.28) drag.axis = 'y';
    else if (drag.axis === 'y' && horizontal > vertical*1.28) drag.axis = 'x';
    const name = drag.axis === 'x' ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down');
    move(direction[name]);
  }

  pad.addEventListener('pointerdown',event => {
    if (event.button !== 0 || drag || !enabled()) return;
    const bounds = pad.getBoundingClientRect();
    const radius = Math.min(bounds.width,bounds.height)/2;
    const x = bounds.left+bounds.width/2;
    const y = bounds.top+bounds.height/2;
    if (Math.hypot(event.clientX-x,event.clientY-y) > radius) return;
    event.preventDefault();
    pad.focus({ preventScroll:true });
    pad.setPointerCapture(event.pointerId);
    drag = {
      id:event.pointerId, centerX:x, centerY:y, axis:null,
      startRadius:radius*.23, releaseRadius:radius*.15,
      travel:Math.max(1,radius-knob.offsetWidth/2-5),
    };
    pad.setAttribute('data-active','');
    steer(event);
  });
  pad.addEventListener('pointermove',steer);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    pad.addEventListener(type,event => { if (drag?.id === event.pointerId) reset(); });
  }
  return { reset };
}
