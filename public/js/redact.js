// On-image redaction. Marks stay on a separate canvas until export bakes them in.

export function createRedaction(canvas, options = {}) {
  const ctx = canvas.getContext('2d');
  const onChange = options.onChange;
  const strokes = [];
  let current = null;
  let tool = 'bar'; // bar | pixel
  let drawing = false;

  function sizeTo(width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
  }

  function setTool(next) {
    tool = next;
  }

  function getTool() {
    return tool;
  }

  function localPoint(event) {
    const rect = canvas.getBoundingClientRect();
    const src = event.touches ? event.touches[0] : event;
    return { x: src.clientX - rect.left, y: src.clientY - rect.top };
  }

  function pointerDown(event) {
    event.preventDefault();
    drawing = true;
    const p = localPoint(event);
    current = { tool, points: [p], x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    if (canvas.setPointerCapture && event.pointerId != null) canvas.setPointerCapture(event.pointerId);
    redraw();
  }

  function pointerMove(event) {
    if (!drawing || !current) return;
    event.preventDefault();
    const p = localPoint(event);
    current.x1 = p.x;
    current.y1 = p.y;
    if (current.tool === 'pixel') current.points.push(p);
    redraw();
  }

  function pointerUp() {
    if (!drawing || !current) return;
    drawing = false;
    const w = Math.abs(current.x1 - current.x0);
    const h = Math.abs(current.y1 - current.y0);
    if (current.tool === 'bar' && w < 3 && h < 3) {
      current = null;
      redraw();
      return;
    }
    strokes.push(current);
    current = null;
    redraw();
    if (onChange) onChange();
  }

  function drawStroke(s, preview) {
    const x = Math.min(s.x0, s.x1);
    const y = Math.min(s.y0, s.y1);
    const w = Math.abs(s.x1 - s.x0);
    const h = Math.abs(s.y1 - s.y0);
    if (s.tool === 'bar') {
      ctx.fillStyle = preview ? 'rgba(8,6,4,0.85)' : '#0a0908';
      ctx.fillRect(x, y, Math.max(w, 8), Math.max(h, 8));
    } else {
      ctx.fillStyle = preview ? 'rgba(40,36,30,0.7)' : '#1a1814';
      const pts = s.points || [{ x: s.x0, y: s.y0 }, { x: s.x1, y: s.y1 }];
      for (const p of pts) {
        const cell = 14;
        const cx = Math.floor(p.x / cell) * cell;
        const cy = Math.floor(p.y / cell) * cell;
        ctx.fillRect(cx, cy, cell, cell);
        ctx.fillStyle = preview ? 'rgba(70,60,50,0.7)' : '#2a2420';
        ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);
        ctx.fillStyle = preview ? 'rgba(40,36,30,0.7)' : '#1a1814';
      }
    }
  }

  function redraw() {
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    for (const s of strokes) drawStroke(s, false);
    if (current) drawStroke(current, true);
  }

  function undo() {
    strokes.pop();
    redraw();
    if (onChange) onChange();
  }

  function clear() {
    strokes.length = 0;
    current = null;
    redraw();
    if (onChange) onChange();
  }

  function hasMarks() {
    return strokes.length > 0;
  }

  function bake(image, mime = 'image/jpeg', quality = 0.92) {
    const out = document.createElement('canvas');
    out.width = image.naturalWidth || image.width;
    out.height = image.naturalHeight || image.height;
    const octx = out.getContext('2d');
    octx.drawImage(image, 0, 0, out.width, out.height);
    if (strokes.length) {
      const rect = canvas.getBoundingClientRect();
      const sx = out.width / rect.width;
      const sy = out.height / rect.height;
      octx.save();
      octx.scale(sx, sy);
      const prev = ctx;
      // Use a temp function with octx
      for (const s of strokes) {
        const x = Math.min(s.x0, s.x1);
        const y = Math.min(s.y0, s.y1);
        const w = Math.abs(s.x1 - s.x0);
        const h = Math.abs(s.y1 - s.y0);
        if (s.tool === 'bar') {
          octx.fillStyle = '#0a0908';
          octx.fillRect(x, y, Math.max(w, 8), Math.max(h, 8));
        } else {
          const pts = s.points || [];
          for (const p of pts) {
            const cell = 14;
            const cx = Math.floor(p.x / cell) * cell;
            const cy = Math.floor(p.y / cell) * cell;
            octx.fillStyle = '#1a1814';
            octx.fillRect(cx, cy, cell, cell);
            octx.fillStyle = '#2a2420';
            octx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);
          }
        }
      }
      octx.restore();
      void prev;
    }
    return new Promise((resolve) => {
      out.toBlob((blob) => resolve(blob), mime, quality);
    });
  }

  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', pointerUp);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return { sizeTo, setTool, getTool, undo, clear, hasMarks, bake, redraw };
}
