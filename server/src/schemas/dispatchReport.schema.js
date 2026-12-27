const { z } = require('zod');

const createDispatchAddressSchema = z.object({
  name: z.string().min(1, 'Company / sender name is required'),
  addressLine1: z.string().min(1, 'Address line 1 is required'),
  addressLine2: z.string().nullable().optional(),
  isDefault: z.boolean().optional(),
});

const updateDispatchAddressSchema = z.object({
  name: z.string().min(1).optional(),
  addressLine1: z.string().min(1).optional(),
  addressLine2: z.string().nullable().optional(),
  isDefault: z.boolean().optional(),
  version: z.number().int().min(1).optional(),
});

module.exports = {
  createDispatchAddressSchema,
  updateDispatchAddressSchema,
};
