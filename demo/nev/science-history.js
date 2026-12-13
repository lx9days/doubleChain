(function (root) {
  'use strict';

  function create({capture, restore, undoButton, redoButton, settle, limit = 100}) {
    const snapshots = [];
    let index, timer, group;
    const pointers = new Set();
    const listeners = [];
    function listen(target, type, fn) {
      target.addEventListener(type, fn, {capture:true});
      listeners.push(() => target.removeEventListener(type, fn, {capture:true}));
    }

    function update() {
      undoButton.disabled = index === 0;
      redoButton.disabled = index === snapshots.length - 1;
    }
    function cancel() {
      clearTimeout(timer);
      group = null;
    }
    function reset() {
      cancel();
      pointers.clear();
      snapshots.length = 0;
      snapshots.push(JSON.stringify(capture()));
      index = 0;
      update();
    }
    function flush() {
      cancel();
      settle?.();
      const value = JSON.stringify(capture());
      if (value !== snapshots[index]) {
        snapshots.splice(index + 1);
        snapshots.push(value);
        if (snapshots.length > limit + 1) snapshots.shift();
        index = snapshots.length - 1;
      }
      update();
    }
    function move(delta) {
      flush();
      const next = index + delta;
      if (next < 0 || next >= snapshots.length) return false;
      restore(JSON.parse(snapshots[next]));
      index = next;
      update();
      return true;
    }
    const undo = () => move(-1);
    const redo = () => move(1);

    // Capture before D3 can stop propagation. Read state after target handlers,
    // form defaults, reset microtasks and Libra dispatch have completed.
    function schedule(kind, delay = 0) {
      clearTimeout(timer);
      group = kind;
      if (!pointers.size) timer = setTimeout(flush, delay);
    }
    function isControl(target) {
      return undoButton.contains(target) || redoButton.contains(target);
    }
    listen(root, 'pointerdown', event => {
      if (!pointers.size && group) flush();
      if (!isControl(event.target)) pointers.add(event.pointerId);
    });
    function release(event) {
      if (pointers.delete(event.pointerId) && !pointers.size) schedule('release');
    }
    listen(root, 'pointerup', release);
    listen(root, 'pointercancel', release);
    listen(root, 'blur', event => {
      if (event.target === root) {
        pointers.clear();
        flush();
      }
    });
    listen(root, 'click', event => {
      if (isControl(event.target)) return;
      if (group && group !== 'release' && !event.target.closest?.('input,select')) flush();
      schedule('click');
    });
    listen(root, 'input', event => {
      schedule('input', event.target.matches('input[type=search],input[type=text],input[type=range]') ? 350 : 0);
    });
    for (const type of ['change', 'reset', 'toggle', 'dblclick']) listen(root, type, () => schedule(type));
    listen(undoButton, 'click', undo);
    listen(redoButton, 'click', redo);
    listen(root, 'keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.closest?.('.industry-bar')) {
        schedule('stage');
        return;
      }
      if (event.defaultPrevented || event.isComposing || event.altKey ||
          !(event.ctrlKey || event.metaKey) || event.target.isContentEditable ||
          event.target.closest?.('textarea,input[type=text],input[type=search]')) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo();
      else undo();
    });

    reset();
    return {undo, redo, flush, reset, destroy() {
      cancel();
      listeners.forEach(remove => remove());
    }};
  }
  root.ScienceHistory = {create};
})(window);
