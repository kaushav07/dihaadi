CREATE TABLE `scripted_characters` (
	`player_id` text PRIMARY KEY NOT NULL,
	`character_id` text NOT NULL,
	`retired_at` integer,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `scripted_characters_character_id_unique` ON `scripted_characters` (`character_id`);