CREATE TABLE `applications` (
	`owner` text NOT NULL,
	`id` text NOT NULL,
	`record` text NOT NULL,
	`revision` integer NOT NULL,
	PRIMARY KEY(`owner`, `id`)
);
