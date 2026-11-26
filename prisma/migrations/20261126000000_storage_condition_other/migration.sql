-- Let a donor describe a storage condition that is not in the list. The typed
-- text column comes in the next migration, because a new enum value cannot be
-- used in the same transaction that adds it.
ALTER TYPE storage_condition ADD VALUE 'OTHER';
