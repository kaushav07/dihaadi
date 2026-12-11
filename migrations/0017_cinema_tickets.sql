CREATE TABLE `cinema_tickets` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`mall_id` text NOT NULL,
	`show_id` text NOT NULL,
	`seat` text NOT NULL,
	`price` integer NOT NULL,
	`bought_at` integer NOT NULL,
	`watched_at` integer,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cinema_tickets_seat` ON `cinema_tickets` (`mall_id`,`show_id`,`seat`);--> statement-breakpoint
CREATE INDEX `cinema_tickets_player` ON `cinema_tickets` (`player_id`);