-- Small example: a club, its members and its outings. All the data is fictitious.
-- mysql --default-character-set=utf8mb4 -u root -p < example/club.sql
DROP DATABASE IF EXISTS `club`;
CREATE DATABASE `club` DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The accounts: this table is always called citizens
CREATE TABLE `club`.`citizens` (
  `uuid` char(36) NOT NULL COMMENT 'Universal unique identifier',
  `username` varchar(50) NOT NULL COMMENT '[PUBLIC] Displayed name',
  `email` varchar(100) NOT NULL COMMENT '[EMAIL] E-mail address',
  `passwd` varchar(64) NOT NULL COMMENT '[SECRET|PASSWORD] Password',
  `disabled` datetime DEFAULT NULL COMMENT 'Account paused',
  `updated` datetime DEFAULT NULL COMMENT 'Date of last update',
  `updated_by` char(36) DEFAULT NULL COMMENT 'Last account that edited the record',
  `created` datetime DEFAULT CURRENT_TIMESTAMP NOT NULL COMMENT 'Date of creation',
  `created_by` char(36) DEFAULT NULL COMMENT 'Account that created the record',
  PRIMARY KEY (`uuid`),
  UNIQUE KEY (`email`),
  CHECK (`email` REGEXP '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$')
) COMMENT '[PERSONAL] The members of the club';

CREATE TABLE `club`.`categories` (
  `uuid` char(36) NOT NULL COMMENT 'Universal unique identifier',
  `name` text NOT NULL COMMENT '[PUBLIC|MULTILNG] Name of the category in each language',
  `updated` datetime DEFAULT NULL COMMENT 'Date of last update',
  `updated_by` char(36) DEFAULT NULL COMMENT 'Last account that edited the record',
  `created` datetime DEFAULT CURRENT_TIMESTAMP NOT NULL COMMENT 'Date of creation',
  `created_by` char(36) DEFAULT NULL COMMENT 'Account that created the record',
  PRIMARY KEY (`uuid`),
  CHECK (json_valid(`name`))
) COMMENT '[READONLY] The categories of outings';

CREATE TABLE `club`.`outings` (
  `uuid` char(36) NOT NULL COMMENT 'Universal unique identifier',
  `citizen_uuid` char(36) NOT NULL COMMENT 'Member who organizes it',
  `category_uuid` char(36) NOT NULL COMMENT 'Category of the outing',
  `title` varchar(120) NOT NULL COMMENT 'Title of the outing',
  `day` date NOT NULL COMMENT 'Day of the outing',
  `level` enum('EASY','MEDIUM','HARD') DEFAULT 'EASY' NOT NULL COMMENT 'Difficulty',
  `places` int DEFAULT 10 NOT NULL COMMENT 'Number of places',
  `price` decimal(8,2) DEFAULT NULL COMMENT '[MONEY] Price per person',
  `price_currency` char(3) DEFAULT 'EUR' NOT NULL COMMENT '[CURRENCY] Currency of price',
  `photo` varchar(40) DEFAULT NULL COMMENT '[FILE|SIZE_600x600] Photo of the place',
  `published` datetime DEFAULT NULL COMMENT 'Date of publication',
  `updated` datetime DEFAULT NULL COMMENT 'Date of last update',
  `updated_by` char(36) DEFAULT NULL COMMENT 'Last account that edited the record',
  `created` datetime DEFAULT CURRENT_TIMESTAMP NOT NULL COMMENT 'Date of creation',
  `created_by` char(36) DEFAULT NULL COMMENT 'Account that created the record',
  PRIMARY KEY (`uuid`),
  FOREIGN KEY (`citizen_uuid`) REFERENCES `club`.`citizens` (`uuid`),
  FOREIGN KEY (`category_uuid`) REFERENCES `club`.`categories` (`uuid`),
  CHECK (`places` >= 1 AND `places` <= 100),
  CHECK (`price` >= 0),
  CHECK (`price_currency` REGEXP '(?-i)^[A-Z]{3}$'),
  CHECK (`photo` REGEXP '^[0-9a-f]{32}\\.(jpg|png|webp)$')
) COMMENT '[PUBLISHED] The proposed outings';

-- The administrators: one table_xxx field per table. 1 = read, 2 = add, 3 = edit, 4 = delete
CREATE TABLE `club`.`administrators` (
  `uuid` char(36) NOT NULL COMMENT 'Universal unique identifier',
  `citizen_uuid` char(36) NOT NULL COMMENT 'Account of the administrator',
  `table_administrators` int DEFAULT 0 NOT NULL COMMENT '[LEVEL] Rights on administrators: 0=None, 1=Read, 2=Add, 3=Edit, 4=Delete',
  `table_categories` int DEFAULT 0 NOT NULL COMMENT '[LEVEL] Rights on categories: 0=None, 1=Read, 2=Add, 3=Edit, 4=Delete',
  `table_citizens` int DEFAULT 0 NOT NULL COMMENT '[LEVEL] Rights on citizens: 0=None, 1=Read, 2=Add, 3=Edit, 4=Delete',
  `table_outings` int DEFAULT 0 NOT NULL COMMENT '[LEVEL] Rights on outings: 0=None, 1=Read, 2=Add, 3=Edit, 4=Delete',
  `updated` datetime DEFAULT NULL COMMENT 'Date of last update',
  `updated_by` char(36) DEFAULT NULL COMMENT 'Last account that edited the record',
  `created` datetime DEFAULT CURRENT_TIMESTAMP NOT NULL COMMENT 'Date of creation',
  `created_by` char(36) DEFAULT NULL COMMENT 'Account that created the record',
  PRIMARY KEY (`uuid`),
  UNIQUE KEY (`citizen_uuid`),
  FOREIGN KEY (`citizen_uuid`) REFERENCES `club`.`citizens` (`uuid`),
  CHECK (`table_administrators` BETWEEN 0 AND 4),
  CHECK (`table_categories` BETWEEN 0 AND 4),
  CHECK (`table_citizens` BETWEEN 0 AND 4),
  CHECK (`table_outings` BETWEEN 0 AND 4)
) COMMENT '[ADMIN] The administrators and their rights';

