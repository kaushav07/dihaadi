CREATE TABLE `payslips` (
	`player_id` text NOT NULL,
	`month` text NOT NULL,
	`company_id` text,
	`title` text,
	`payslip` text,
	`in_hand` integer NOT NULL,
	`rent` integer NOT NULL,
	`balance_after` integer NOT NULL,
	`settled_at` integer NOT NULL,
	PRIMARY KEY(`player_id`, `month`),
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `attendance` ADD `leave_year` integer DEFAULT 0 NOT NULL;