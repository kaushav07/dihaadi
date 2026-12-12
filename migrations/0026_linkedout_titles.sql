CREATE TABLE `headline_titles` (
	`player_id` text PRIMARY KEY NOT NULL,
	`badge_id` text NOT NULL,
	`set_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
