CREATE TABLE `gig_partners` (
	`player_id` text PRIMARY KEY NOT NULL,
	`online_app` text,
	`offer` text,
	`gig` text,
	`offers` integer DEFAULT 0 NOT NULL,
	`completed` integer DEFAULT 0 NOT NULL,
	`earned` integer DEFAULT 0 NOT NULL,
	`rating_sum` integer DEFAULT 0 NOT NULL,
	`rating_count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `player_items` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`item_id` text NOT NULL,
	`source` text NOT NULL,
	`available_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `player_items_player` ON `player_items` (`player_id`);--> statement-breakpoint
CREATE TABLE `player_needs` (
	`player_id` text PRIMARY KEY NOT NULL,
	`bhookh` integer NOT NULL,
	`energy` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
