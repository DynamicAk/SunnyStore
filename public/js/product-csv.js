// Preserve source rows locally for error reports; send only recognized fields to the API.
export function parseProductCSV(text) {
  const records = [];
  let row = [], cell = '', quoted = false, closed = false, invalid = false;
  let line = 1, startLine = 1, start = 0;
  text = text.replace(/^\uFEFF/, '');
  const finishCell = () => { row.push(cell); cell = ''; closed = false; };
  const finishRow = end => {
    finishCell();
    if (row.some(value => value.trim()) || invalid) records.push({
      line: startLine, cells: row, raw: text.slice(start, end),
      reason: invalid ? 'Malformed CSV quoting' : '',
    });
    row = []; invalid = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const newline = c === '\n' || c === '\r';
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else {
        cell += c;
        if (newline) {
          if (c === '\r' && text[i + 1] === '\n') { cell += '\n'; i++; }
          line++;
        }
      }
    } else if (c === ',') finishCell();
    else if (newline) {
      finishRow(i);
      if (c === '\r' && text[i + 1] === '\n') i++;
      line++; startLine = line; start = i + 1;
    } else if (c === '"' && !cell && !closed) quoted = true;
    else if (closed || c === '"') { if (c.trim()) invalid = true; }
    else cell += c;
  }
  if (quoted) invalid = true;
  if (cell || row.length || invalid || closed) finishRow(text.length);
  const aliases = {
    'product name':'name', product:'name', name:'name', category:'category', type:'type', 'product type':'type',
    size:'size', weight:'size', 'pack size':'size', 'pack size / selling unit':'size', variant:'size',
    price:'price', 'price inr':'price', 'offer price':'offer', 'offer inr':'offer', offer:'offer',
    'minimum weight':'min', 'minimum weight (g)':'min', min:'min', description:'description',
    'image url':'image', image:'image', imageurl:'image',
    'product id':'productId', productid:'productId', 'variant id':'variantId', variantid:'variantId',
  };
  const heading = records.shift();
  const header = heading?.cells || [];
  const keys = header.map(v => Object.hasOwn(aliases, v.trim().toLowerCase()) ? aliases[v.trim().toLowerCase()] : '');
  if (!heading || heading.reason || ['name','category','type','size','price'].some(k => !keys.includes(k)) ||
      new Set(keys.filter(Boolean)).size !== keys.filter(Boolean).length)
    throw Error('CSV requires Product Name, Category, Type, Size and Price columns (no duplicate columns).');
  if (!records.length || records.length > 500) throw Error('Choose a CSV with 1 to 500 product rows.');
  for (const record of records) {
    if (!record.reason && record.cells.length !== header.length)
      record.reason = 'Expected ' + header.length + ' columns, found ' + record.cells.length;
    record.data = Object.fromEntries(keys.map((k,i) => [k,record.cells[i]?.trim() || '']).filter(([k]) => k));
  }
  return { header, records };
}

export function csv(rows) {
  return rows.map(row => row.map(value => {
    const cell = String(value ?? '');
    // Prevent spreadsheet formula execution, including values in rejected rows.
    return '"' + (/^[\s]*[=+\-@]|^[\t\r\n]/.test(cell) ? "'" : '') + cell.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
}

export function errorCSV(header, errors) {
  // Avoid accumulating report columns if a corrected error CSV is imported again.
  const reportNames = ['CSV Row', 'Error Reason', 'Original Malformed Row'];
  const columns = header.map((name, index) => ({ name, index }))
    .filter(({name}) => !reportNames.some(report => report.toLowerCase() === name.trim().toLowerCase()));
  return csv([
    [...columns.map(c => c.name), ...reportNames],
    ...errors.map(({ record, reason }) => [
      ...columns.map(c => record.cells[c.index] ?? ''), record.line, reason, record.reason ? record.raw : '',
    ]),
  ]);
}
