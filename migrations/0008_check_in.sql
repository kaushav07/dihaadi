CREATE TABLE `attendance` (
	`player_id` text PRIMARY KEY NOT NULL,
	`job_started_at` integer NOT NULL,
	`processed_until` integer NOT NULL,
	`casual_left` integer NOT NULL,
	`sick_left` integer NOT NULL,
	`earned_left` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `attendance_months` (
	`player_id` text NOT NULL,
	`month` text NOT NULL,
	`present` integer DEFAULT 0 NOT NULL,
	`casual` integer DEFAULT 0 NOT NULL,
	`sick` integer DEFAULT 0 NOT NULL,
	`earned` integer DEFAULT 0 NOT NULL,
	`unpaid` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`player_id`, `month`),
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `check_ins` (
	`player_id` text NOT NULL,
	`day` text NOT NULL,
	`checked_in_at` integer NOT NULL,
	PRIMARY KEY(`player_id`, `day`),
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
