const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// Exercise the page's actual converter and event handlers without dependencies.
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const document = { activeElement: null };
const { createFP8, createFP8Scale, load } = vm.runInNewContext(
  html.slice(html.indexOf('  function load('), html.indexOf('  var fp8E4M3 =')) +
  '\n({ createFP8, createFP8Scale, load });', { document }
);

const formats = [
  { name: 'E4M3', args: [4, 3, 7, true], max: 240, threshold: 248, min: 2 ** -9, inf: 0x78 },
  { name: 'E5M2', args: [5, 2, 15, true], max: 57344, threshold: 61440, min: 2 ** -16, inf: 0x7c },
  { name: 'E4M3FN', args: [4, 3, 7, false], max: 448, min: 2 ** -9 }
];

for (const spec of formats) {
  test(`${spec.name}: overflow, infinities, NaN, and signed underflow`, () => {
    const format = createFP8(...spec.args);
    const bytes = new Uint8Array(format.buffer);
    for (const sign of [1, -1]) {
      assert.equal(format.round(sign * spec.max), sign * spec.max);
      for (const magnitude of [spec.threshold || 449, 1e30, Number.MAX_VALUE, Infinity]) {
        format.write(sign * magnitude);
        assert.equal(format.read(), sign * (spec.inf ? Infinity : spec.max));
        assert.equal(bytes[0], (sign < 0 ? 0x80 : 0) | (spec.inf || 0x7e));
      }
      if (spec.inf) {
        assert.equal(format.round(sign * (spec.threshold - 0.001)), sign * spec.max);
        assert.equal(format.round(sign * (spec.threshold + 0.001)), sign * Infinity);
      }
      for (const magnitude of [0, Number.MIN_VALUE, spec.min / 2]) {
        assert.ok(Object.is(format.round(sign * magnitude), sign * 0));
      }
      assert.equal(format.round(sign * spec.min * 0.75), sign * spec.min);
      assert.equal(format.round(sign * spec.min), sign * spec.min);
    }
    assert.ok(Number.isNaN(format.round(NaN)));
  });

  test(`${spec.name}: all encodings round-trip and adjacent midpoints tie to even`, () => {
    const format = createFP8(...spec.args);
    const bytes = new Uint8Array(format.buffer);
    for (let code = 0; code < 256; code++) {
      bytes[0] = code;
      const value = format.read();
      format.write(value);
      if (Number.isNaN(value)) assert.ok(Number.isNaN(format.read()));
      else assert.equal(bytes[0], code);
    }
    for (let code = 0; code < 127; code++) {
      bytes[0] = code;
      const lower = format.read();
      bytes[0] = code + 1;
      const upper = format.read();
      if (!Number.isFinite(lower) || !Number.isFinite(upper)) continue;
      for (const sign of [1, -1]) {
        format.write(sign * (lower + upper) / 2);
        assert.equal(bytes[0], (sign < 0 ? 0x80 : 0) | (code % 2 ? code + 1 : code));
      }
    }
  });
}

test('decimal input and hex input display FP8 special values correctly', () => {
  function formulaText(help) {
    return help.innerHTML.replace(/<sup>/g, '^').replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, '').replace(/&times;/g, '×');
  }

  for (const spec of formats) {
    const format = createFP8(...spec.args);
    const input = { querySelector: () => ({}) };
    const output = { value: '' };
    const help = {};
    const hex = { value: '' };
    document.activeElement = null;
    load(format, spec.args[0], input, output, help, hex, format);
    for (const [text, negative] of [['1e300', false], ['-1e300', true], ['inf', false], ['-inf', true]]) {
      document.activeElement = output;
      output.value = text;
      output.oninput();
      assert.equal(output.value, text, 'preserve text while editing');
      const code = (negative ? 0x80 : 0) | (spec.inf || 0x7e);
      assert.equal(hex.value, code.toString(16).toUpperCase());
      document.activeElement = null;
      output.onblur();
      assert.equal(output.value, (negative ? '-' : '') + (spec.inf ? 'Infinity' : '448'));
      if (spec.inf) {
        assert.equal(formulaText(help), `${negative ? -1 : 1}×2^${spec.name === 'E4M3' ? 8 : 16}×1`);
      }
    }
    document.activeElement = hex;
    hex.value = '7F';
    hex.oninput();
    assert.equal(output.value, 'NaN');
    assert.equal(help.textContent, 'NaN');
    if (spec.inf) {
      hex.value = spec.inf.toString(16);
      hex.oninput();
      assert.equal(output.value, 'Infinity');
      assert.equal(formulaText(help), `1×2^${spec.name === 'E4M3' ? 8 : 16}×1`);
    }
  }
  document.activeElement = null;
});

