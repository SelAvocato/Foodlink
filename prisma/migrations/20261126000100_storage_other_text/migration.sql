-- Typed description for the OTHER storage condition. Required (1 to 120
-- characters) exactly when the condition is OTHER, and absent otherwise.
-- Existing rows keep a null text and none uses OTHER, so they all pass.
ALTER TABLE donation_safety_checklists ADD COLUMN storage_other_text text;

ALTER TABLE donation_safety_checklists ADD CONSTRAINT checklist_storage_other_text CHECK (
  CASE WHEN storage_condition = 'OTHER'
       THEN storage_other_text IS NOT NULL AND char_length(btrim(storage_other_text)) BETWEEN 1 AND 120
       ELSE storage_other_text IS NULL
  END
);
