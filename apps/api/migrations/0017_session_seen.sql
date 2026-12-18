ALTER TABLE `sessions` ADD `last_seen_at` integer;
--> statement-breakpoint
UPDATE sessions SET last_seen_at = updated_at;
