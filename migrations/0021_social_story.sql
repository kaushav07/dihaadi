CREATE TABLE `collection_stamps` (
	`player_id` text NOT NULL,
	`kind` text NOT NULL,
	`item_id` text NOT NULL,
	`at` integer NOT NULL,
	PRIMARY KEY(`player_id`, `kind`, `item_id`),
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `friend_loans` (
	`player_id` text PRIMARY KEY NOT NULL,
	`friend_id` text NOT NULL,
	`amount` integer NOT NULL,
	`status` text NOT NULL,
	`reminders` integer DEFAULT 0 NOT NULL,
	`lent_at` integer NOT NULL,
	`returned_at` integer,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `friend_plans` (
	`player_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`status` text NOT NULL,
	`accepted_at` integer NOT NULL,
	`done_at` integer,
	PRIMARY KEY(`player_id`, `plan_id`),
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `friendships` (
	`player_id` text NOT NULL,
	`friend_id` text NOT NULL,
	`points` integer DEFAULT 0 NOT NULL,
	`daily` text NOT NULL,
	`helped_week` text,
	PRIMARY KEY(`player_id`, `friend_id`),
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `social_claims` (
	`player_id` text NOT NULL,
	`claim_id` text NOT NULL,
	`reward` integer NOT NULL,
	`claimed_at` integer NOT NULL,
	PRIMARY KEY(`player_id`, `claim_id`),
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
