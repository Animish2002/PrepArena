CREATE TABLE `user_playlists` (
	`user_id` text NOT NULL,
	`playlist_id` text NOT NULL,
	`subject` text NOT NULL,
	`added_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `playlist_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`playlist_id`) REFERENCES `yt_playlists`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `user_video_progress` (
	`user_id` text NOT NULL,
	`video_id` text NOT NULL,
	`playlist_id` text,
	`position_seconds` integer DEFAULT 0 NOT NULL,
	`max_position_seconds` integer DEFAULT 0 NOT NULL,
	`watched_seconds` integer DEFAULT 0 NOT NULL,
	`completed` integer DEFAULT 0 NOT NULL,
	`completed_at` integer,
	`last_accessed_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `video_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`video_id`) REFERENCES `yt_videos`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`playlist_id`) REFERENCES `yt_playlists`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `user_video_progress_recent_idx` ON `user_video_progress` (`user_id`,`last_accessed_at`);--> statement-breakpoint
CREATE TABLE `yt_playlist_items` (
	`playlist_id` text NOT NULL,
	`video_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`playlist_id`, `video_id`),
	FOREIGN KEY (`playlist_id`) REFERENCES `yt_playlists`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`video_id`) REFERENCES `yt_videos`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `yt_playlists` (
	`id` text PRIMARY KEY NOT NULL,
	`channel_id` text NOT NULL,
	`channel_title` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`thumbnail_url` text,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `yt_videos` (
	`id` text PRIMARY KEY NOT NULL,
	`channel_id` text,
	`title` text NOT NULL,
	`duration_seconds` integer DEFAULT 0 NOT NULL,
	`thumbnail_url` text,
	`availability` text DEFAULT 'available' NOT NULL,
	`fetched_at` integer NOT NULL
);