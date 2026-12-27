CREATE TABLE `business_profile_version` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`business_name` text NOT NULL,
	`service_description` text NOT NULL,
	`owner_name` text NOT NULL,
	`street` text NOT NULL,
	`postal_code` text NOT NULL,
	`town` text NOT NULL,
	`phone` text NOT NULL,
	`mobile` text NOT NULL,
	`iban` text NOT NULL,
	`vat_id` text NOT NULL,
	`tax_number` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `current_business_profile` (
	`singleton` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`version_id` text NOT NULL,
	FOREIGN KEY (`version_id`) REFERENCES `business_profile_version`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "current_business_profile_single_row" CHECK("current_business_profile"."singleton" = 1)
);
--> statement-breakpoint
CREATE TABLE `invoice` (
	`number` text PRIMARY KEY NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE TABLE `invoice_position` (
	`number` text NOT NULL,
	`version` integer NOT NULL,
	`position` integer NOT NULL,
	`description` text NOT NULL,
	`gross_amount` integer NOT NULL,
	PRIMARY KEY(`number`, `version`, `position`),
	FOREIGN KEY (`number`,`version`) REFERENCES `invoice_version`(`number`,`version`) ON UPDATE no action ON DELETE cascade DEFERRABLE INITIALLY DEFERRED
);
--> statement-breakpoint
CREATE TABLE `invoice_version` (
	`number` text NOT NULL,
	`version` integer NOT NULL,
	`created_at` text NOT NULL,
	`issued_at` text,
	`content_hash` text NOT NULL,
	`profile_version_id` text NOT NULL,
	`date` text NOT NULL,
	`subject` text NOT NULL,
	`company` text NOT NULL,
	`name` text NOT NULL,
	`street` text NOT NULL,
	`postal_code` text NOT NULL,
	`town` text NOT NULL,
	`vat_rate` integer NOT NULL,
	`gross` integer NOT NULL,
	`net` integer NOT NULL,
	`tax` integer NOT NULL,
	PRIMARY KEY(`number`, `version`),
	FOREIGN KEY (`number`) REFERENCES `invoice`(`number`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`profile_version_id`) REFERENCES `business_profile_version`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "invoice_version_number" CHECK("invoice_version"."version" > 0),
	CONSTRAINT "invoice_version_totals" CHECK("invoice_version"."net" + "invoice_version"."tax" = "invoice_version"."gross")
);
--> statement-breakpoint
-- Written by hand: Drizzle generates neither triggers nor deferred foreign keys.
-- Positions are inserted before their Invoice Version, which must sum them.
CREATE TRIGGER `invoice_version_gross_is_sum_of_positions`
BEFORE INSERT ON `invoice_version`
WHEN NEW.`gross` IS NOT (
	SELECT coalesce(sum(`gross_amount`), 0) FROM `invoice_position`
	WHERE `number` = NEW.`number` AND `version` = NEW.`version`
)
BEGIN
	SELECT RAISE(ABORT, 'invoice_version gross is not the sum of its positions');
END;
--> statement-breakpoint
-- An existing Invoice Version cannot gain positions, which would break its sum.
CREATE TRIGGER `invoice_position_before_its_version`
BEFORE INSERT ON `invoice_position`
WHEN EXISTS (
	SELECT 1 FROM `invoice_version`
	WHERE `number` = NEW.`number` AND `version` = NEW.`version`
)
BEGIN
	SELECT RAISE(ABORT, 'invoice_position added to an existing invoice_version');
END;
