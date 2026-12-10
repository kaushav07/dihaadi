CREATE TABLE `job_applications` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`posting_id` text NOT NULL,
	`company_id` text NOT NULL,
	`posting` text NOT NULL,
	`applied_at` integer NOT NULL,
	`decides_at` integer NOT NULL,
	`status` text NOT NULL,
	`ats_score` integer,
	`ats_reason` text,
	`offer_expires_at` integer,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `job_applications_player_posting` ON `job_applications` (`player_id`,`posting_id`);--> statement-breakpoint
CREATE INDEX `job_applications_player_status` ON `job_applications` (`player_id`,`status`);--> statement-breakpoint
CREATE TABLE `job_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`player_id` text NOT NULL,
	`company_id` text NOT NULL,
	`role_id` text NOT NULL,
	`level` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `job_history_player` ON `job_history` (`player_id`);--> statement-breakpoint
CREATE TABLE `jobs` (
	`player_id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`role_id` text NOT NULL,
	`level` text NOT NULL,
	`title` text NOT NULL,
	`ctc` integer NOT NULL,
	`work_schedule` text NOT NULL,
	`started_at` integer NOT NULL,
	`started_game_date` text NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `jobs_company` ON `jobs` (`company_id`);