import type { PoolClient } from 'pg';

export const movementTypes = ['receipt', 'issue', 'adjustment', 'reserve', 'release'] as const;
export type MovementType = typeof movementTypes[number];

export interface InventoryMovementInput {
  variantId: string;
  type: MovementType;
  before: { onHand: number; reserved: number };
  after: { onHand: number; reserved: number };
  actor: { id: string; name: string };
  source: { type: string; id: string };
  reason?: string;
}

/** Call using the same transaction as the associated quantity and source-document updates. */
export async function recordInventoryMovement(client: PoolClient, movement: InventoryMovementInput) {
  const { variantId, type, before, after, actor, source, reason } = movement;
  const result = await client.query<{ id: string }>(
    `INSERT INTO public.inventory_movements (
      variant_id, movement_type, on_hand_before, on_hand_after,
      reserved_before, reserved_after, actor_id, actor_name, source_type, source_id, reason
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id::text AS id`,
    [variantId, type, before.onHand, after.onHand, before.reserved, after.reserved,
      actor.id, actor.name, source.type, source.id, reason ?? null]);
  return result.rows[0].id;
}
