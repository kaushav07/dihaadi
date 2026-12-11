CREATE TABLE `metro_cards` (
	`player_id` text PRIMARY KEY NOT NULL,
	`balance` integer NOT NULL,
	`deposit` integer NOT NULL,
	`bought_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `metro_passes` (
	`player_id` text PRIMARY KEY NOT NULL,
	`token_station_id` text,
	`token_fare` integer,
	`token_bought_at` integer,
	`entry_station_id` text,
	`entered_at` integer,
	`entry_media` text,
	`entry_token_fare` integer,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
