const express = require('express');
const router = express.Router();
const dispatchReportService = require('../services/dispatchReport.service');
const dispatchAddressesRepo = require('../repositories/dispatchAddresses.repo');
const auditRepo = require('../repositories/audit.repo');
const metaRepo = require('../repositories/meta.repo');
const { broadcast } = require('../realtime/broadcaster');
const { withTransaction } = require('../db/tx');
const { auth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  createDispatchAddressSchema,
  updateDispatchAddressSchema,
} = require('../schemas/dispatchReport.schema');
const { NotFoundError, ValidationError } = require('../utils/errors');

function mapAddress(addr) {
  if (!addr) return null;
  return {
    id: addr.id,
    name: addr.name,
    addressLine1: addr.addressLine1,
    addressLine2: addr.addressLine2 || '',
    isDefault: Boolean(addr.isDefault),
    version: addr.version,
    createdAt: addr.createdAt ? addr.createdAt.toISOString() : null,
    updatedAt: addr.updatedAt ? addr.updatedAt.toISOString() : null,
  };
}

// GET /dispatch-report/outward-numbers
router.get('/dispatch-report/outward-numbers', auth, async (req, res, next) => {
  try {
    const list = await dispatchReportService.listOutwardNumbers();
    res.json(list);
  } catch (err) {
    next(err);
  }
});

// GET /dispatch-report?outwardNo=...&addressId=...
router.get('/dispatch-report', auth, async (req, res, next) => {
  try {
    const report = await dispatchReportService.getDispatchReport(
      req.query.outwardNo,
      req.query.addressId || null
    );
    res.json(report);
  } catch (err) {
    next(err);
  }
});

// GET /dispatch-addresses
router.get('/dispatch-addresses', auth, async (req, res, next) => {
  try {
    const list = await dispatchAddressesRepo.listAddresses();
    res.json(list.map(mapAddress));
  } catch (err) {
    next(err);
  }
});

// POST /dispatch-addresses
router.post('/dispatch-addresses', auth, validate(createDispatchAddressSchema), async (req, res, next) => {
  try {
    const { address, revision } = await withTransaction(async (tx) => {
      const created = await dispatchAddressesRepo.createAddress({
        ...req.body,
        createdBy: req.user.id,
        updatedBy: req.user.id,
      }, tx);

      const rev = await metaRepo.bumpRevision(tx);
      await auditRepo.createAuditEntry({
        userId: req.user.id,
        action: 'CREATE',
        entity: 'dispatch_addresses',
        entityId: created.id,
        after: mapAddress(created),
      }, tx);

      return { address: created, revision: rev };
    });

    broadcast({
      type: 'changed',
      revision,
      entity: 'dispatch_addresses',
      by: req.user.id,
    });

    res.status(201).json(mapAddress(address));
  } catch (err) {
    next(err);
  }
});

// PATCH /dispatch-addresses/:id
router.patch('/dispatch-addresses/:id', auth, validate(updateDispatchAddressSchema), async (req, res, next) => {
  try {
    const existing = await dispatchAddressesRepo.findById(req.params.id);
    if (!existing) {
      throw NotFoundError('Dispatch address not found');
    }

    const { address, revision } = await withTransaction(async (tx) => {
      const updated = await dispatchAddressesRepo.updateAddress(req.params.id, {
        ...req.body,
        updatedBy: req.user.id,
      }, tx);

      const rev = await metaRepo.bumpRevision(tx);
      await auditRepo.createAuditEntry({
        userId: req.user.id,
        action: 'UPDATE',
        entity: 'dispatch_addresses',
        entityId: req.params.id,
        before: mapAddress(existing),
        after: mapAddress(updated),
      }, tx);

      return { address: updated, revision: rev };
    });

    broadcast({
      type: 'changed',
      revision,
      entity: 'dispatch_addresses',
      by: req.user.id,
    });

    res.json(mapAddress(address));
  } catch (err) {
    next(err);
  }
});

// DELETE /dispatch-addresses/:id
router.delete('/dispatch-addresses/:id', auth, async (req, res, next) => {
  try {
    const all = await dispatchAddressesRepo.listAddresses();
    const existing = all.find((a) => a.id === req.params.id);
    if (!existing) {
      throw NotFoundError('Dispatch address not found');
    }
    if (all.length <= 1) {
      throw ValidationError('At least one dispatch address must remain');
    }

    const { revision } = await withTransaction(async (tx) => {
      await dispatchAddressesRepo.deleteAddress(req.params.id, tx);
      if (existing.isDefault) {
        const remaining = all.find((a) => a.id !== req.params.id);
        if (remaining) {
          await dispatchAddressesRepo.updateAddress(remaining.id, {
            isDefault: true,
            updatedBy: req.user.id,
          }, tx);
        }
      }
      const rev = await metaRepo.bumpRevision(tx);
      await auditRepo.createAuditEntry({
        userId: req.user.id,
        action: 'DELETE',
        entity: 'dispatch_addresses',
        entityId: req.params.id,
        before: mapAddress(existing),
      }, tx);

      return { revision: rev };
    });

    broadcast({
      type: 'changed',
      revision,
      entity: 'dispatch_addresses',
      by: req.user.id,
    });

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
