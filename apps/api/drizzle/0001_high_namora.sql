CREATE TABLE `mark_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`mark_id` text NOT NULL,
	`owner_email` text NOT NULL,
	`url` text NOT NULL,
	`label` text,
	FOREIGN KEY (`mark_id`) REFERENCES `marks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `mark_evidence_mark_idx` ON `mark_evidence` (`mark_id`);--> statement-breakpoint
CREATE TABLE `mark_peers` (
	`id` text PRIMARY KEY NOT NULL,
	`mark_id` text NOT NULL,
	`owner_email` text NOT NULL,
	`peer_email` text NOT NULL,
	FOREIGN KEY (`mark_id`) REFERENCES `marks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mark_peers_unq` ON `mark_peers` (`mark_id`,`peer_email`);--> statement-breakpoint
CREATE INDEX `mark_peers_peer_idx` ON `mark_peers` (`peer_email`);--> statement-breakpoint
CREATE TABLE `mark_roadblocks` (
	`id` text PRIMARY KEY NOT NULL,
	`mark_id` text NOT NULL,
	`owner_email` text NOT NULL,
	`description` text NOT NULL,
	`url` text,
	FOREIGN KEY (`mark_id`) REFERENCES `marks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `mark_roadblocks_mark_idx` ON `mark_roadblocks` (`mark_id`);--> statement-breakpoint
CREATE TABLE `mark_tags` (
	`id` text PRIMARY KEY NOT NULL,
	`mark_id` text NOT NULL,
	`owner_email` text NOT NULL,
	`tag` text NOT NULL,
	FOREIGN KEY (`mark_id`) REFERENCES `marks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mark_tags_unq` ON `mark_tags` (`mark_id`,`tag`);--> statement-breakpoint
CREATE INDEX `mark_tags_tag_idx` ON `mark_tags` (`tag`);--> statement-breakpoint
CREATE TABLE `marks` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`impact` integer NOT NULL,
	`complexity` integer NOT NULL,
	`ownership` text NOT NULL,
	`timeliness` integer NOT NULL,
	`manager_email` text,
	`period_start` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `marks_owner_idx` ON `marks` (`owner_email`);--> statement-breakpoint
CREATE INDEX `marks_manager_idx` ON `marks` (`manager_email`);--> statement-breakpoint
CREATE INDEX `marks_period_idx` ON `marks` (`period_start`);--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`sub` text NOT NULL,
	`display_name` text NOT NULL,
	`manager_email` text,
	`cadence_anchor` integer NOT NULL,
	`cadence_interval_days` integer DEFAULT 14 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `profiles_email_unique` ON `profiles` (`email`);--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`mark_id` text NOT NULL,
	`owner_email` text NOT NULL,
	`reviewer_email` text NOT NULL,
	`role` text NOT NULL,
	`impact` integer NOT NULL,
	`complexity` integer NOT NULL,
	`ownership` text NOT NULL,
	`timeliness` integer NOT NULL,
	`comment` text,
	`reviewed_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`mark_id`) REFERENCES `marks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reviews_unq` ON `reviews` (`mark_id`,`reviewer_email`);--> statement-breakpoint
CREATE INDEX `reviews_reviewer_idx` ON `reviews` (`reviewer_email`);--> statement-breakpoint
CREATE INDEX `reviews_owner_idx` ON `reviews` (`owner_email`);