const scales = [
  { name: 'E8M0', args: [0, 127, true], exponentBits: 8, min: 2 ** -127, max: 2 ** 127,
    unitCode: 0x7f, piCode: 0x81, piValue: 4, highBitValue: 2 },
  { name: 'E6M2', args: [2, 48, false], exponentBits: 6, min: 2 ** -48, max: 49152,
    unitCode: 0xc0, piCode: 0xc6, piValue: 3, highBitValue: 2 ** -16 }
];

for (const spec of scales) {
  test(`${spec.name}: scale encoding reference values and all 256 round-trips`, () => {
    const format = createFP8Scale(...spec.args);
    const bytes = new Uint8Array(format.buffer);
    for (const [code, expected] of [[0, spec.min], [spec.unitCode, 1],
      [0x80, spec.highBitValue], [0xfe, spec.max], [0xff, NaN]]) {
      bytes[0] = code;
      assert.equal(format.read(), expected);
    }
    for (let code = 0; code < 256; code++) {
      bytes[0] = code;
      const value = format.read();
      if (code !== 255) assert.ok(value > 0 && Number.isFinite(value));
      format.write(value);
      assert.equal(bytes[0], code);
    }
    format.write(Math.PI);
    assert.equal(bytes[0], spec.piCode);
    assert.equal(format.read(), spec.piValue);
  });

  test(`${spec.name}: saturation, zero, and invalid unsigned inputs`, () => {
    const format = createFP8Scale(...spec.args);
    for (const value of [0, -0, Number.MIN_VALUE, spec.min / 2, spec.min]) {
      assert.equal(format.round(value), spec.min);
    }
    for (const value of [spec.max, spec.max * 2, Number.MAX_VALUE, Infinity]) {
      assert.equal(format.round(value), spec.max);
    }
    for (const value of [-Number.MIN_VALUE, -1, -Infinity, NaN]) {
      format.write(value);
      assert.ok(Number.isNaN(format.read()));
      assert.equal(new Uint8Array(format.buffer)[0], 0xff);
    }
  });

  test(`${spec.name}: rounding across every adjacent finite pair`, () => {
    const format = createFP8Scale(...spec.args);
    const bytes = new Uint8Array(format.buffer);
    for (let code = 0; code < 254; code++) {
      bytes[0] = code;
      const lower = format.read();
      bytes[0] = code + 1;
      const upper = format.read();
      const midpoint = (lower + upper) / 2;
      const roundUp = spec.name === 'E8M0';
      for (const [value, expectedCode] of [
        [lower, code],
        [lower * (1 + Number.EPSILON), roundUp ? code + 1 : code],
        [midpoint * (1 - Number.EPSILON), roundUp ? code + 1 : code],
        [midpoint, roundUp || code % 2 ? code + 1 : code],
        [midpoint * (1 + Number.EPSILON), code + 1],
        [upper, code + 1]
      ]) {
        format.write(value);
        assert.equal(bytes[0], expectedCode, `rounding ${value} between codes ${code} and ${code + 1}`);
      }
    }
  });

  test(`${spec.name}: unsigned bit layout, decimal/hex editing, and high-bit toggle`, () => {
    const format = createFP8Scale(...spec.args);
    const input = { querySelector: () => ({}) };
    const output = { value: '' };
    const help = {};
    const hex = { value: '' };
    document.activeElement = null;
    load(format, spec.exponentBits, input, output, help, hex, format);
    assert.equal((input.innerHTML.match(/class="exponent"/g) || []).length, spec.exponentBits);
    assert.equal((input.innerHTML.match(/class="fraction"/g) || []).length, 8 - spec.exponentBits);
    assert.ok(!input.innerHTML.includes('class="sign"'));
    assert.ok(!help.innerHTML.includes('class="sign"'));
    assert.ok(help.innerHTML.includes(`<sup>-${spec.name === 'E8M0' ? 127 : 48}</sup>`));
    // Every displayed decimal must convert back to the original hex code.
    for (let code = 0; code < 256; code++) {
      document.activeElement = hex;
      hex.value = code.toString(16).padStart(2, '0');
      hex.oninput();
      document.activeElement = output;
      output.oninput();
      assert.equal(hex.value, code.toString(16).padStart(2, '0').toUpperCase());
    }
    assert.equal(output.value, 'NaN');
    assert.equal(help.textContent, 'NaN');
    output.value = String(Math.PI);
    output.oninput();
    document.activeElement = null;
    output.onblur();
    assert.equal(output.value, String(spec.piValue));
    document.activeElement = hex;
    hex.value = '00';
    hex.oninput();
    document.activeElement = null;
    input.onmousedown({ target: { dataset: { index: '0' } } });
    assert.equal(hex.value, '80');
    assert.equal(format.read(), spec.highBitValue);
    document.onmouseup();
    document.activeElement = null;
  });
}
