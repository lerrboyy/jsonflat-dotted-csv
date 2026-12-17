# Fastest Nested JSON Flattener to Dotted CSV

[![make.fun competition](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![make.fun rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/lerrboyy/jsonflat-dotted-csv/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![make.fun reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/lerrboyy/jsonflat-dotted-csv/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

Entry for the make.fun bounty "Fastest Nested JSON Flattener to Dotted CSV":
flatten a JSON array of objects into one CSV table, least CPU time wins.

## How it works

- One native `JSON.parse` of the input file — no hand-rolled scanner.
- A path-node tree instead of dotted-string building: each distinct key path
  is a node holding its dotted name, a null-prototype dict of child nodes and
  its interned column index. Dotted names are built once per distinct column,
  not once per cell, which matters most on deeply nested input. Column
  interning by full name merges a dotted key (`"a.b"`) with the nested path
  (`a` → `b`) into one column, and null-prototype dicts keep `__proto__` /
  `constructor` keys ordinary.
- Cells are collected per row as flat `[columnIndex, text]` pairs. Strings
  are quoted only when they contain a comma, quote, LF or CR (inner quotes
  doubled); arrays stay one cell as compact `JSON.stringify` text, with the
  quoting decision made from the array's shape instead of rescanning its
  text; null and missing fields are empty cells; empty objects name no
  column.
- Columns are sorted in JavaScript's default string order (UTF-16 code
  units). Rows are emitted through a reusable buffer — one native join for
  dense rows, sorted-position gap-fill with `','.repeat(gap)` for sparse
  rows — and flushed to disk in chunks. LF line ends throughout, header
  always written, byte-exact output.

## Run

```sh
MAKEFUN_INPUT_DIR=/input MAKEFUN_OUTPUT_DIR=/output node main.ts
```

Reads the single `<id>.in` file in the input directory and writes
`<id>.out` in the output directory. Node.js 22, standard library only.

## License

MIT
