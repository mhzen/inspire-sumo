const ExcelWorkbook = (() => {
  const encoder = new TextEncoder();
  const write16 = (bytes, offset, value) => new DataView(bytes.buffer).setUint16(offset, value, true);
  const write32 = (bytes, offset, value) => new DataView(bytes.buffer).setUint32(offset, value, true);

  function crc32(bytes) {
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ -1) >>> 0;
  }

  function zip(files) {
    const entries = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;
    for (const [path, xml] of Object.entries(files)) {
      const name = encoder.encode(path);
      const data = encoder.encode(xml);
      const sum = crc32(data);
      const local = new Uint8Array(30);
      write32(local, 0, 0x04034b50);
      write16(local, 4, 20);
      write16(local, 12, 33);
      write32(local, 14, sum);
      write32(local, 18, data.length);
      write32(local, 22, data.length);
      write16(local, 26, name.length);

      const central = new Uint8Array(46);
      write32(central, 0, 0x02014b50);
      write16(central, 4, 20);
      central.set(local.subarray(4, 30), 6);
      write32(central, 42, offset);
      entries.push(local, name, data);
      directory.push(central, name);
      offset += local.length + name.length + data.length;
      directorySize += central.length + name.length;
    }
    const end = new Uint8Array(22);
    write32(end, 0, 0x06054b50);
    write16(end, 8, directory.length / 2);
    write16(end, 10, directory.length / 2);
    write32(end, 12, directorySize);
    write32(end, 16, offset);
    const output = new Uint8Array(offset + directorySize + end.length);
    let cursor = 0;
    for (const part of [...entries, ...directory, end]) {
      output.set(part, cursor);
      cursor += part.length;
    }
    return output;
  }

  const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const packageRelations = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const officeRelations = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const escape = value => value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
    .replace(/_x[0-9a-f]{4}_/gi, match => '_x005F_' + match.slice(1))
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

  function workbook(rows) {
    const sheet = rows.map((row, i) => '<row r="' + (i + 1) + '">' + row.map((value, column) => {
      if (value === '') return '';
      const ref = String.fromCharCode(65 + column) + (i + 1);
      if (typeof value === 'number') return '<c r="' + ref + '"><v>' + value + '</v></c>';
      return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + escape(value) + '</t></is></c>';
    }).join('') + '</row>').join('');
    const lastColumn = String.fromCharCode(64 + rows[0].length);
    return zip({
      '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      '_rels/.rels': '<Relationships xmlns="' + packageRelations + '">' +
        '<Relationship Id="rId1" Type="' + officeRelations + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': '<workbook xmlns="' + spreadsheet + '" xmlns:r="' + officeRelations +
        '"><bookViews><workbookView/></bookViews><sheets><sheet name="Pertandingan" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships xmlns="' + packageRelations + '">' +
        '<Relationship Id="rId1" Type="' + officeRelations + '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml': '<worksheet xmlns="' + spreadsheet + '">' +
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
        '<cols><col min="1" max="2" width="12" customWidth="1"/><col min="3" max="4" width="28" customWidth="1"/>' +
        '<col min="5" max="21" width="26" customWidth="1"/></cols><sheetData>' + sheet +
        '</sheetData><autoFilter ref="A1:' + lastColumn + rows.length + '"/></worksheet>'
    });
  }

  return workbook;
})();
if (typeof module !== 'undefined') module.exports = ExcelWorkbook;
