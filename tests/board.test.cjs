const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function mockContext() {
  return {
    calls: [],
    save() {},
    restore() {},
    measureText(text) {
      const size = Number(this.font?.match(/([\d.]+)px/)?.[1] || 20);
      return { width: [...text].length * size * 0.6 };
    },
    clearRect(...args) { this.calls.push(['clearRect', ...args]); },
    drawImage(...args) { this.calls.push(['drawImage', ...args]); },
    fillText(...args) { this.calls.push(['fillText', ...args]); },
  };
}

function loadBoard() {
  const elements = new Map();
  const makeElement = () => {
    const context = mockContext();
    const listeners = new Map();
    return {
      width: 1,
      height: 1,
      clientWidth: 640,
      clientHeight: 480,
      hidden: true,
      value: '',
      open: false,
      dataset: {},
      contextReads: 0,
      getContext() { this.contextReads++; return context; },
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 640, height: 480 }),
      replaceChildren(...children) { this.children = children; },
      addEventListener: (type, listener) => { listeners.set(type, listener); },
      dispatch: (type, event = {}) => listeners.get(type)?.(event),
      focus() { this.focused = true; },
      showModal() { this.open = true; },
      close() { this.open = false; this.dispatch('close'); },
    };
  };
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement());
    return elements.get(id);
  };
  const window = {};
  const filename = path.resolve(__dirname, '../board.js');
  vm.runInNewContext(
    fs.readFileSync(filename, 'utf8'),
    {
      window,
      Option: class Option {
        constructor(text, value) { this.text = text; this.value = value; }
      },
      document: { getElementById: element, createElement: makeElement },
    },
    { filename },
  );
  return { board: window.classroomBoard, element };
}

function placement(board, x = 130, y = 160) {
  board.openText();
  return board.handlePointer({ clientX: x, clientY: y });
}

function saveText(element, text) {
  element('boardTextInput').value = text;
  element('boardTextForm').dispatch('submit', { preventDefault() {} });
}

function exportedText(board, width = 640, height = 480) {
  const context = mockContext();
  board.drawText(context, width, height);
  return context.calls.filter(([type]) => type === 'fillText');
}

test('chalk, white and camera switch independent working canvases and preserve ink through resize', () => {
  const { board, element } = loadBoard();
  assert.equal(board.mode, 'camera');
  assert.equal(board.ink, null);
  board.resize(640, 480);

  board.setMode('chalk');
  assert.equal(board.ink, element('chalkInk'));
  assert.equal(element('chalkInk').hidden, false);
  assert.equal(element('whiteInk').hidden, true);

  board.setMode('white');
  assert.equal(board.ink, element('whiteInk'));
  assert.equal(element('chalkInk').hidden, true);
  assert.equal(element('whiteInk').hidden, false);
  board.resize(1280, 960);

  assert.equal(element('chalkInk').width, 640);
  assert.equal(element('chalkInk').height, 480);
  assert.equal(element('whiteInk').width, 1280);
  assert.equal(element('whiteInk').height, 960);

  board.clear();
  assert.equal(element('whiteInk').getContext().calls.at(-1)[0], 'clearRect');
  board.setMode('chalk');
  assert.equal(element('chalkInk').width, 1280);
  assert.equal(element('chalkInk').height, 960);
  assert.equal(element('chalkInk').getContext().calls.at(-1)[0], 'drawImage');

  board.setMode('camera');
  assert.equal(board.ink, null);
  assert.equal(element('whiteInk').hidden, true);
  assert.equal(element('boardText').hidden, true);
});

test('camera startup does not allocate ink or text backing stores for unused boards', () => {
  const { board, element } = loadBoard();
  board.resize(3840, 2160);
  const chalk = element('chalkInk');
  const white = element('whiteInk');
  const overlay = element('boardText');
  for (const canvas of [chalk, white, overlay]) {
    assert.deepEqual([canvas.width, canvas.height, canvas.contextReads], [1, 1, 0]);
  }

  board.setMode('chalk');
  assert.deepEqual([chalk.width, chalk.height], [3840, 2160]);
  assert.deepEqual([white.width, white.height, white.contextReads], [1, 1, 0]);
  assert.deepEqual([overlay.width, overlay.height, overlay.contextReads], [1, 1, 0]);
  board.openText(true);
  saveText(element, '교실 안내');
  assert.deepEqual([overlay.width, overlay.height], [3840, 2160]);
  assert.equal(overlay.hidden, false);

  board.setMode('camera');
  board.resize(1920, 1080);
  assert.deepEqual([chalk.width, chalk.height], [3840, 2160]);
  assert.deepEqual([white.width, white.height, white.contextReads], [1, 1, 0]);
  assert.deepEqual([overlay.width, overlay.height], [1, 1]);
  assert.equal(overlay.hidden, true);

  board.setMode('chalk');
  assert.deepEqual([chalk.width, chalk.height], [1920, 1080]);
  assert.deepEqual([overlay.width, overlay.height], [1920, 1080]);
  assert.equal(overlay.getContext().calls.at(-1)[1], '교실 안내');
});

