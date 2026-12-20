const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const document = { activeElement: null };
const { createBinaryFormat, load } = vm.runInNewContext(
  html.slice(html.indexOf('  function load('), html.indexOf('  var fp8E4M3 =')) +
  '\n({ createBinaryFormat, load });', { document }
);

function setWord(format, word) {
  const bytes = new Uint8Array(format.buffer);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = word % 256;
    word = Math.floor(word / 256);
  }
}

function getWord(format) {
  return [...new Uint8Array(format.buffer)].reverse().reduce((word, byte) => word * 256 + byte, 0);
}

const ieeeFormats = [
  { name: 'BF16', args: [8, 7, 127, false], fractionBits: 7, width: 16, offset: 0,
    one: 0x3f80, normal: 0x0080, min: 0x0001, max: 0x7f7f, inf: 0x7f80, nan: 0x7fc0, pi: 0x4049 },
  { name: 'TF32', args: [8, 10, 127, false, 13], fractionBits: 10, width: 19, offset: 13,
    one: 0x3f800000, normal: 0x00800000, min: 0x00002000, max: 0x7f7fe000,
    inf: 0x7f800000, nan: 0x7fc00000, pi: 0x40490000 }
];

for (const spec of ieeeFormats) {
  test(`${spec.name}: reference values and all encodings round-trip`, () => {
    const format = createBinaryFormat(...spec.args);
    const minSubnormal = 2 ** (-126 - spec.fractionBits);
    const maxFinite = (2 - 2 ** -spec.fractionBits) * 2 ** 127;
    for (const [word, expected] of [[0, 0], [spec.one, 1], [spec.normal, 2 ** -126],
      [spec.min, minSubnormal], [spec.max, maxFinite], [spec.inf, Infinity], [spec.nan, NaN],
      [2 ** (spec.width + spec.offset - 1), -0]]) {
      setWord(format, word);
      assert.equal(format.read(), expected);
    }
    for (let code = 0; code < 2 ** spec.width; code++) {
      const word = code * 2 ** spec.offset;
      setWord(format, word);
      const value = format.read();
      format.write(value);
      if (Number.isNaN(value)) assert.ok(Number.isNaN(format.read()));
      else assert.equal(getWord(format), word);
    }
    format.write(Math.PI);
    assert.equal(getWord(format), spec.pi);
  });

  test(`${spec.name}: ties, carries, signed underflow, and overflow`, () => {
    const format = createBinaryFormat(...spec.args);
    const step = 2 ** -spec.fractionBits;
    const min = 2 ** (-126 - spec.fractionBits);
    const max = (2 - step) * 2 ** 127;
    const threshold = (2 - step / 2) * 2 ** 127;
    for (const sign of [1, -1]) {
      for (const [input, expected] of [
        [1 + step / 2, 1], [1 + 1.5 * step, 1 + 2 * step],
        [2 - step / 4, 2], [min / 2, 0], [min * 0.75, min],
        [2 ** -126 - min / 2, 2 ** -126], [max, max],
        [threshold * (1 - 2 ** -40), max], [threshold, Infinity],
        [Number.MAX_VALUE, Infinity], [Infinity, Infinity], [Number.MIN_VALUE, 0]
      ]) assert.equal(format.round(sign * input), sign * expected);
    }
    // These inputs become exact midpoints if first rounded through Float32.
    assert.equal(format.round(1 + step / 2 + 2 ** -30), 1 + step);
    assert.equal(format.round(1 + step / 2 - 2 ** -30), 1);
    assert.ok(Number.isNaN(format.round(NaN)));
  });
}

test('complete page initializes all formats and connects visibility and editing controls', () => {
  const elements = new Map();
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    assert.ok(!elements.has(id), `duplicate id ${id}`);
    elements.set(id, {
      value: '',
      querySelector(selector) {
        const index = /data-index="(\d+)"/.exec(selector)[1];
        assert.ok(this.innerHTML.includes(`data-index="${index}"`));
        return {};
      }
    });
  }
  const sections = new Map([...html.matchAll(/<section\b[^>]*data-format="([^"]+)"/g)]
    .map(([, name]) => [name, { hidden: false }]));
  const toggles = [...html.matchAll(/data-format-toggle="([^"]+)"/g)].map(([, name]) => ({
    dataset: { formatToggle: name }, checked: true,
    addEventListener(event, handler) { this[event] = handler; }
  }));
  const pageDocument = {
    activeElement: null,
    getElementById(id) { assert.ok(elements.has(id), `missing ${id}`); return elements.get(id); },
    querySelectorAll: () => toggles,
    querySelector: selector => sections.get(/data-format="([^"]+)"/.exec(selector)[1])
  };
  const context = vm.createContext({ document: pageDocument });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../float16.js'), 'utf8'), context);
  vm.runInContext(html.match(/<script>\s*([\s\S]*?)<\/script>/)[1], context);
  assert.equal(sections.size, 11);
  assert.equal(toggles.length, 11);
  for (const toggle of toggles) {
    toggle.checked = false;
    toggle.change();
    assert.equal(sections.get(toggle.dataset.formatToggle).hidden, true);
    toggle.checked = true;
    toggle.change();
    assert.equal(sections.get(toggle.dataset.formatToggle).hidden, false);
  }
  // Exercise the shared editor for the original typed arrays as well as the
  // new widths; all formats start at pi and must accept decimal edits.
  for (const [suffix, expectedHex, signHex] of [
    ['16', '3C00', 'BC00'], ['32', '3F800000', 'BF800000'],
    ['64', '3FF0000000000000', 'BFF0000000000000'],
    ['BF16', '3F80', 'BF80'], ['TF32', '3F800000', 'BF800000'], ['E2M1', '2', 'A']
  ]) {
    const output = elements.get(`output${suffix}`);
    const hex = elements.get(`hex${suffix}`);
    assert.ok(Number(output.value) > 0);
    pageDocument.activeElement = output;
    output.value = '1';
    output.oninput();
    assert.equal(hex.value, expectedHex);
    pageDocument.activeElement = null;
    elements.get(`input${suffix}`).onmousedown({ target: { dataset: { index: '0' } } });
    assert.equal(output.value, '-1');
    assert.equal(hex.value, signHex);
    pageDocument.onmouseup();
  }
});

