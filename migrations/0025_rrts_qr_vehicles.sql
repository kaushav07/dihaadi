CREATE TABLE `licences` (
	`player_id` text NOT NULL,
	`kind` text NOT NULL,
	`passed_at` integer NOT NULL,
	PRIMARY KEY(`player_id`, `kind`),
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_vehicles` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`model` text NOT NULL,
	`year` integer NOT NULL,
	`fuel` integer NOT NULL,
	`puc_until` integer NOT NULL,
	`insured_until` integer NOT NULL,
	`helmet` integer DEFAULT false NOT NULL,
	`bought_at` integer NOT NULL,
	`price` integer DEFAULT 0 NOT NULL,
	`rc_transferred` integer DEFAULT true NOT NULL,
	`impounded_at` integer,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_vehicles`("id", "player_id", "model", "year", "fuel", "puc_until", "insured_until", "helmet", "bought_at", "price", "rc_transferred", "impounded_at") SELECT "player_id", "player_id", "model", "year", "fuel", "puc_until", "insured_until", "helmet", "bought_at", "price", 1, NULL FROM `vehicles`;--> statement-breakpoint
DROP TABLE `vehicles`;--> statement-breakpoint
ALTER TABLE `__new_vehicles` RENAME TO `vehicles`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `vehicles_player_idx` ON `vehicles` (`player_id`);--> statement-breakpoint
ALTER TABLE `metro_passes` ADD `entry_system` text;--> statement-breakpoint
ALTER TABLE `metro_passes` ADD `qr_from_station_id` text;--> statement-breakpoint
ALTER TABLE `metro_passes` ADD `qr_to_station_id` text;--> statement-breakpoint
ALTER TABLE `metro_passes` ADD `qr_fare` integer;--> statement-breakpoint
ALTER TABLE `metro_passes` ADD `qr_premium` integer;--> statement-breakpoint
ALTER TABLE `metro_passes` ADD `qr_bought_at` integer;--> statement-breakpoint
ALTER TABLE `metro_passes` ADD `entry_qr_to_station_id` text;--> statement-breakpoint
ALTER TABLE `metro_passes` ADD `entry_qr_premium` integer;