CREATE TABLE `work_completions` (
	`player_id` text NOT NULL,
	`item_id` text NOT NULL,
	`game_month` text NOT NULL,
	`template_id` text NOT NULL,
	`urgency` text NOT NULL,
	`approach_id` text NOT NULL,
	`quality` integer NOT NULL,
	`outcome` text NOT NULL,
	`completed_at` integer NOT NULL,
	PRIMARY KEY(`player_id`, `item_id`),
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `work_completions_player_month` ON `work_completions` (`player_id`,`game_month`);