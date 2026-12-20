const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// Exercise the page's actual converter and event handlers without dependencies.
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const document = { activeElement: null };
const { createFP8, load } = vm.runInNewContext(
  html.slice(html.indexOf('  function load('), html.indexOf('  var fp8E4M3 =')) +
  '\n({ createFP8, load });', { document }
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
