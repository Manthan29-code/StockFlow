const { prisma } = require('../db');

const DEFAULT_ADDRESS = {
  name: 'FINETECH ENGINEERS',
  addressLine1: '65 GVMM Odhav ring road',
  addressLine2: 'Ahmedabad',
  isDefault: true,
};

async function ensureDefaultAddress(client = prisma) {
  const count = await client.dispatchAddress.count();
  if (count === 0) {
    return await client.dispatchAddress.create({
      data: {
        ...DEFAULT_ADDRESS,
        version: 1,
      },
    });
  }
  return null;
}

async function listAddresses(client = prisma) {
  await ensureDefaultAddress(client);
  return await client.dispatchAddress.findMany({
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });
}

async function findById(id, client = prisma) {
  return await client.dispatchAddress.findUnique({
    where: { id },
  });
}

async function getDefaultAddress(client = prisma) {
  await ensureDefaultAddress(client);
  const def = await client.dispatchAddress.findFirst({
    where: { isDefault: true },
    orderBy: { createdAt: 'asc' },
  });
  if (def) return def;
  return await client.dispatchAddress.findFirst({
    orderBy: { createdAt: 'asc' },
  });
}

async function createAddress(data, client = prisma) {
  if (data.isDefault) {
    await client.dispatchAddress.updateMany({
      where: { isDefault: true },
      data: { isDefault: false },
    });
  }

  return await client.dispatchAddress.create({
    data: {
      name: data.name.trim(),
      addressLine1: data.addressLine1.trim(),
      addressLine2: data.addressLine2 ? data.addressLine2.trim() : null,
      isDefault: Boolean(data.isDefault),
      createdBy: data.createdBy || null,
      updatedBy: data.updatedBy || null,
      version: 1,
    },
  });
}

async function updateAddress(id, data, client = prisma) {
  if (data.isDefault) {
    await client.dispatchAddress.updateMany({
      where: { isDefault: true, id: { not: id } },
      data: { isDefault: false },
    });
  }

  const updateData = {
    updatedBy: data.updatedBy || null,
    version: { increment: 1 },
  };
  if (data.name !== undefined) updateData.name = data.name.trim();
  if (data.addressLine1 !== undefined) updateData.addressLine1 = data.addressLine1.trim();
  if (data.addressLine2 !== undefined) {
    updateData.addressLine2 = data.addressLine2 ? data.addressLine2.trim() : null;
  }
  if (data.isDefault !== undefined) updateData.isDefault = Boolean(data.isDefault);

  return await client.dispatchAddress.update({
    where: { id },
    data: updateData,
  });
}

async function deleteAddress(id, client = prisma) {
  return await client.dispatchAddress.delete({
    where: { id },
  });
}

module.exports = {
  ensureDefaultAddress,
  listAddresses,
  findById,
  getDefaultAddress,
  createAddress,
  updateAddress,
  deleteAddress,
};
