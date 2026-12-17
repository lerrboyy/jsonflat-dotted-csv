// Fastest Nested JSON Flattener to Dotted CSV.
//
// One native JSON.parse, then a walk over a path-node tree: each distinct
// key path is a node holding its dotted name, a null-prototype dict of child
// nodes, and its interned column index. Dotted names are built once per
// distinct column instead of once per cell. Cells are collected per row as
// flat [columnIndex, text] pairs, columns are sorted in JavaScript's default
// string order, and rows are emitted through a reusable buffer (dense join
// or sparse gap-fill) in flushed chunks.

import { readdirSync, readFileSync, openSync, writeSync, closeSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const inName = readdirSync(inDir)[0];
const rows = JSON.parse(readFileSync(inDir + '/' + inName, 'utf8'));

// Column interning: full dotted name -> column index (null-prototype so
// __proto__ / constructor keys are ordinary entries).
const colOf = Object.create(null);
const colNames = [];

// Path-node tree root. Node: { name, kids, col } where col is -1 until the
// path is seen as a leaf.
const root = { name: '', kids: Object.create(null), col: -1 };

const NEEDS_QUOTE = /[,"\n\r]/;

function quoteField(s) {
  if (!NEEDS_QUOTE.test(s)) return s;
  return '"' + s.replaceAll('"', '""') + '"';
}

// CSV text for an array cell. JSON.stringify output never contains a raw
// LF/CR, so quoting is needed exactly when it holds a comma or a quote:
// length >= 2 always has a separator comma, [] never quotes, and a single
// element quotes only if its own text does (string / non-empty object /
// nested array that itself quotes).
// Would JSON.stringify(a) contain a comma or a quote (the only characters
// that force CSV quoting of an array cell)? Decided from shape alone.
function arrayNeedsQuote(a) {
  const n = a.length;
  if (n === 0) return false;
  if (n > 1) return true;
  const e = a[0];
  if (e === null) return false;
  const t = typeof e;
  if (t === 'string') return true;
  if (t !== 'object') return false;
  if (Array.isArray(e)) return arrayNeedsQuote(e);
  for (const k in e) return true;
  return false;
}

function arrayCell(a) {
  const text = JSON.stringify(a);
  return arrayNeedsQuote(a) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

function walk(obj, node, cells) {
  const kids = node.kids;
  for (const key in obj) {
    let child = kids[key];
    if (child === undefined) {
      child = {
        name: node.name === '' ? key : node.name + '.' + key,
        kids: Object.create(null),
        col: -1,
      };
      kids[key] = child;
    }
    const v = obj[key];
    const t = typeof v;
    if (t === 'object' && v !== null && !Array.isArray(v)) {
      walk(v, child, cells);
      continue;
    }
    let col = child.col;
    if (col < 0) {
      const existing = colOf[child.name];
      if (existing === undefined) {
        col = colNames.length;
        colOf[child.name] = col;
        colNames.push(child.name);
      } else {
        col = existing;
      }
      child.col = col;
    }
    let cell;
    if (t === 'string') cell = quoteField(v);
    else if (v === null) cell = '';
    else if (t === 'object') cell = arrayCell(v);
    else cell = String(v);
    cells.push(col, cell);
  }
}

const rowCells = new Array(rows.length);
let maxCells = 0;
for (let i = 0; i < rows.length; i++) {
  const cells = [];
  walk(rows[i], root, cells);
  rowCells[i] = cells;
  if (cells.length > maxCells) maxCells = cells.length;
}

const sortedNames = colNames.slice().sort();
const nCols = sortedNames.length;
const posOfCol = new Int32Array(nCols);
for (let i = 0; i < nCols; i++) posOfCol[colOf[sortedNames[i]]] = i;

const outName = inName.endsWith('.in') ? inName.slice(0, -3) + '.out' : inName + '.out';
const fd = openSync(outDir + '/' + outName, 'w');

let parts = [];
let partsLen = 0;
function emit(s) {
  parts.push(s);
  partsLen += s.length;
  if (partsLen >= 262144) {
    writeSync(fd, parts.join(''));
    parts = [];
    partsLen = 0;
  }
}

// Header (always written, even when empty).
if (nCols === 0) {
  emit('\n');
} else {
  const head = new Array(nCols);
  for (let i = 0; i < nCols; i++) head[i] = quoteField(sortedNames[i]);
  emit(head.join(',') + '\n');
}

const buffer = new Array(nCols).fill('');
const positions = new Int32Array(Math.max(1, maxCells / 2));

for (let r = 0; r < rowCells.length; r++) {
  const cells = rowCells[r];
  const k = cells.length / 2;
  if (nCols === 0) {
    emit('\n');
    continue;
  }
  for (let i = 0; i < k; i++) {
    const pos = posOfCol[cells[i * 2]];
    positions[i] = pos;
    buffer[pos] = cells[i * 2 + 1];
  }
  if (k * 3 >= nCols) {
    // Dense row: one native join over the whole buffer.
    emit(buffer.join(',') + '\n');
  } else {
    // Sparse row: sort filled positions natively, gap-fill commas as
    // pieces straight into the output chunk (no per-line string copy).
    const filled = positions.subarray(0, k).sort();
    let prev = -1;
    for (let i = 0; i < k; i++) {
      const pos = filled[i];
      emit(','.repeat(pos - prev - (prev < 0 ? 1 : 0)));
      emit(buffer[pos]);
      prev = pos;
    }
    emit(','.repeat(k === 0 ? nCols - 1 : nCols - 1 - prev) + '\n');
  }
  for (let i = 0; i < k; i++) buffer[positions[i]] = '';
}

if (parts.length > 0) writeSync(fd, parts.join(''));
closeSync(fd);