test('FP4 E2M1: all 16 encodings, signed zeros, ties, and NVIDIA saturation', () => {
  const format = createBinaryFormat(2, 1, 1, true);
  const values = [0, 0.5, 1, 1.5, 2, 3, 4, 6];
  for (const sign of [1, -1]) {
    const signCode = sign < 0 ? 8 : 0;
    for (let code = 0; code < 8; code++) {
      setWord(format, signCode + code);
      assert.equal(format.read(), sign * values[code]);
      format.write(format.read());
      assert.equal(getWord(format), signCode + code);
    }
    for (let code = 0; code < 7; code++) {
      const midpoint = (values[code] + values[code + 1]) / 2;
      assert.equal(format.round(sign * (midpoint - 1e-10)), sign * values[code]);
      assert.equal(format.round(sign * midpoint), sign * values[code % 2 ? code + 1 : code]);
      assert.equal(format.round(sign * (midpoint + 1e-10)), sign * values[code + 1]);
    }
    for (const value of [6, 7, 1e300, Infinity]) assert.equal(format.round(sign * value), sign * 6);
    assert.equal(format.round(sign * Number.MIN_VALUE), sign * 0);
  }
  assert.equal(format.round(NaN), 6);
});

function mount(format, exponentBits) {
  const cells = new Map();
  const input = { querySelector: selector => {
    if (!cells.has(selector)) cells.set(selector, {});
    return cells.get(selector);
  } };
  const output = { value: '' };
  const help = {};
  const hex = { value: '' };
  document.activeElement = null;
  load(format, exponentBits, input, output, help, hex, format);
  return { input, output, help, hex, cells };
}

test('FP4: four editable cells, one hex digit, sign toggle and drag', () => {
  const format = createBinaryFormat(2, 1, 1, true);
  const { input, output, hex, cells } = mount(format, 2);
  assert.equal(cells.size, 4);
  assert.equal(hex.value, '0');
  for (let code = 0; code < 16; code++) {
    document.activeElement = hex;
    hex.value = code.toString(16);
    hex.oninput();
    assert.equal(getWord(format), code);
    document.activeElement = output;
    output.oninput();
    assert.equal(hex.value, code.toString(16).toUpperCase());
  }
  document.activeElement = hex;
  hex.value = '2';
  hex.oninput();
  assert.equal(output.value, '1');
  document.activeElement = null;
  input.onmousedown({ target: { dataset: { index: '0' } } });
  assert.equal(hex.value, 'A');
  assert.equal(output.value, '-1');
  document.onmousemove({ target: { dataset: { index: '3' } } });
  assert.equal(hex.value, 'B');
  assert.equal(output.value, '-1.5');
  document.onmouseup();
  document.activeElement = hex;
  hex.value = 'FF';
  hex.oninput();
  assert.equal(getWord(format), 0xb, 'reject a second hex digit');
  document.activeElement = output;
  for (const [text, expected] of [['NaN', '7'], ['inf', '7'], ['-inf', 'F'], ['-0', '8']]) {
    output.value = text;
    output.oninput();
    assert.equal(hex.value, expected);
  }
  document.activeElement = null;
});

for (const spec of ieeeFormats) {
  test(`${spec.name}: bit layout, hex editing, and infinity expression`, () => {
    const format = createBinaryFormat(...spec.args);
    const { input, output, help, hex, cells } = mount(format, 8);
    assert.equal(cells.size, spec.width);
    assert.equal((input.innerHTML.match(/class="exponent"/g) || []).length, 8);
    assert.equal((input.innerHTML.match(/class="fraction"/g) || []).length, spec.fractionBits);
    document.activeElement = hex;
    hex.value = spec.one.toString(16);
    hex.oninput();
    assert.equal(output.value, '1');
    if (spec.name === 'TF32') {
      hex.value = '3F801FFF';
      hex.oninput();
      assert.equal(output.value, '1');
      assert.equal(getWord(format), 0x3f800000);
    }
    document.activeElement = null;
    hex.onblur();
    assert.equal(hex.value, spec.one.toString(16).toUpperCase());
    input.onmousedown({ target: { dataset: { index: String(spec.width - 1) } } });
    assert.equal(format.read(), 1 + 2 ** -spec.fractionBits);
    document.onmouseup();
    document.activeElement = output;
    output.value = '-1e300';
    output.oninput();
    document.activeElement = null;
    output.onblur();
    assert.equal(output.value, '-Infinity');
    assert.equal(help.innerHTML.replace(/<sup>/g, '^').replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, '').replace(/&times;/g, '×'), '-1×2^128×1');
    document.activeElement = hex;
    hex.value = spec.nan.toString(16);
    hex.oninput();
    assert.equal(output.value, 'NaN');
    document.activeElement = null;
  });
}
