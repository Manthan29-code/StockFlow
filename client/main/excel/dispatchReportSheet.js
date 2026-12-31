const ExcelJS = require('exceljs');
const { EXPORT_HEADERS } = require('@stockflow/shared');

function formatDateSlash(str) {
  if (!str) return '';
  const match = String(str).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${parseInt(match[3], 10)}/${parseInt(match[2], 10)}/${match[1]}`;
  }
  return String(str);
}

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } },
};

function styleRowCells(row, { bold = false, fillArgb = null } = {}) {
  for (let c = 1; c <= 9; c++) {
    const cell = row.getCell(c);
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    if (bold) {
      cell.font = { ...(cell.font || {}), bold: true };
    }
    if (fillArgb) {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: fillArgb },
      };
    }
  }
}

function mergeHeaderBand(sheet, rowNum) {
  sheet.mergeCells(rowNum, 1, rowNum, 2); // A:B
  sheet.mergeCells(rowNum, 4, rowNum, 5); // D:E
  sheet.mergeCells(rowNum, 6, rowNum, 7); // F:G (gives INVOICE NO / INVOICE DATE room on 1 line)
  sheet.mergeCells(rowNum, 8, rowNum, 9); // H:I
}

/**
 * Creates a Dispatch Report Excel workbook matching the factory Dispatch Report layout.
 * @param {Object} report - Output from /api/dispatch-report
 * @returns {ExcelJS.Workbook}
 */
function createDispatchReportWorkbook(report) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Dispatch Report');

  // Optimal column widths
  sheet.getColumn(1).width = 8;   // SR NO
  sheet.getColumn(2).width = 26;  // DISPATCH ITEM
  sheet.getColumn(3).width = 10;  // QTY
  sheet.getColumn(4).width = 8;   // SR NO
  sheet.getColumn(5).width = 28;  // BOM ITEM
  sheet.getColumn(6).width = 12;  // USE QTY
  sheet.getColumn(7).width = 11;  // UNIT / INVOICE NO
  sheet.getColumn(8).width = 15;  // INWARD NO
  sheet.getColumn(9).width = 14;  // DATE

  const from = report.dispatchFrom || {};
  const to = report.deliveryTo || {};

  // Row 1: Title Banner
  const titleRow = sheet.addRow(['DISPATCH REPORT']);
  sheet.mergeCells(1, 1, 1, 9);
  titleRow.height = 22;
  styleRowCells(titleRow, { bold: true, fillArgb: 'FFD9E8FB' });

  // Row 2: Section Labels + INVOICE NO
  const r2 = sheet.addRow([
    'Dispatch from', '', '',
    'Delivery to', '',
    'INVOICE NO', '',
    report.outwardNo || '', '',
  ]);
  mergeHeaderBand(sheet, 2);
  styleRowCells(r2);

  // Row 3: Blank spacer row
  const r3 = sheet.addRow(['', '', '', '', '', '', '', '', '']);
  mergeHeaderBand(sheet, 3);
  styleRowCells(r3);

  // Row 4: Company Name + Party Name + INVOICE DATE
  const r4 = sheet.addRow([
    from.name || '', '', '',
    to.name || '', '',
    'INVOICE DATE', '',
    formatDateSlash(report.invoiceDate), '',
  ]);
  mergeHeaderBand(sheet, 4);
  styleRowCells(r4);

  // Row 5: Address Line 1 + Party Address
  const r5 = sheet.addRow([
    from.addressLine1 || '', '', '',
    to.address || '', '', '',
    '', '', '',
  ]);
  mergeHeaderBand(sheet, 5);
  styleRowCells(r5);

  // Row 6: Address Line 2
  const r6 = sheet.addRow([
    from.addressLine2 || '', '', '',
    '', '', '',
    '', '', '',
  ]);
  mergeHeaderBand(sheet, 6);
  styleRowCells(r6);

  // Row 7: Clean gap row before table
  const r7 = sheet.addRow([]);
  r7.height = 10;

  // Row 8: Table Header
  const H = EXPORT_HEADERS.DISPATCH_REPORT;
  const headerRow = sheet.addRow([
    H.SR_NO,
    H.DISPATCH_ITEM,
    H.QTY,
    H.BOM_SR_NO,
    H.BOM_ITEM,
    H.USE_QTY,
    H.UNIT,
    H.REF_NO,
    H.DATE,
  ]);
  headerRow.height = 20;
  styleRowCells(headerRow, { bold: true });

  // Row 9: Blank spacer row under header
  const spacerAfterHeader = sheet.addRow(['', '', '', '', '', '', '', '', '']);
  styleRowCells(spacerAfterHeader);

  // Item rows
  const items = report.items || [];
  items.forEach((item, itemIdx) => {
    const bomItems = item.bomItems && item.bomItems.length > 0 ? item.bomItems : [null];

    bomItems.forEach((b, bIdx) => {
      const isFirst = bIdx === 0;
      const row = sheet.addRow([
        isFirst ? item.srNo : '',
        isFirst ? item.dispatchItem : '',
        isFirst ? Number(item.qty) : '',
        b ? b.srNo : '',
        b ? b.bomItem : '',
        b ? Number(b.useQty) : '',
        b ? b.unit : '',
        b ? b.refNo : '',
        b ? formatDateSlash(b.date) : '',
      ]);
      styleRowCells(row);
      if (isFirst) {
        const qNum = Number(item.qty);
        row.getCell(3).numFmt = Number.isInteger(qNum) ? '#,##0' : '#,##0.##';
      }
      if (b) {
        const uNum = Number(b.useQty);
        row.getCell(6).numFmt = Number.isInteger(uNum) ? '#,##0' : '#,##0.##';
      }
    });

    if (itemIdx < items.length - 1) {
      const gapRow = sheet.addRow(['', '', '', '', '', '', '', '', '']);
      styleRowCells(gapRow);
    }
  });

  // Configure A4 print setup in Excel too
  sheet.pageSetup = {
    paperSize: 9, // A4
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };

  return workbook;
}

module.exports = {
  createDispatchReportWorkbook,
};
