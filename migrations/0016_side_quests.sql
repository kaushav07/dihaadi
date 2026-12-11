CREATE TABLE `side_quests` (
	`player_id` text NOT NULL,
	`quest_id` text NOT NULL,
	`game_day` text NOT NULL,
	`status` text NOT NULL,
	`accepted_at` integer NOT NULL,
	`done_at` integer,
	`reward` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`player_id`, `quest_id`, `game_day`),
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
