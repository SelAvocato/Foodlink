-- Typed description for the OTHER allergen. The CHECK cannot see allergens.code,
-- so it only enforces trimmed text of 1 to 120 characters; the service ties the
-- text to the OTHER row and clears it for every other row.
ALTER TABLE donation_allergens ADD COLUMN other_text varchar(120);

ALTER TABLE donation_allergens ADD CONSTRAINT donation_allergens_other_text CHECK (
  other_text IS NULL OR (other_text = btrim(other_text) AND char_length(other_text) BETWEEN 1 AND 120)
);
