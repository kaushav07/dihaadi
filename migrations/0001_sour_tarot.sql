CREATE TABLE `lives` (
	`player_id` text PRIMARY KEY NOT NULL,
	`degree_id` text NOT NULL,
	`college_tier_id` text NOT NULL,
	`city_id` text NOT NULL,
	`area_id` text NOT NULL,
	`home_kind` text NOT NULL,
	`bank_balance` integer NOT NULL,
	`skills` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
