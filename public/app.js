const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const container = document.getElementById('canvas-container');

let roomId = Math.random().toString(36).substring(2, 8);
let username = 'Anonymous';
let tool = 'pen';
let color = '#ffffff';
let size = 3;
let fillEnabled = false;
let isDrawing = false;
let lastX = 0, lastY = 0;
let currentStroke = null;
let startX = 0, startY = 0;
let strokes = [];
let previewStroke = null;

// Text tool state
let textInput = null;

function resizeCanvas() {
  canvas.width = container.clientWidth;
  canvas.height = container.clientHeight;
  redrawAll();
}
window.addEventListener('resize', resizeCanvas);

const socket = io();

// ---- Join ----
document.getElementById('join-btn').addEventListener('click', joinRoom);
document.getElementById('username-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinRoom();
});

function joinRoom() {
  username = document.getElementById('username-input').value.trim() || 'Anonymous';
  if (window.location.hash) roomId = window.location.hash.slice(1);
  document.getElementById('room-input').value = roomId;
  document.getElementById('join-overlay').classList.add('hidden');
  document.getElementById('sidebar').classList.remove('hidden');
  socket.emit('join-room', { roomId, username });
  updateRoomURL();
  resizeCanvas();
}

// ---- Room URL ----
document.getElementById('copy-room-btn').addEventListener('click', () => {
  const url = `${window.location.origin}${window.location.pathname}#${roomId}`;
  navigator.clipboard.writeText(url).then(() => {
    const btn = document.getElementById('copy-room-btn');
    btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2ecc71" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>';
    setTimeout(() => {
      btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>`;
    }, 1500);
  });
});
document.getElementById('room-input').addEventListener('input', (e) => {
  roomId = e.target.value.trim();
  updateRoomURL();
});

function updateRoomURL() {
  const hash = `#${roomId}`;
  if (window.location.hash !== hash) history.replaceState(null, '', hash);
}

// ---- Toolbar ----
document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    tool = btn.dataset.tool;
    canvas.style.cursor = tool === 'eraser' ? 'cell' : tool === 'text' ? 'text' : 'crosshair';
  });
});

document.getElementById('color-picker').addEventListener('input', (e) => { color = e.target.value; });
document.getElementById('size-slider').addEventListener('input', (e) => {
  size = parseInt(e.target.value);
  document.getElementById('size-display').textContent = size;
});
document.getElementById('fill-toggle').addEventListener('change', (e) => { fillEnabled = e.target.checked; });

document.getElementById('undo-btn').addEventListener('click', () => socket.emit('undo'));
document.getElementById('clear-btn').addEventListener('click', () => {
  if (confirm('Clear the entire board?')) socket.emit('clear-board');
});
document.getElementById('download-btn').addEventListener('click', downloadPNG);

function downloadPNG() {
  const link = document.createElement('a');
  link.download = `whiteboard-${roomId}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

// ---- Keyboard shortcuts ----
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  const map = { p: 'pen', l: 'line', r: 'rect', c: 'circle', e: 'eraser', t: 'text', v: 'select' };
  if (map[e.key]) switchTool(map[e.key]);
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); socket.emit('undo'); }
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); downloadPNG(); }
});

function switchTool(t) {
  tool = t;
  document.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
  const btn = document.querySelector(`.tool-btn[data-tool="${t}"]`);
  if (btn) btn.classList.add('active');
  canvas.style.cursor = tool === 'eraser' ? 'cell' : tool === 'text' ? 'text' : 'crosshair';
}

// ---- Position ----
function getPos(e) {
  const rect = canvas.getBoundingClientRect();
  const cx = e.clientX || e.touches?.[0]?.clientX || 0;
  const cy = e.clientY || e.touches?.[0]?.clientY || 0;
  return { x: cx - rect.left, y: cy - rect.top };
}

// ---- Start Draw ----
function startDraw(e) {
  e.preventDefault();
  const pos = getPos(e);

  if (tool === 'text') {
    showTextInput(pos.x, pos.y);
    return;
  }

  isDrawing = true;
  lastX = pos.x; lastY = pos.y;
  startX = pos.x; startY = pos.y;

  if (tool === 'pen' || tool === 'eraser') {
    const c = tool === 'eraser' ? '#0f0f23' : color;
    const s = tool === 'eraser' ? size * 3 : size;
    currentStroke = { tool: 'pen', color: c, size: s, points: [{ x: pos.x, y: pos.y }] };
    socket.emit('draw-start', { tool: 'pen', color: c, size: s, x: pos.x, y: pos.y });
  }
}

// ---- Draw ----
function draw(e) {
  e.preventDefault();
  if (!isDrawing) return;
  const pos = getPos(e);

  if (tool === 'pen' || tool === 'eraser') {
    const c = tool === 'eraser' ? '#0f0f23' : color;
    const s = tool === 'eraser' ? size * 3 : size;
    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = c;
    ctx.lineWidth = s;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastX = pos.x; lastY = pos.y;
    currentStroke.points.push({ x: pos.x, y: pos.y });
    socket.emit('draw', { x: pos.x, y: pos.y });
  } else if (['line', 'rect', 'circle'].includes(tool)) {
    previewStroke = { tool, color, size, fill: fillEnabled, startX, startY, endX: pos.x, endY: pos.y };
    redrawAll();
    drawShape(previewStroke);
  }

  const now = Date.now();
  if (now - lastCursorTime > 33) {
    lastCursorTime = now;
    socket.emit('cursor', { x: pos.x, y: pos.y, color, username });
  }
}

let lastCursorTime = 0;

// ---- End Draw ----
function endDraw(e) {
  if (!isDrawing) return;
  isDrawing = false;

  if (tool === 'pen' || tool === 'eraser') {
    if (currentStroke) {
      const finalStroke = { ...currentStroke };
      strokes.push(finalStroke);
      socket.emit('draw-end', finalStroke);
      currentStroke = null;
    }
  } else if (['line', 'rect', 'circle'].includes(tool)) {
    const pos = getPos(e);
    const strokeData = { tool, color, size, fill: fillEnabled, startX, startY, endX: pos.x, endY: pos.y };
    redrawAll();
    drawShape(strokeData);
    strokes.push(strokeData);
    socket.emit('draw-end', strokeData);
  }
  previewStroke = null;
}

// ---- Text tool ----
function showTextInput(x, y) {
  removeTextInput();

  textInput = document.createElement('div');
  textInput.contentEditable = true;
  textInput.className = 'text-tool-input';
  textInput.style.left = x + 'px';
  textInput.style.top = y + 'px';
  textInput.style.color = color;
  textInput.style.fontSize = Math.max(14, size * 2) + 'px';
  textInput.innerText = '';
  container.appendChild(textInput);
  textInput.focus();

  const commit = () => {
    const text = textInput.innerText.trim();
    removeTextInput();
    if (!text) return;
    const data = { tool: 'text', color, size: Math.max(14, size * 2), text, x, y, font: `${Math.max(14, size * 2)}px Inter` };
    redrawAll();
    drawText(data);
    strokes.push(data);
    socket.emit('draw-end', data);
  };

  textInput.addEventListener('blur', commit);
  textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); textInput.blur(); }
    if (e.key === 'Escape') { removeTextInput(); redrawAll(); }
  });
}

function removeTextInput() {
  if (textInput) { textInput.remove(); textInput = null; }
}

// ---- Canvas helpers ----
function drawShape(data) {
  ctx.beginPath();
  ctx.strokeStyle = data.color;
  ctx.lineWidth = data.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (data.fill && data.tool !== 'line') {
    ctx.fillStyle = data.color + '33';
  }

  const w = data.endX - data.startX;
  const h = data.endY - data.startY;

  switch (data.tool) {
    case 'line':
      ctx.moveTo(data.startX, data.startY);
      ctx.lineTo(data.endX, data.endY);
      ctx.stroke();
      break;
    case 'rect':
      ctx.strokeRect(data.startX, data.startY, w, h);
      if (data.fill) ctx.fillRect(data.startX, data.startY, w, h);
      break;
    case 'circle': {
      const cx = data.startX + w / 2;
      const cy = data.startY + h / 2;
      const r = Math.sqrt(w * w + h * h) / 2;
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      if (data.fill) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }
}

function drawPenStroke(stroke) {
  if (!stroke.points || stroke.points.length < 2) return;
  ctx.beginPath();
  ctx.strokeStyle = stroke.color || '#fff';
  ctx.lineWidth = stroke.size || 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
  for (let i = 1; i < stroke.points.length; i++) {
    ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
  }
  ctx.stroke();
}

function drawText(data) {
  ctx.font = `500 ${data.size}px Inter, sans-serif`;
  ctx.fillStyle = data.color;
  ctx.textBaseline = 'top';
  const lines = data.text.split('\n');
  lines.forEach((line, i) => {
    ctx.fillText(line, data.x, data.y + i * (data.size * 1.4));
  });
}

function redrawAll() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const s of strokes) {
    if (s.tool === 'pen') drawPenStroke(s);
    else if (s.tool === 'text') drawText(s);
    else drawShape(s);
  }
}

// ---- Socket events ----
socket.on('room-state', (serverStrokes) => {
  strokes = serverStrokes;
  redrawAll();
});

socket.on('users-update', (users) => {
  const list = document.getElementById('users-list');
  list.innerHTML = users.map(u => {
    const isSelf = u.id === socket.id;
    return `<div class="user-item${isSelf ? ' self' : ''}"><span class="user-dot"></span>${u.username}${isSelf ? ' (you)' : ''}</div>`;
  }).join('');
});

socket.on('draw-start', (data) => {
  if (data.tool === 'pen') {
    ctx.beginPath();
    ctx.strokeStyle = data.color;
    ctx.lineWidth = data.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (data.x !== undefined) ctx.moveTo(data.x, data.y);
  }
});

socket.on('draw', (data) => {
  ctx.lineTo(data.x, data.y);
  ctx.stroke();
});

socket.on('draw-end', (data) => {
  strokes.push(data);
  if (data.tool === 'text') drawText(data);
  else if (data.tool !== 'pen') drawShape(data);
});

socket.on('clear-board', () => {
  strokes = [];
  ctx.clearRect(0, 0, canvas.width, canvas.height);
});

socket.on('undo', () => {
  strokes.pop();
  redrawAll();
});

// ---- Remote cursors ----
const cursors = {};

socket.on('cursor', (data) => {
  let el = cursors[data.id];
  if (!el) {
    el = document.createElement('div');
    el.className = 'remote-cursor';
    el.innerHTML = `<svg viewBox="0 0 24 24" fill="${data.color}" stroke="#fff" stroke-width="1"><path d="M5 3l14 9-7 2-3 7z"/></svg><div class="remote-cursor-label" style="background:${data.color}">${data.username}</div>`;
    document.getElementById('cursors-container').appendChild(el);
    cursors[data.id] = el;
  }
  el.style.left = data.x + 'px';
  el.style.top = data.y + 'px';
});

socket.on('user-left', (id) => {
  if (cursors[id]) { cursors[id].remove(); delete cursors[id]; }
});

// ---- Mouse / Touch ----
canvas.addEventListener('mousedown', startDraw);
canvas.addEventListener('mousemove', (e) => {
  if (isDrawing) draw(e);
  else {
    const pos = getPos(e);
    const now = Date.now();
    if (now - lastCursorTime > 33) {
      lastCursorTime = now;
      socket.emit('cursor', { x: pos.x, y: pos.y, color, username });
    }
  }
});
canvas.addEventListener('mouseup', endDraw);
canvas.addEventListener('mouseleave', (e) => { if (isDrawing) endDraw(e); });

canvas.addEventListener('touchstart', (e) => { e.preventDefault(); startDraw(e); }, { passive: false });
canvas.addEventListener('touchmove', (e) => { e.preventDefault(); draw(e); }, { passive: false });
canvas.addEventListener('touchend', (e) => { e.preventDefault(); endDraw(e); }, { passive: false });

if (window.location.hash) {
  document.getElementById('username-input').focus();
}
