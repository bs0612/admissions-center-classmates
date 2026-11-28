CREATE TABLE `outlook_candidates` (
	`connection_id` text NOT NULL,
	`id` text NOT NULL,
	`sender` text NOT NULL,
	`title` text NOT NULL,
	`received_at` text NOT NULL,
	`url` text NOT NULL,
	`summary` text NOT NULL,
	`project_ids` text NOT NULL,
	`reviewed` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`connection_id`, `id`),
	FOREIGN KEY (`connection_id`) REFERENCES `outlook_connections`(`connection_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `outlook_candidates_received` ON `outlook_candidates` (`connection_id`,`received_at`);--> statement-breakpoint
CREATE TABLE `outlook_connections` (
	`owner` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`refresh` text NOT NULL,
	`cursor` text NOT NULL,
	`last_checked` text,
	`next_check` integer NOT NULL,
	`lease` text,
	`lease_until` integer,
	`state` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `outlook_connections_connection_id_unique` ON `outlook_connections` (`connection_id`);--> statement-breakpoint
CREATE INDEX `outlook_connections_due` ON `outlook_connections` (`next_check`);