CREATE TABLE `study_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`kind` text NOT NULL,
	`course_id` text,
	`skill_id` text NOT NULL,
	`gain` real NOT NULL,
	`up_to` real NOT NULL,
	`fee` integer NOT NULL,
	`started_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`done_at` integer,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `study_sessions_player` ON `study_sessions` (`player_id`,`started_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `study_sessions_one_open` ON `study_sessions` (`player_id`) WHERE "study_sessions"."done_at" is null;