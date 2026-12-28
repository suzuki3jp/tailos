CREATE TABLE `session_images` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`run_id` text NOT NULL,
	`seq` integer NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`alt` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`session_id`,`run_id`) REFERENCES `runs`(`session_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "session_image_type" CHECK("session_images"."content_type" in ('image/png', 'image/jpeg', 'image/gif', 'image/webp'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_image_order` ON `session_images` (`session_id`,`run_id`,`seq`);