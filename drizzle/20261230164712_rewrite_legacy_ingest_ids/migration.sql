DO $$
BEGIN
  SET LOCAL lock_timeout = '5s';
  LOCK TABLE "events", "ingest_error_inbox", "ingest_transaction_inbox", "ingest_item_inbox" IN ACCESS EXCLUSIVE MODE;

  IF EXISTS (
    SELECT 1 FROM "ingest_error_inbox" WHERE "state" = 'processing' AND "lease_until" > clock_timestamp()
    UNION ALL
    SELECT 1 FROM "ingest_transaction_inbox" WHERE "state" = 'processing' AND "lease_until" > clock_timestamp()
    UNION ALL
    SELECT 1 FROM "ingest_item_inbox" WHERE "state" = 'processing' AND "lease_until" > clock_timestamp()
  ) THEN
    RAISE EXCEPTION '重写内部 ID 前须暂停 Worker 并等待有效租约结束';
  END IF;

  UPDATE "events"
  SET "id" = uuidv7("received_at" - clock_timestamp())
  WHERE uuid_extract_version("id") IS DISTINCT FROM 7;

  UPDATE "ingest_error_inbox"
  SET "id" = uuidv7("received_at" - clock_timestamp())
  WHERE uuid_extract_version("id") IS DISTINCT FROM 7;

  UPDATE "ingest_transaction_inbox"
  SET "id" = uuidv7("received_at" - clock_timestamp())
  WHERE uuid_extract_version("id") IS DISTINCT FROM 7;

  UPDATE "ingest_item_inbox"
  SET "id" = uuidv7("received_at" - clock_timestamp())
  WHERE uuid_extract_version("id") IS DISTINCT FROM 7;
END $$;
