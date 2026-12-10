CREATE TABLE `food_orders` (
	`player_id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`price` integer NOT NULL,
	`ordered_at` integer NOT NULL,
	`delivers_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
