const { z } = require('zod');

const createPartySchema = z.object({
  name: z.string().min(1, 'Party name is required'),
  address: z.string().nullable().optional(),
});

const updatePartySchema = z.object({
  name: z.string().min(1).optional(),
  address: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
  version: z.number().int().min(1, 'Version is required for concurrency check'),
});

module.exports = {
  createPartySchema,
  updatePartySchema,
};

