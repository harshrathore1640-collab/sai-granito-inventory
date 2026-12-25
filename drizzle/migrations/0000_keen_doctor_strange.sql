CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_by` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `lot_holds` (
	`id` text PRIMARY KEY NOT NULL,
	`lot_id` text NOT NULL,
	`material_id` text NOT NULL,
	`salesman_id` text NOT NULL,
	`customer_name` text NOT NULL,
	`customer_phone` text DEFAULT '' NOT NULL,
	`project_ref` text DEFAULT '' NOT NULL,
	`initial_held_qty` real NOT NULL,
	`remaining_held_qty` real NOT NULL,
	`converted_sold_qty` real DEFAULT 0 NOT NULL,
	`released_qty` real DEFAULT 0 NOT NULL,
	`quantity_unit` text DEFAULT 'sq_ft' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`expires_at` text,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`material_id`) REFERENCES `materials`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`salesman_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "chk_holds_initial_pos" CHECK("lot_holds"."initial_held_qty" > 0),
	CONSTRAINT "chk_holds_remaining_non_neg" CHECK("lot_holds"."remaining_held_qty" >= 0),
	CONSTRAINT "chk_holds_sold_non_neg" CHECK("lot_holds"."converted_sold_qty" >= 0),
	CONSTRAINT "chk_holds_released_non_neg" CHECK("lot_holds"."released_qty" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_holds_lot_id` ON `lot_holds` (`lot_id`);--> statement-breakpoint
CREATE INDEX `idx_holds_salesman_id` ON `lot_holds` (`salesman_id`);--> statement-breakpoint
CREATE INDEX `idx_holds_status` ON `lot_holds` (`status`);--> statement-breakpoint
CREATE TABLE `lots` (
	`id` text PRIMARY KEY NOT NULL,
	`lot_number` text NOT NULL,
	`material_id` text NOT NULL,
	`thickness_mm` real NOT NULL,
	`process` text NOT NULL,
	`length_inches` real,
	`width_inches` real,
	`slab_count` integer DEFAULT 0 NOT NULL,
	`quantity_unit` text DEFAULT 'sq_ft' NOT NULL,
	`initial_qty` real NOT NULL,
	`available_qty` real NOT NULL,
	`held_qty` real DEFAULT 0 NOT NULL,
	`sold_qty` real DEFAULT 0 NOT NULL,
	`low_stock_threshold` real DEFAULT 200 NOT NULL,
	`warehouse_id` text NOT NULL,
	`rack_location` text NOT NULL,
	`aisle` integer DEFAULT 1 NOT NULL,
	`bay` text DEFAULT 'A' NOT NULL,
	`photographs` text DEFAULT '[]' NOT NULL,
	`videos` text DEFAULT '[]' NOT NULL,
	`arrival_date` text NOT NULL,
	`supplier_name` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'available' NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`material_id`) REFERENCES `materials`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "chk_lots_initial_non_neg" CHECK("lots"."initial_qty" >= 0),
	CONSTRAINT "chk_lots_available_non_neg" CHECK("lots"."available_qty" >= 0),
	CONSTRAINT "chk_lots_held_non_neg" CHECK("lots"."held_qty" >= 0),
	CONSTRAINT "chk_lots_sold_non_neg" CHECK("lots"."sold_qty" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lots_lot_number_unique` ON `lots` (`lot_number`);--> statement-breakpoint
CREATE INDEX `idx_lots_material_id` ON `lots` (`material_id`);--> statement-breakpoint
CREATE INDEX `idx_lots_warehouse_id` ON `lots` (`warehouse_id`);--> statement-breakpoint
CREATE INDEX `idx_lots_status` ON `lots` (`status`);--> statement-breakpoint
CREATE INDEX `idx_lots_thickness_process` ON `lots` (`thickness_mm`,`process`);--> statement-breakpoint
CREATE INDEX `idx_lots_aisle_bay` ON `lots` (`warehouse_id`,`aisle`,`bay`);--> statement-breakpoint
CREATE TABLE `materials` (
	`id` text PRIMARY KEY NOT NULL,
	`sku` text NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`color` text NOT NULL,
	`origin` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`primary_image_url` text,
	`additional_images` text DEFAULT '[]' NOT NULL,
	`videos` text DEFAULT '[]' NOT NULL,
	`reorder_level` real DEFAULT 250 NOT NULL,
	`default_unit` text DEFAULT 'sq_ft' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`archived_at` text,
	`created_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `materials_sku_unique` ON `materials` (`sku`);--> statement-breakpoint
CREATE INDEX `idx_materials_name` ON `materials` (`name`);--> statement-breakpoint
CREATE INDEX `idx_materials_category_status` ON `materials` (`category`,`status`);--> statement-breakpoint
CREATE INDEX `idx_materials_color` ON `materials` (`color`);--> statement-breakpoint
CREATE INDEX `idx_materials_created_at` ON `materials` (`created_at`);--> statement-breakpoint
CREATE TABLE `media_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`r2_key` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`media_type` text NOT NULL,
	`mime_type` text NOT NULL,
	`original_filename` text DEFAULT '' NOT NULL,
	`size_bytes` integer NOT NULL,
	`width` integer,
	`height` integer,
	`uploaded_by` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_assets_r2_key_unique` ON `media_assets` (`r2_key`);--> statement-breakpoint
CREATE INDEX `idx_media_entity` ON `media_assets` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`target_role` text DEFAULT 'all' NOT NULL,
	`target_user_id` text,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`is_read` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_notif_created` ON `notifications` (`created_at`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `idx_sessions_user_id` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `stock_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`lot_id` text NOT NULL,
	`material_id` text NOT NULL,
	`warehouse_id` text NOT NULL,
	`hold_id` text,
	`user_id` text NOT NULL,
	`action` text NOT NULL,
	`quantity` real NOT NULL,
	`quantity_unit` text DEFAULT 'sq_ft' NOT NULL,
	`available_before` real NOT NULL,
	`available_after` real NOT NULL,
	`held_before` real NOT NULL,
	`held_after` real NOT NULL,
	`sold_before` real NOT NULL,
	`sold_after` real NOT NULL,
	`source_or_customer` text DEFAULT '' NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`reference_no` text DEFAULT '' NOT NULL,
	`remarks` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`material_id`) REFERENCES `materials`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`warehouse_id`) REFERENCES `warehouses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`hold_id`) REFERENCES `lot_holds`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "chk_tx_quantity_pos" CHECK("stock_transactions"."quantity" > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_tx_lot_id` ON `stock_transactions` (`lot_id`);--> statement-breakpoint
CREATE INDEX `idx_tx_material_id` ON `stock_transactions` (`material_id`);--> statement-breakpoint
CREATE INDEX `idx_tx_user_id` ON `stock_transactions` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_tx_action_created` ON `stock_transactions` (`action`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_tx_created_at` ON `stock_transactions` (`created_at`);--> statement-breakpoint
CREATE TABLE `sync_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`last_action` text DEFAULT 'init' NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`password_hash` text NOT NULL,
	`role` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`avatar_url` text,
	`last_login_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `idx_users_role_status` ON `users` (`role`,`status`);--> statement-breakpoint
CREATE TABLE `warehouses` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`city` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`manager_name` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`aisle_count` integer DEFAULT 5 NOT NULL,
	`rack_count` integer DEFAULT 8 NOT NULL,
	`capacity_sq_ft` real DEFAULT 100000 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `warehouses_code_unique` ON `warehouses` (`code`);--> statement-breakpoint
CREATE INDEX `idx_warehouses_status` ON `warehouses` (`status`);