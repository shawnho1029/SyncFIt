/**
 * Touch & Mouse Press-and-Hold / Handle Drag-to-Reorder Utility
 *
 * - Grabbing `.drag-handle` drags immediately.
 * - Pressing and holding (320ms) anywhere else on a draggable card also activates drag,
 *   while normal vertical swiping continues to scroll seamlessly.
 */

export function attachDragReorder(container, options) {
  if (!container) return;
  const {
    itemSelector = '[data-drag-idx]',
    handleSelector = '.drag-handle',
    longPressMs = 320,
    onReorder,
  } = options;

  let dragState = null;
  let suppressClickUntil = 0;

  // Swallow stray click right after a drag release
  container.addEventListener(
    'click',
    (e) => {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  function getItems() {
    return Array.from(container.querySelectorAll(`:scope > ${itemSelector}`));
  }

  function startDrag(item, pointerId, startY) {
    const items = getItems();
    const fromIdx = Number(item.dataset.dragIdx);
    if (Number.isNaN(fromIdx)) return;

    const rects = items.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        el,
        idx: Number(el.dataset.dragIdx),
        top: r.top,
        mid: r.top + r.height / 2,
        height: r.height,
      };
    });

    if (navigator.vibrate) {
      try {
        navigator.vibrate(25);
      } catch {
        // Ignore
      }
    }

    item.classList.add('is-dragging');
    container.classList.add('is-reordering');

    dragState = {
      active: true,
      item,
      pointerId,
      startY,
      lastY: startY,
      fromIdx,
      toIdx: fromIdx,
      rects,
    };

    try {
      item.setPointerCapture(pointerId);
    } catch {
      // Ignore if pointer capture unsupported
    }
  }

  function clearVisuals() {
    getItems().forEach((el) => {
      el.classList.remove('is-dragging', 'drag-over-above', 'drag-over-below');
      el.style.transform = '';
    });
    container.classList.remove('is-reordering');
  }

  function finishDrag(commit) {
    if (!dragState) return;
    if (dragState.holdTimer) clearTimeout(dragState.holdTimer);
    const wasActive = dragState.active;
    const fromIdx = dragState.fromIdx;
    const toIdx = dragState.toIdx;
    const item = dragState.item;
    const pid = dragState.pointerId;
    dragState = null;

    if (wasActive) {
      try {
        item.releasePointerCapture(pid);
      } catch {
        // Ignore
      }
      clearVisuals();
      suppressClickUntil = Date.now() + 260;
      if (commit && fromIdx !== toIdx && typeof onReorder === 'function') {
        onReorder(fromIdx, toIdx);
      }
    }
  }

  container.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const item = e.target.closest(itemSelector);
    if (!item || item.parentElement !== container) return;

    const isHandle = !!e.target.closest(handleSelector);
    if (!isHandle) {
      // Do not hijack inputs, selects, buttons, or explicit non-drag controls
      if (e.target.closest('input, select, textarea, button, a, [data-no-drag]')) {
        return;
      }
    }

    if (isHandle) {
      e.preventDefault();
      startDrag(item, e.pointerId, e.clientY);
      return;
    }

    // Long-press on card body
    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    const holdTimer = setTimeout(() => {
      if (dragState && !dragState.active) {
        startDrag(item, pointerId, dragState.lastY);
      }
    }, longPressMs);

    dragState = {
      active: false,
      item,
      pointerId,
      startX,
      startY,
      lastY: startY,
      holdTimer,
      fromIdx: Number(item.dataset.dragIdx),
      toIdx: Number(item.dataset.dragIdx),
      rects: [],
    };
  });

  container.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;

    if (!dragState.active) {
      dragState.lastY = e.clientY;
      const dx = Math.abs(e.clientX - dragState.startX);
      const dy = Math.abs(e.clientY - dragState.startY);
      if (dx > 10 || dy > 10) {
        // User is scrolling — cancel long press
        clearTimeout(dragState.holdTimer);
        dragState = null;
      }
      return;
    }

    e.preventDefault();
    const dy = e.clientY - dragState.startY;
    dragState.item.style.transform = `translateY(${dy}px) scale(1.015)`;

    // Determine target index based on pointer Y against item midpoints
    let targetIdx = dragState.fromIdx;
    const rects = dragState.rects;

    for (const r of rects) {
      r.el.classList.remove('drag-over-above', 'drag-over-below');
    }

    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (e.clientY < r.mid) {
        targetIdx = r.idx > dragState.fromIdx ? r.idx - 1 : r.idx;
        if (r.el !== dragState.item) {
          r.el.classList.add('drag-over-above');
        }
        break;
      }
      if (i === rects.length - 1) {
        targetIdx = r.idx;
        if (r.el !== dragState.item) {
          r.el.classList.add('drag-over-below');
        }
      }
    }

    dragState.toIdx = targetIdx;
  });

  container.addEventListener('pointerup', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    finishDrag(true);
  });

  container.addEventListener('pointercancel', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    finishDrag(false);
  });
}

export function reorderArray(arr, fromIdx, toIdx) {
  if (
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= arr.length ||
    toIdx >= arr.length ||
    fromIdx === toIdx
  ) {
    return false;
  }
  const [moved] = arr.splice(fromIdx, 1);
  arr.splice(toIdx, 0, moved);
  return true;
}
