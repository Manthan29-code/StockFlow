const { prisma } = require('../db');
const dispatchAddressesRepo = require('../repositories/dispatchAddresses.repo');
const { formatDateToYYYYMMDD } = require('../db/mappers');
const { buildDispatchReport } = require('../shared');
const { NotFoundError, ValidationError } = require('../utils/errors');

function formatMaterialDisplayName(material, specValue) {
  if (!material) return '';
  let name = material.name || '';
  if (specValue) {
    if (material.specLabel) {
      name = `${name} ${material.specLabel} ${specValue}`;
    } else {
      name = `${name} ${specValue}`;
    }
  }
  return name;
}

async function listOutwardNumbers() {
  const [entries, allProducts] = await Promise.all([
    prisma.auditLog.findMany({
      where: { entity: 'production_dispatch', action: 'CREATE' },
      orderBy: { at: 'desc' },
    }),
    prisma.product.findMany({
      include: { party: true },
    }),
  ]);

  const productMap = new Map(allProducts.map((p) => [p.id, p]));
  const grouped = new Map();

  for (const entry of entries) {
    const after = entry.after || {};
    const outwardNo = String(after.outwardNo || '').trim();
    if (!outwardNo) continue;

    const key = outwardNo.toLowerCase();
    const product = productMap.get(after.productId);
    const partyName = (product && product.party) ? product.party.name : (after.partyName || '');

    if (!grouped.has(key)) {
      grouped.set(key, {
        outwardNo,
        outwardDate: after.outDate || after.outwardDate || '',
        partyName,
        itemCount: 1,
      });
    } else {
      const existing = grouped.get(key);
      existing.itemCount += 1;
    }
  }

  return Array.from(grouped.values());
}

async function getDispatchReport(outwardNo, addressId = null) {
  const target = String(outwardNo || '').trim();
  if (!target) {
    throw ValidationError('Outward No is required');
  }

  const allEntries = await prisma.auditLog.findMany({
    where: { entity: 'production_dispatch', action: 'CREATE' },
    orderBy: { at: 'asc' },
  });

  const matchingEntries = allEntries.filter((e) => {
    const after = e.after || {};
    return String(after.outwardNo || '').trim().toLowerCase() === target.toLowerCase();
  });

  if (matchingEntries.length === 0) {
    throw NotFoundError(`No dispatch found for Outward No '${target}'`);
  }

  const productIds = Array.from(
    new Set(matchingEntries.map((e) => e.after && e.after.productId).filter(Boolean))
  );
  const outgoingIds = Array.from(
    new Set(
      matchingEntries.flatMap((e) =>
        Array.isArray(e.after && e.after.outgoingRowIds) ? e.after.outgoingRowIds : []
      )
    )
  );

  const [products, outgoingRowsById, outgoingRowsByChallan, dispatchFromRow] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: productIds } },
      include: {
        party: true,
        bomLines: {
          include: {
            material: {
              include: { unit: true },
            },
          },
        },
      },
    }),
    outgoingIds.length > 0
      ? prisma.outgoingTransaction.findMany({
          where: { id: { in: outgoingIds } },
          include: {
            incomingEntry: {
              include: {
                material: {
                  include: { unit: true },
                },
              },
            },
          },
        })
      : Promise.resolve([]),
    prisma.outgoingTransaction.findMany({
      where: { challanNo: matchingEntries[0]?.after?.outwardNo || target },
      include: {
        incomingEntry: {
          include: {
            material: {
              include: { unit: true },
            },
          },
        },
      },
      orderBy: [{ outDate: 'asc' }, { rowNo: 'asc' }],
    }),
    addressId
      ? dispatchAddressesRepo.findById(addressId)
      : dispatchAddressesRepo.getDefaultAddress(),
  ]);

  const productMap = new Map(products.map((p) => [p.id, p]));
  const outgoingMap = new Map(outgoingRowsById.map((r) => [r.id, r]));

  const dispatches = matchingEntries.map((entry) => {
    const after = entry.after || {};
    const product = productMap.get(after.productId);
    const rowIds = Array.isArray(after.outgoingRowIds) ? after.outgoingRowIds : [];
    const dispatchOutDate = after.outDate || after.outwardDate || '';

    let matchedRows = rowIds.map((id) => outgoingMap.get(id)).filter(Boolean);

    // Fallback for legacy dispatches created without outgoingRowIds in auditLog
    if (matchedRows.length === 0 && outgoingRowsByChallan.length > 0) {
      const bomMaterialIds = new Set((product && product.bomLines ? product.bomLines : []).map((l) => l.materialId));
      matchedRows = outgoingRowsByChallan.filter((r) => {
        const matId = r.incomingEntry ? r.incomingEntry.materialId : '';
        if (bomMaterialIds.size > 0 && !bomMaterialIds.has(matId)) return false;
        if (dispatchOutDate && r.outDate) {
          return formatDateToYYYYMMDD(r.outDate) === dispatchOutDate;
        }
        return true;
      });
    }

    const resolvedOutgoing = matchedRows.map((row) => {
      const inc = row.incomingEntry;
      const mat = inc ? inc.material : null;
      return {
        id: row.id,
        materialId: inc ? inc.materialId : '',
        materialName: formatMaterialDisplayName(mat, row.specValue),
        deducted: row.deducted ? row.deducted.toString() : '0',
        unitCode: mat && mat.unit ? mat.unit.code : '',
        refNo: inc ? inc.challanNo : '-',
        inDate: inc && inc.inDate ? formatDateToYYYYMMDD(inc.inDate) : '',
      };
    });

    const resolvedBomLines = (product && product.bomLines ? product.bomLines : []).map((line) => ({
      materialId: line.materialId,
      materialName: formatMaterialDisplayName(line.material, line.specValue),
      consumption: line.consumption ? line.consumption.toString() : '0',
      unitCode: line.material && line.material.unit ? line.material.unit.code : '',
    }));

    return {
      id: entry.id,
      productId: after.productId,
      productName: product ? product.name : (after.productName || 'Unknown'),
      partyName: product && product.party ? product.party.name : (after.partyName || ''),
      partyAddress: product && product.party ? (product.party.address || '') : '',
      plannedQuantity: after.quantity || '0',
      outwardDate: dispatchOutDate,
      outwardNo: after.outwardNo || target,
      bomLines: resolvedBomLines,
      outgoingRows: resolvedOutgoing,
    };
  });

  const dispatchFrom = dispatchFromRow
    ? {
        id: dispatchFromRow.id,
        name: dispatchFromRow.name,
        addressLine1: dispatchFromRow.addressLine1,
        addressLine2: dispatchFromRow.addressLine2 || '',
        isDefault: Boolean(dispatchFromRow.isDefault),
      }
    : null;

  return buildDispatchReport({
    outwardNo: dispatches[0]?.outwardNo || target,
    dispatches,
    dispatchFrom,
  });
}

module.exports = {
  listOutwardNumbers,
  getDispatchReport,
};
