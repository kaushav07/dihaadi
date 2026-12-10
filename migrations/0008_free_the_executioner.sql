CREATE TABLE `endorsements` (
	`endorser_id` text NOT NULL,
	`player_id` text NOT NULL,
	`skill_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`endorser_id`, `player_id`, `skill_id`),
	FOREIGN KEY (`endorser_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `endorsements_player` ON `endorsements` (`player_id`,`skill_id`,`endorser_id`);--> statement-breakpoint
CREATE TABLE `open_to_work` (
	`player_id` text PRIMARY KEY NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `profile_views` (
	`viewed_id` text NOT NULL,
	`viewer_id` text NOT NULL,
	`day` text NOT NULL,
	`viewed_at` integer NOT NULL,
	PRIMARY KEY(`viewed_id`, `viewer_id`, `day`),
	FOREIGN KEY (`viewed_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`viewer_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `profile_views_recent` ON `profile_views` (`viewed_id`,`viewed_at`,`viewer_id`);