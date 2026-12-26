'use strict';

(() => {
  const byId = (id) => document.getElementById(id);
  const stage = byId('stage');
  const overlay = byId('boardText');
  const dialog = byId('boardTextDialog');
  const textSelect = byId('boardTextSelect');
  const textSelectField = byId('boardTextSelectField');
  const input = byId('boardTextInput');
  const deleteButton = byId('boardTextDelete');
  const boards = {
    chalk: { ink: byId('chalkInk'), color: '#f7f6eb', text: [] },
    white: { ink: byId('whiteInk'), color: '#182430', text: [] },
  };

  let mode = 'camera';
  let placing = false;
  let editing = null;
  let viewport = { width: 1, height: 1 };

  function currentBoard() {
    return Object.hasOwn(boards, mode) ? boards[mode] : null;
  }

  function armText(armed) {
    placing = armed;
    if (armed) stage.dataset.boardText = 'placing';
    else delete stage.dataset.boardText;
  }

  function cancelTextPlacement() {
    armText(false);
  }

  function setMode(nextMode) {
    if (nextMode !== 'camera' && !Object.hasOwn(boards, nextMode)) return;
    if (mode !== nextMode) {
      armText(false);
      if (dialog.open) dialog.close();
    }
    mode = nextMode;
    for (const [name, { ink }] of Object.entries(boards)) ink.hidden = name !== mode;
    resizeCurrentBoard();
  }

  function resizeInk(ink, width, height) {
    if (ink.width === width && ink.height === height) return;
    const copy = document.createElement('canvas');
    copy.width = ink.width;
    copy.height = ink.height;
    if (copy.width && copy.height) copy.getContext('2d').drawImage(ink, 0, 0);
    ink.width = width;
    ink.height = height;
    if (copy.width && copy.height) ink.getContext('2d').drawImage(copy, 0, 0, width, height);
  }

  function resize(width, height) {
    if (!(width > 0 && height > 0)) return;
    viewport = {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
    resizeCurrentBoard();
  }

  function resizeCurrentBoard() {
    const board = currentBoard();
    // Inactive boards retain their ink at their last working size until revisited.
    if (board) resizeInk(board.ink, viewport.width, viewport.height);
    renderText();
  }

  function clear() {
    const board = currentBoard();
    if (!board) return;
    armText(false);
    if (dialog.open) dialog.close();
    board.ink.getContext('2d').clearRect(0, 0, board.ink.width, board.ink.height);
    board.text = [];
    renderText();
  }

  function wrappedLines(context, text, maxWidth) {
    return text.split('\n').flatMap((paragraph) => {
      const lines = [];
      let line = '';
      for (const character of paragraph) {
        if (line && context.measureText(line + character).width > maxWidth) {
          lines.push(line.trimEnd());
          line = character.trimStart();
        } else {
          line += character;
        }
      }
      lines.push(line);
      return lines;
    });
  }

  function textStyle(context, width, height) {
    const cssWidth = stage.clientWidth || width;
    const outputScale = width / cssWidth;
    const size = Math.max(20, Math.min(cssWidth * 0.03, 56)) * outputScale;
    context.textBaseline = 'top';
    context.textAlign = 'left';
    return { inset: Math.min(12 * outputScale, height / 4, width / 4), size };
  }

  function measureBlock(context, text, width, size) {
    context.font = '650 ' + size + 'px system-ui, sans-serif';
    const lines = wrappedLines(context, text, width);
    const lineHeight = size * 1.35;
    const blockWidth = Math.max(...lines.map((line) => context.measureText(line).width));
    return { lines, lineHeight, blockWidth, blockHeight: lines.length * lineHeight };
  }

  function layoutText(context, entry, width, height, style) {
    const { inset, size } = style;
    const maxHeight = height - inset * 2;
    let x = Math.max(inset, Math.min(entry.x * width, width - inset - size * 3));
    let block = measureBlock(context, entry.text, width - x - inset, size);
    if (block.blockHeight > maxHeight && x > inset) {
      x = inset;
      block = measureBlock(context, entry.text, width - x - inset, size);
    }
    const maxWidth = width - x - inset;
    const scale = Math.min(1, maxHeight / block.blockHeight, maxWidth / block.blockWidth);
    if (scale < 1) block = measureBlock(context, entry.text, maxWidth, size * scale);
    const y = Math.max(inset, Math.min(entry.y * height, height - inset - block.blockHeight));
    return { x, y, ...block };
  }

  function drawText(context, width, height) {
    const board = currentBoard();
    if (!board || !width || !height || !board.text.length) return;
    context.save();
    context.fillStyle = board.color;
    const style = textStyle(context, width, height);
    for (const entry of board.text) {
      const { x, y, lines, lineHeight } = layoutText(context, entry, width, height, style);
      for (const [index, line] of lines.entries()) {
        context.fillText(line, x, y + index * lineHeight);
      }
    }
    context.restore();
  }

  function renderText() {
    const visible = Boolean(currentBoard()?.text.length);
    overlay.hidden = !visible;
    const width = visible ? viewport.width : 1;
    const height = visible ? viewport.height : 1;
    if (overlay.width !== width) overlay.width = width;
    if (overlay.height !== height) overlay.height = height;
    if (!visible) return;
    const context = overlay.getContext('2d');
    context.clearRect(0, 0, width, height);
    drawText(context, width, height);
  }

  function applyTextSelection(index) {
    const { board, drafts } = editing;
    textSelect.value = String(index);
    input.value = drafts.get(index) ?? board.text[index]?.text ?? '';
    deleteButton.hidden = index === -1;
    editing = { ...editing, index };
  }

  function editText(position, index = -1, keyboard = false) {
    const board = currentBoard();
    editing = { board, ...position, index, drafts: new Map() };
    textSelectField.hidden = board.text.length === 0;
    textSelect.replaceChildren(
      new Option('새 글상자', '-1'),
      ...board.text.map(({ text }, entry) => {
        const label = text.replace(/\s+/g, ' ');
        return new Option((entry + 1) + '. ' + label.slice(0, 40) + (label.length > 40 ? '…' : ''), String(entry));
      }),
    );
    applyTextSelection(index);
    dialog.showModal();
    (keyboard && !textSelectField.hidden ? textSelect : input).focus();
  }

  function openText(keyboardPlacement = false) {
    const board = currentBoard();
    if (!board || dialog.open) return;
    if (keyboardPlacement) {
      armText(false);
      editText({ x: 0.12, y: 0.16 + (board.text.length % 8) * 0.09 }, -1, true);
      return;
    }
    armText(!placing);
  }

  function findText(board, position) {
    if (!board.text.length) return -1;
    const { width, height } = overlay;
    if (!width || !height) return -1;
    const context = overlay.getContext('2d');
    context.save();
    const style = textStyle(context, width, height);
    const hit = board.text.findLastIndex((entry) => {
      const box = layoutText(context, entry, width, height, style);
      const x = position.x * width;
      const y = position.y * height;
      return x >= box.x - style.inset && x <= box.x + box.blockWidth + style.inset &&
        y >= box.y - style.inset && y <= box.y + box.blockHeight + style.inset;
    });
    context.restore();
    return hit;
  }

  textSelect.addEventListener('change', () => {
    if (!editing) return;
    const index = Number(textSelect.value);
    if (!Number.isInteger(index) || index < -1 || index >= editing.board.text.length) return;
    editing.drafts.set(editing.index, input.value);
    applyTextSelection(index);
  });

  function handlePointer(event) {
    const board = currentBoard();
    if (!board || !placing || (typeof event.button === 'number' && event.button !== 0)) return false;
    const { left, top, width, height } = stage.getBoundingClientRect();
    if (!width || !height) return false;
    const position = {
      x: Math.max(0, Math.min(1, (event.clientX - left) / width)),
      y: Math.max(0, Math.min(1, (event.clientY - top) / height)),
    };
    armText(false);
    editText(position, findText(board, position));
    return true;
  }

  byId('boardTextForm').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!editing) return;
    const text = input.value.trim().slice(0, 1000);
    if (!text) {
      input.focus();
      return;
    }
    const { board, index, x, y } = editing;
    if (index < 0) board.text = [...board.text, { x, y, text }];
    else board.text = board.text.map((entry, i) => i === index ? { ...entry, text } : entry);
    renderText();
    dialog.close();
  });

  deleteButton.addEventListener('click', () => {
    if (!editing || editing.index < 0) return;
    const { board, index } = editing;
    board.text = board.text.filter((_, i) => i !== index);
    renderText();
    dialog.close();
  });

  byId('boardTextCancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (!dialog.open) editing = null;
  });
  stage.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') armText(false);
  });

  window.classroomBoard = {
    get mode() { return mode; },
    get ink() { return currentBoard()?.ink || null; },
    setMode,
    resize,
    clear,
    openText,
    cancelTextPlacement,
    handlePointer,
    drawText,
  };

  setMode('camera');
})();
