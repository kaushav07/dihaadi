CREATE TABLE `player_economy` (
	`player_id` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`rev` text NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `upi_txns` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`player_id` text NOT NULL,
	`amount` integer NOT NULL,
	`balance_after` integer NOT NULL,
	`note` text NOT NULL,
	`at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `lives`(`player_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `upi_txns_player` ON `upi_txns` (`player_id`,`id`);--> statement-breakpoint
ALTER TABLE `lives` ADD `txn_note` text;--> statement-breakpoint
ALTER TABLE `gig_partners` ADD `stars` integer DEFAULT 480 NOT NULL;--> statement-breakpoint
ALTER TABLE `gig_partners` ADD `day_key` text;--> statement-breakpoint
ALTER TABLE `gig_partners` ADD `day_orders` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- The UPI history: every change to a bank balance leaves a row, labelled with the note the
-- writer set on `lives.txn_note` (then cleared). Not in the Drizzle schema: triggers are hand-written.
CREATE TRIGGER `lives_upi_log` AFTER UPDATE OF `bank_balance` ON `lives`
WHEN NEW.`bank_balance` <> OLD.`bank_balance`
BEGIN
	INSERT INTO `upi_txns` (`player_id`, `amount`, `balance_after`, `note`, `at`)
	VALUES (
		NEW.`player_id`,
		NEW.`bank_balance` - OLD.`bank_balance`,
		NEW.`bank_balance`,
		coalesce(NEW.`txn_note`, CASE WHEN NEW.`bank_balance` > OLD.`bank_balance` THEN 'Money received' ELSE 'UPI payment' END),
		CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
	);
	UPDATE `lives` SET `txn_note` = NULL WHERE `player_id` = NEW.`player_id` AND `txn_note` IS NOT NULL;
END;
