CREATE TABLE `video_notes` (
	`user_id` text NOT NULL,
	`source` text NOT NULL,
	`video_key` text NOT NULL,
	`container_id` text NOT NULL,
	`container_title` text NOT NULL,
	`video_title` text NOT NULL,
	`doc` text,
	`canvas` text,
	`plain_text` text DEFAULT '' NOT NULL,
	`word_count` integer DEFAULT 0 NOT NULL,
	`canvas_elements` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `source`, `video_key`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `video_notes_user_updated_idx` ON `video_notes` (`user_id`,`updated_at`);