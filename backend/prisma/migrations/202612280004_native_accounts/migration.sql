-- The unused, pre-release credential fields were never populated.
DO $$ BEGIN
  IF EXISTS (SELECT FROM "filmrail"."Account") THEN
    RAISE EXCEPTION 'Account data present. Preserve it before switching authentication.';
  END IF;
END $$;
ALTER TABLE "filmrail"."Account" DROP COLUMN "salt", DROP COLUMN "vault";
