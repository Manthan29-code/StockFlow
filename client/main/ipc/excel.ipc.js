const { ipcMain, dialog, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { getConfig } = require('../config');
const { request } = require('../httpClient');
const { buildAllWorkbooks } = require('../excel/workbookBuilder');
const { createMaterialWorkbook } = require('../excel/materialSheet');
const { buildMaterialPdfHtml, buildPartyBomPdfHtml, buildDispatchReportPdfHtml } = require('../excel/pdfBuilder');
const { createBomWorkbook } = require('../excel/bomSheet');
const { createDispatchReportWorkbook } = require('../excel/dispatchReportSheet');
const { getMaterialFileName } = require('../excel/fileNames');
const { parseMaterialWorkbook } = require('../excel/importParser');
const { parseBomWorkbook } = require('../excel/bomImportParser');

/**
 * Injects a non-printable Print / Close toolbar into A4 report HTML and opens a Print Preview window.
 * @param {string} htmlContent
 * @param {string} windowTitle
 */
async function openPrintPreviewWindow(htmlContent, windowTitle = 'Print Preview') {
  const toolbarCss = `
    <style>
      @media screen {
        body { padding-top: 56px !important; background: #ffffff; }
      }
      @media print {
        .no-print { display: none !important; }
        body { padding-top: 0 !important; }
      }
      .no-print-toolbar {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        height: 46px;
        background: #0f172a;
        color: #f8fafc;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 18px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
        font-size: 13px;
        z-index: 99999;
        box-shadow: 0 2px 6px rgba(0,0,0,0.18);
      }
      .no-print-btn {
        border: none;
        border-radius: 6px;
        padding: 6px 14px;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .no-print-btn-primary {
        background: #635bff;
        color: #ffffff;
      }
      .no-print-btn-primary:hover { background: #5249f5; }
      .no-print-btn-secondary {
        background: #334155;
        color: #f8fafc;
      }
      .no-print-btn-secondary:hover { background: #475569; }
    </style>
  `;

  const toolbarHtml = `
    <div class="no-print no-print-toolbar">
      <div style="font-weight: 600;">${String(windowTitle).replace(/</g, '&lt;')}</div>
      <div style="display: flex; gap: 8px;">
        <button type="button" class="no-print-btn no-print-btn-primary" onclick="window.print()">Print</button>
        <button type="button" class="no-print-btn no-print-btn-secondary" onclick="window.close()">Close</button>
      </div>
    </div>
  `;

  let previewHtml = htmlContent;
  if (previewHtml.includes('</head>')) {
    previewHtml = previewHtml.replace('</head>', `${toolbarCss}</head>`);
  } else {
    previewHtml = `${toolbarCss}${previewHtml}`;
  }
  if (previewHtml.includes('<body>')) {
    previewHtml = previewHtml.replace('<body>', `<body>${toolbarHtml}`);
  } else {
    previewHtml = `${toolbarHtml}${previewHtml}`;
  }

  const win = new BrowserWindow({
    width: 920,
    height: 760,
    title: windowTitle,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(previewHtml)}`);
  return { opened: true };
}

/**
 * Fetches dataset and builds Party BOM PDF/Print HTML.
 * @param {string|null|undefined} partyId
 */
async function buildPartyBomHtmlForParty(partyId) {
  const dataset = await request({ method: 'GET', path: '/api/dataset' });
  const data = dataset.data || dataset;
  const selectedParty = (data.parties || []).find((p) => p.id === partyId);
  const products = (data.products || []).filter((p) => !partyId || p.partyId === partyId);
  const materials = data.materials || [];
  const bomLines = data.bom_lines || [];
  const units = data.units || [];

  const unitsMap = new Map(units.map((u) => [u.id, u]));
  const materialsMap = new Map(
    materials.map((m) => [
      m.id,
      {
        ...m,
        unit: m.unit || unitsMap.get(m.unitId) || null,
      },
    ])
  );

  const linesByProductId = new Map();
  for (const line of bomLines) {
    const pId = line.productId || line.product_id;
    if (!linesByProductId.has(pId)) {
      linesByProductId.set(pId, []);
    }
    linesByProductId.get(pId).push(line);
  }

  const enrichedProducts = products.map((prod) => ({
    ...prod,
    bomLines: linesByProductId.get(prod.id) || prod.bomLines || [],
  }));

  const htmlContent = buildPartyBomPdfHtml(selectedParty, enrichedProducts, materialsMap);
  return { selectedParty, htmlContent };
}

function registerExcelIpc() {
  // Export single material
  ipcMain.handle('excel:exportMaterial', async (event, { materialId }) => {
    const ledger = await request({ method: 'GET', path: `/api/materials/${materialId}/ledger` });
    const workbook = createMaterialWorkbook(ledger.material, ledger.entries);
    const defaultName = getMaterialFileName(ledger.material.name);

    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Export Material Records (Excel)',
      defaultPath: defaultName,
      filters: [{ name: 'Excel Files', extensions: ['xlsx'] }],
    });

    if (canceled || !filePath) return { canceled: true };

    await workbook.xlsx.writeFile(filePath);
    return { canceled: false, filePath };
  });

  // Export single material as PDF
  ipcMain.handle('excel:exportMaterialPdf', async (event, { materialId }) => {
    const ledger = await request({ method: 'GET', path: `/api/materials/${materialId}/ledger` });
    const htmlContent = buildMaterialPdfHtml(ledger.material, ledger.entries);
    const defaultName = getMaterialFileName(ledger.material.name).replace(/\.xlsx$/i, '.pdf');

    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Export Material Records (PDF)',
      defaultPath: defaultName,
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });

    if (canceled || !filePath) return { canceled: true };

    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        offscreen: true,
      },
    });

    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
    const pdfBuffer = await win.webContents.printToPDF({
      pageSize: 'A4',
      landscape: false,
      printBackground: true,
    });

    await fs.promises.writeFile(filePath, pdfBuffer);
    win.destroy();

    return { canceled: false, filePath };
  });

  // Export all materials + BOM from live dataset
  ipcMain.handle('excel:exportAll', async () => {
    const dataset = await request({ method: 'GET', path: '/api/dataset' });
    const { materialWorkbooks, bomWorkbook } = buildAllWorkbooks(dataset);

    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Select Destination Folder for Excel Export',
      properties: ['openDirectory', 'createDirectory'],
    });

    if (canceled || !filePaths || filePaths.length === 0) return { canceled: true };
    const targetDir = filePaths[0];

    const savedFiles = [];

    // Save each material
    for (const item of materialWorkbooks) {
      const fullPath = path.join(targetDir, item.fileName);
      await item.workbook.xlsx.writeFile(fullPath);
      savedFiles.push(item.fileName);
    }

    // Save BOM
    const bomPath = path.join(targetDir, bomWorkbook.fileName);
    await bomWorkbook.workbook.xlsx.writeFile(bomPath);
    savedFiles.push(bomWorkbook.fileName);

    return { canceled: false, targetDir, savedFiles };
  });

  // Export BOM for a specific party or all parties
  ipcMain.handle('excel:exportPartyBom', async (event, { partyId } = {}) => {
    const dataset = await request({ method: 'GET', path: '/api/dataset' });
    const data = dataset.data || dataset;
    const parties = (data.parties || []).filter((p) => !partyId || p.id === partyId);
    const selectedParty = (data.parties || []).find((p) => p.id === partyId);
    const products = (data.products || []).filter((p) => !partyId || p.partyId === partyId);
    const materials = data.materials || [];
    const bomLines = data.bom_lines || [];
    const units = data.units || [];

    const unitsMap = new Map(units.map((u) => [u.id, u]));
    const materialsMap = new Map(
      materials.map((m) => [
        m.id,
        {
          ...m,
          unit: m.unit || unitsMap.get(m.unitId) || null,
        },
      ])
    );

    const linesByProductId = new Map();
    for (const line of bomLines) {
      const pId = line.productId || line.product_id;
      if (!linesByProductId.has(pId)) {
        linesByProductId.set(pId, []);
      }
      linesByProductId.get(pId).push(line);
    }

    const enrichedProducts = products.map((prod) => ({
      ...prod,
      bomLines: linesByProductId.get(prod.id) || prod.bomLines || [],
    }));

    const workbook = createBomWorkbook(parties, enrichedProducts, materialsMap);
    const safePartyName = selectedParty ? selectedParty.name.replace(/[^a-zA-Z0-9_\- ]/g, '').trim() : 'All';
    const defaultName = `${safePartyName}_BOM.xlsx`;

    const { canceled, filePath } = await dialog.showSaveDialog({
      title: selectedParty ? `Export BOM for ${selectedParty.name}` : 'Export BOM',
      defaultPath: defaultName,
      filters: [{ name: 'Excel Files', extensions: ['xlsx'] }],
    });

    if (canceled || !filePath) return { canceled: true };

    await workbook.xlsx.writeFile(filePath);
    return { canceled: false, filePath };
  });

  // Export BOM for a specific party or all parties as PDF
  ipcMain.handle('excel:exportPartyBomPdf', async (event, { partyId } = {}) => {
    const { selectedParty, htmlContent } = await buildPartyBomHtmlForParty(partyId);
    const safePartyName = selectedParty ? selectedParty.name.replace(/[^a-zA-Z0-9_\- ]/g, '').trim() : 'All';
    const defaultName = `${safePartyName}_BOM.pdf`;

    const { canceled, filePath } = await dialog.showSaveDialog({
      title: selectedParty ? `Export BOM for ${selectedParty.name} (PDF)` : 'Export BOM (PDF)',
      defaultPath: defaultName,
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });

    if (canceled || !filePath) return { canceled: true };

    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        offscreen: true,
      },
    });

    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
    const pdfBuffer = await win.webContents.printToPDF({
      pageSize: 'A4',
      landscape: false,
      printBackground: true,
    });

    await fs.promises.writeFile(filePath, pdfBuffer);
    win.destroy();

    return { canceled: false, filePath };
  });

  // Export all from backup JSON file (works even if server is down)
  ipcMain.handle('excel:exportFromBackup', async () => {
    const config = getConfig();
    const defaultBackupPath = config.BACKUP_FOLDER && fs.existsSync(config.BACKUP_FOLDER)
      ? config.BACKUP_FOLDER
      : undefined;

    const { canceled: openCanceled, filePaths } = await dialog.showOpenDialog({
      title: 'Select Backup JSON File',
      defaultPath: defaultBackupPath,
      filters: [{ name: 'JSON Backup Files', extensions: ['json'] }],
      properties: ['openFile'],
    });

    if (openCanceled || !filePaths || filePaths.length === 0) return { canceled: true };
    const backupFilePath = filePaths[0];

    const rawData = fs.readFileSync(backupFilePath, 'utf8');
    const backupJson = JSON.parse(rawData);

    const { materialWorkbooks, bomWorkbook } = buildAllWorkbooks(backupJson);

    const { canceled: dirCanceled, filePaths: dirPaths } = await dialog.showOpenDialog({
      title: 'Select Destination Folder for Exported Excel Files',
      properties: ['openDirectory', 'createDirectory'],
    });

    if (dirCanceled || !dirPaths || dirPaths.length === 0) return { canceled: true };
    const targetDir = dirPaths[0];

    const savedFiles = [];
    for (const item of materialWorkbooks) {
      const fullPath = path.join(targetDir, item.fileName);
      await item.workbook.xlsx.writeFile(fullPath);
      savedFiles.push(item.fileName);
    }

    const bomPath = path.join(targetDir, bomWorkbook.fileName);
    await bomWorkbook.workbook.xlsx.writeFile(bomPath);
    savedFiles.push(bomWorkbook.fileName);

    return { canceled: false, targetDir, savedFiles };
  });

  // Select and parse material sheet for import preview
  ipcMain.handle('excel:parseMaterialSheet', async (event, { material, customColumnMap }) => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: `Select Excel Sheet for ${material.name}`,
      filters: [{ name: 'Excel Files', extensions: ['xlsx', 'xls'] }],
      properties: ['openFile'],
    });

    if (canceled || !filePaths || filePaths.length === 0) return { canceled: true };
    const filePath = filePaths[0];

    const parseResult = await parseMaterialWorkbook(filePath, material, customColumnMap);
    return {
      canceled: false,
      filePath,
      fileName: path.basename(filePath),
      ...parseResult,
    };
  });

  // Select and parse BOM sheet for import preview
  ipcMain.handle('excel:parseBomSheet', async (event, { existingMaterials }) => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Select BOM Excel Sheet',
      filters: [{ name: 'Excel Files', extensions: ['xlsx', 'xls'] }],
      properties: ['openFile'],
    });

    if (canceled || !filePaths || filePaths.length === 0) return { canceled: true };
    const filePath = filePaths[0];

    const parseResult = await parseBomWorkbook(filePath, existingMaterials);
    return {
      canceled: false,
      filePath,
      fileName: path.basename(filePath),
      ...parseResult,
    };
  });

  // Export Dispatch Report as Excel
  ipcMain.handle('excel:exportDispatchReport', async (event, { outwardNo, addressId } = {}) => {
    const report = await request({
      method: 'GET',
      path: '/api/dispatch-report',
      query: { outwardNo, ...(addressId ? { addressId } : {}) },
    });
    const workbook = createDispatchReportWorkbook(report);
    const safeOutward = String(report.outwardNo || outwardNo || 'Report').replace(/[^a-zA-Z0-9_\-]/g, '_');
    const defaultName = `Dispatch_Report_${safeOutward}.xlsx`;

    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Export Dispatch Report (Excel)',
      defaultPath: defaultName,
      filters: [{ name: 'Excel Files', extensions: ['xlsx'] }],
    });

    if (canceled || !filePath) return { canceled: true };

    await workbook.xlsx.writeFile(filePath);
    return { canceled: false, filePath };
  });

  // Export Dispatch Report as A4 PDF
  ipcMain.handle('excel:exportDispatchReportPdf', async (event, { outwardNo, addressId } = {}) => {
    const report = await request({
      method: 'GET',
      path: '/api/dispatch-report',
      query: { outwardNo, ...(addressId ? { addressId } : {}) },
    });
    const htmlContent = buildDispatchReportPdfHtml(report);
    const safeOutward = String(report.outwardNo || outwardNo || 'Report').replace(/[^a-zA-Z0-9_\-]/g, '_');
    const defaultName = `Dispatch_Report_${safeOutward}.pdf`;

    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Export Dispatch Report (PDF)',
      defaultPath: defaultName,
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });

    if (canceled || !filePath) return { canceled: true };

    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        offscreen: true,
      },
    });

    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
    const pdfBuffer = await win.webContents.printToPDF({
      pageSize: 'A4',
      landscape: false,
      printBackground: true,
    });

    await fs.promises.writeFile(filePath, pdfBuffer);
    win.destroy();

    return { canceled: false, filePath };
  });

  // Print Preview handlers
  ipcMain.handle('excel:previewMaterialPrint', async (event, { materialId }) => {
    const ledger = await request({ method: 'GET', path: `/api/materials/${materialId}/ledger` });
    const htmlContent = buildMaterialPdfHtml(ledger.material, ledger.entries);
    return await openPrintPreviewWindow(htmlContent, `Print Preview — ${ledger.material.name}`);
  });

  ipcMain.handle('excel:previewPartyBomPrint', async (event, { partyId } = {}) => {
    const { selectedParty, htmlContent } = await buildPartyBomHtmlForParty(partyId);
    const title = selectedParty ? `Print Preview — ${selectedParty.name} BOM` : 'Print Preview — All Parties BOM';
    return await openPrintPreviewWindow(htmlContent, title);
  });

  ipcMain.handle('excel:previewDispatchReportPrint', async (event, { outwardNo, addressId } = {}) => {
    const report = await request({
      method: 'GET',
      path: '/api/dispatch-report',
      query: { outwardNo, ...(addressId ? { addressId } : {}) },
    });
    const htmlContent = buildDispatchReportPdfHtml(report);
    return await openPrintPreviewWindow(htmlContent, `Print Preview — Dispatch Report ${report.outwardNo || outwardNo}`);
  });
}

module.exports = {
  registerExcelIpc,
};

