CREATE TABLE `player_locations` (
	`player_id` text PRIMARY KEY NOT NULL,
	`place` text NOT NULL,
	`trip_from` text,
	`departs_at` integer,
	`arrives_at` integer,
	`fare` integer,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
