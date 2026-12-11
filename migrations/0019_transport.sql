CREATE TABLE `challans` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`offence` text NOT NULL,
	`amount` integer NOT NULL,
	`issued_at` integer NOT NULL,
	`paid_at` integer,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `challans_player_idx` ON `challans` (`player_id`);--> statement-breakpoint
CREATE TABLE `vehicles` (
	`player_id` text PRIMARY KEY NOT NULL,
	`model` text NOT NULL,
	`year` integer NOT NULL,
	`fuel` integer NOT NULL,
	`puc_until` integer NOT NULL,
	`insured_until` integer NOT NULL,
	`helmet` integer DEFAULT false NOT NULL,
	`bought_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