test('board text supports newlines and keeps the same relative position in export', () => {
  const { board, element } = loadBoard();
  board.resize(640, 480);
  board.setMode('chalk');
  assert.equal(placement(board), true);
  assert.equal(element('boardTextDialog').open, true);
  saveText(element, '첫 줄\n두 번째 줄');

  const preview = exportedText(board);
  const exportAt2x = exportedText(board, 1280, 960);
  assert.equal(preview.length, 2);
  assert.deepEqual(preview.map((entry) => entry[1]), ['첫 줄', '두 번째 줄']);
  assert.deepEqual(preview[0].slice(2), [120, 140]);
  assert.deepEqual(exportAt2x[0].slice(2), [240, 280]);
  assert.deepEqual(
    element('boardText').getContext().calls.filter(([type]) => type === 'fillText'),
    preview,
  );
});

test('board text can be edited or deleted and never bleeds into the other board', () => {
  const { board, element } = loadBoard();
  board.resize(640, 480);
  board.setMode('chalk');
  placement(board);
  saveText(element, '수정 전');

  board.setMode('white');
  assert.equal(exportedText(board).length, 0);
  board.openText(true);
  assert.equal(element('boardTextDialog').open, true);
  saveText(element, '화이트보드만');

  board.setMode('chalk');
  placement(board);
  assert.equal(element('boardTextInput').value, '수정 전');
  assert.equal(element('boardTextDelete').hidden, false);
  saveText(element, '수정 후');
  assert.deepEqual(exportedText(board).map((entry) => entry[1]), ['수정 후']);
  placement(board);
  element('boardTextDelete').dispatch('click');
  assert.equal(exportedText(board).length, 0);

  board.setMode('white');
  assert.deepEqual(exportedText(board).map((entry) => entry[1]), ['화이트보드만']);
  board.clear();
  assert.equal(exportedText(board).length, 0);
});

test('cancelling and switching mode discard pending placement', () => {
  const { board, element } = loadBoard();
  board.resize(640, 480);
  board.setMode('chalk');
  board.openText();
  board.setMode('white');
  assert.equal(board.handlePointer({ clientX: 130, clientY: 160 }), false);
  board.openText();
  assert.equal(board.handlePointer({ clientX: 130, clientY: 160, button: 2 }), false);
  board.cancelTextPlacement();
  assert.equal(board.handlePointer({ clientX: 130, clientY: 160 }), false);
  board.openText(true);
  element('boardTextCancel').dispatch('click');
  assert.equal(element('boardTextDialog').open, false);
  assert.equal(exportedText(board).length, 0);
});

test('long Korean lines wrap and blank text leaves the editor open', () => {
  const { board, element } = loadBoard();
  board.resize(640, 480);
  board.setMode('chalk');
  placement(board, 600, 100);

  saveText(element, '  \n ');
  assert.equal(element('boardTextDialog').open, true);
  assert.equal(exportedText(board).length, 0);

  const text = '가나다라마바사아자차카타파하';
  saveText(element, text);
  const lines = exportedText(board).map((entry) => entry[1]);
  assert.ok(lines.length > 1);
  assert.equal(lines.join(''), text);
});

test('keyboard users can select, edit and delete an existing text entry', () => {
  const { board, element } = loadBoard();
  board.resize(640, 480);
  board.setMode('white');
  board.openText(true);
  saveText(element, '처음 작성한 글');

  board.openText(true);
  const select = element('boardTextSelect');
  const input = element('boardTextInput');
  assert.equal(select.focused, true);
  assert.equal(element('boardTextSelectField').hidden, false);
  assert.deepEqual(select.children.map(({ value }) => value), ['-1', '0']);
  input.value = '새 글 초안';
  select.value = '0';
  select.dispatch('change');
  assert.equal(input.value, '처음 작성한 글');
  assert.equal(element('boardTextDelete').hidden, false);
  input.value = '고친 글 초안';
  select.value = '-1';
  select.dispatch('change');
  assert.equal(input.value, '새 글 초안');
  select.value = '0';
  select.dispatch('change');
  assert.equal(input.value, '고친 글 초안');
  saveText(element, input.value);
  assert.deepEqual(exportedText(board).map((entry) => entry[1]), ['고친 글 초안']);

  board.openText(true);
  select.value = '0';
  select.dispatch('change');
  element('boardTextDelete').dispatch('click');
  assert.equal(exportedText(board).length, 0);
});

test('text entries with many lines remain fully inside the board and the saved image', () => {
  const { board, element } = loadBoard();
  board.resize(640, 110);
  board.setMode('chalk');
  placement(board, 620, 450);
  const lines = Array.from({ length: 12 }, (_, index) => '회의 ' + (index + 1));
  saveText(element, lines.join('\n'));

  const image = exportedText(board, 640, 110);
  const preview = element('boardText').getContext().calls.filter(([type]) => type === 'fillText');
  assert.deepEqual(preview, image);
  assert.deepEqual(image.map((entry) => entry[1]), lines);
  assert.ok(image.every((entry) => entry[3] < 110));
});
