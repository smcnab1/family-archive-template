CREATE TABLE `archive_versions` (
	`owner` text NOT NULL,
	`rev` integer NOT NULL,
	`created` text NOT NULL,
	`label` text NOT NULL,
	`body` text NOT NULL,
	PRIMARY KEY(`owner`, `rev`)
);
