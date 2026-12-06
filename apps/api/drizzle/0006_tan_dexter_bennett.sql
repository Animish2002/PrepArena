CREATE TABLE `library_items` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`collection` text DEFAULT 'General' NOT NULL,
	`subject` text,
	`kind` text NOT NULL,
	`source` text NOT NULL,
	`youtube_id` text,
	`bucket` text,
	`r2_key` text,
	`file_ext` text,
	`mime_type` text,
	`size_bytes` integer,
	`position` integer DEFAULT 0 NOT NULL,
	`created_by` text,
	`created_at` integer,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `library_items_bucket_key_idx` ON `library_items` (`bucket`,`r2_key`);--> statement-breakpoint
CREATE TABLE `library_progress` (
	`user_id` text NOT NULL,
	`item_id` text NOT NULL,
	`position_seconds` integer DEFAULT 0 NOT NULL,
	`duration_seconds` integer,
	`completed` integer DEFAULT 0 NOT NULL,
	`updated_at` integer,
	PRIMARY KEY(`user_id`, `item_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`) REFERENCES `library_items`(`id`) ON UPDATE no action ON DELETE no action
);
