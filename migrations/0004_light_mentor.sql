CREATE TABLE `conversations` (
	`pair_key` text PRIMARY KEY NOT NULL,
	`low_id` text NOT NULL,
	`high_id` text NOT NULL,
	`last_message_at` integer NOT NULL,
	`last_sender_id` text NOT NULL,
	`last_template_id` text NOT NULL,
	`last_values` text NOT NULL,
	`low_last_read_at` integer,
	`high_last_read_at` integer,
	FOREIGN KEY (`low_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`high_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `conversations_low` ON `conversations` (`low_id`,`last_message_at`,`pair_key`);--> statement-breakpoint
CREATE INDEX `conversations_high` ON `conversations` (`high_id`,`last_message_at`,`pair_key`);--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`pair_key` text NOT NULL,
	`sender_id` text NOT NULL,
	`template_id` text NOT NULL,
	`slot_values` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`pair_key`) REFERENCES `conversations`(`pair_key`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sender_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `messages_thread` ON `messages` (`pair_key`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `messages_sender` ON `messages` (`sender_id`,`created_at`);