-- Filled by lib/init_api.php and ignored by the generator: the log of calls, used by the quota, and the history of changes
CREATE TABLE `club`.`logs` (
  `http_code` int NOT NULL COMMENT 'Response code',
  `ip` varchar(45) NOT NULL COMMENT 'Address of the client',
  `exec_time` double NOT NULL COMMENT 'Processing time, in seconds',
  `sql_count` int NOT NULL COMMENT 'Number of SQL queries',
  `citizen_uuid` char(36) NOT NULL COMMENT 'Account, empty for a visitor',
  `api_action` varchar(255) NOT NULL COMMENT 'Method and address',
  `error` varchar(255) NOT NULL COMMENT 'Error sent back',
  `created` datetime NOT NULL COMMENT 'Date of the call',
  KEY (`citizen_uuid`, `created`),
  KEY (`ip`, `created`)
) COMMENT '[ADMIN] Log of calls';

CREATE TABLE `club`.`datalogs` (
  `uuid` char(36) NOT NULL COMMENT 'Universal unique identifier',
  `table_field` varchar(130) NOT NULL COMMENT 'Table and field: outings.title',
  `content_uuid` char(36) NOT NULL COMMENT 'Record that was edited',
  `difference` longtext NOT NULL COMMENT 'Old and new value, in JSON',
  `created` datetime NOT NULL COMMENT 'Date of the change',
  `created_by` char(36) DEFAULT NULL COMMENT 'Author of the change',
  PRIMARY KEY (`uuid`),
  KEY (`content_uuid`)
) COMMENT '[ADMIN] History of changes';

-- The addresses waiting to be confirmed. Filled by lib/signup.php, which deletes expired requests, and ignored by the generator
CREATE TABLE `club`.`signups` (
  `uuid` char(36) NOT NULL COMMENT 'Universal unique identifier',
  `email` varchar(100) NOT NULL COMMENT 'Address to confirm',
  `token_hash` char(64) NOT NULL COMMENT 'SHA-256 fingerprint of the token that was sent',
  `expires` datetime NOT NULL COMMENT 'End of validity',
  `created` datetime NOT NULL COMMENT 'Date of the request',
  PRIMARY KEY (`uuid`),
  UNIQUE KEY (`token_hash`),
  KEY (`email`)
) COMMENT '[ADMIN] Pending sign-ups';

-- The links sent to people who forgot their password. Filled by lib/password.php, which deletes them after one day, and ignored by the generator
CREATE TABLE `club`.`password_links` (
  `uuid` char(36) NOT NULL COMMENT 'Universal unique identifier',
  `email` varchar(100) NOT NULL COMMENT 'Address that received the link',
  `token_hash` char(64) NOT NULL COMMENT 'SHA-256 fingerprint of the token that was sent',
  `expires` datetime NOT NULL COMMENT 'End of validity',
  `created` datetime NOT NULL COMMENT 'Date of the request',
  PRIMARY KEY (`uuid`),
  UNIQUE KEY (`token_hash`),
  KEY (`email`)
) COMMENT '[ADMIN] Links to choose a new password';

-- The passkeys: the device keeps the private key, this table only has the public one. Filled by lib/passkey.php and ignored by the generator
CREATE TABLE `club`.`passkeys` (
  `uuid` char(36) NOT NULL COMMENT 'Universal unique identifier',
  `citizen_uuid` char(36) NOT NULL COMMENT 'Account that it opens',
  `name` varchar(60) NOT NULL COMMENT 'System where it was added',
  `credential_id` text NOT NULL COMMENT 'Identifier given by the device, in base64url',
  `credential_hash` char(64) NOT NULL COMMENT 'SHA-256 fingerprint of this identifier, to find it',
  `public_key` text NOT NULL COMMENT 'Public key, in base64',
  `sign_count` bigint NOT NULL COMMENT 'Number of signatures, 0 if the device does not count',
  `created` datetime NOT NULL COMMENT 'Date of creation',
  `used` datetime DEFAULT NULL COMMENT 'Last login with it',
  PRIMARY KEY (`uuid`),
  UNIQUE KEY (`credential_hash`),
  KEY (`citizen_uuid`),
  FOREIGN KEY (`citizen_uuid`) REFERENCES `club`.`citizens` (`uuid`) ON DELETE CASCADE
) COMMENT '[ADMIN] Public keys of the passkeys';

-- The random texts to sign, for 5 minutes and only once. Filled and emptied by lib/passkey.php
CREATE TABLE `club`.`passkey_challenges` (
  `challenge_hash` char(64) NOT NULL COMMENT 'SHA-256 fingerprint of the text',
  `citizen_uuid` char(36) NOT NULL COMMENT 'Account that adds a key, empty for a login',
  `expires` datetime NOT NULL COMMENT 'End of validity',
  PRIMARY KEY (`challenge_hash`),
  KEY (`expires`)
) COMMENT '[ADMIN] Texts to sign with a passkey';
