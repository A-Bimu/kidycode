CREATE TABLE `learner_enrolments` (
	`admission_serial` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`learner_id` text NOT NULL,
	`request_key` text NOT NULL,
	`sign_in_digest` text NOT NULL,
	FOREIGN KEY (`learner_id`) REFERENCES `learner_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `learner_enrolments_learner_id_unique` ON `learner_enrolments` (`learner_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `learner_enrolments_request_key_unique` ON `learner_enrolments` (`request_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `learner_enrolments_sign_in_digest_unique` ON `learner_enrolments` (`sign_in_digest`);