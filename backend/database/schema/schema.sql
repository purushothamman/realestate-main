-- MySQL dump 10.13  Distrib 8.0.44, for Win64 (x86_64)
--
-- Host: localhost    Database: realestate
-- ------------------------------------------------------
-- Server version	8.0.44
Use realestate;

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `blocked_ips`
--

DROP TABLE IF EXISTS `blocked_ips`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `blocked_ips` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ip_address` varchar(45) NOT NULL,
  `reason` varchar(255) DEFAULT NULL,
  `blocked_until` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ip_address` (`ip_address`),
  KEY `idx_ip_address` (`ip_address`),
  KEY `idx_blocked_until` (`blocked_until`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `builder_agent_requests`
--

DROP TABLE IF EXISTS `builder_agent_requests`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `builder_agent_requests` (
  `id` int NOT NULL AUTO_INCREMENT,
  `builder_id` int NOT NULL COMMENT 'users.id of the builder',
  `agent_id` int NOT NULL COMMENT 'users.id of the agent',
  `initiated_by` enum('builder','agent') NOT NULL DEFAULT 'builder',
  `status` enum('pending','accepted','rejected') NOT NULL DEFAULT 'pending',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `decided_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_agent_status` (`agent_id`,`status`,`created_at`),
  KEY `idx_builder` (`builder_id`),
  KEY `idx_builder_status` (`builder_id`,`status`,`created_at`),
  CONSTRAINT `fk_bar_agent` FOREIGN KEY (`agent_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_bar_builder` FOREIGN KEY (`builder_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `builder_agents`
--

DROP TABLE IF EXISTS `builder_agents`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `builder_agents` (
  `id` int NOT NULL AUTO_INCREMENT,
  `builder_id` int NOT NULL COMMENT 'users.id of the builder',
  `agent_id` int NOT NULL COMMENT 'users.id of the agent',
  `status` enum('active','former') NOT NULL DEFAULT 'active',
  `hired_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `removed_at` timestamp NULL DEFAULT NULL,
  `removed_by` int DEFAULT NULL,
  `reactivated_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_builder_agent` (`builder_id`,`agent_id`),
  KEY `idx_builder` (`builder_id`),
  KEY `idx_agent` (`agent_id`),
  KEY `idx_ba_builder_status` (`builder_id`,`status`,`hired_at`),
  KEY `idx_ba_agent_status` (`agent_id`,`status`),
  KEY `idx_ba_removed_by` (`removed_by`),
  CONSTRAINT `fk_ba_agent` FOREIGN KEY (`agent_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ba_builder` FOREIGN KEY (`builder_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ba_removed_by` FOREIGN KEY (`removed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `builders`
--

DROP TABLE IF EXISTS `builders`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `builders` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `company_name` varchar(255) NOT NULL,
  `gst_no` varchar(50) NOT NULL,
  `website` varchar(255) DEFAULT NULL,
  `description` text,
  `experience_years` int DEFAULT NULL,
  `landmark` varchar(255) DEFAULT NULL,
  `area` varchar(150) DEFAULT NULL,
  `address` text,
  `city` varchar(100) DEFAULT NULL,
  `district` varchar(100) DEFAULT NULL,
  `state` varchar(100) DEFAULT NULL,
  `country` varchar(100) DEFAULT 'India',
  `pincode` varchar(10) DEFAULT NULL,
  `profile_image` varchar(500) DEFAULT NULL,
  `gst_document` varchar(500) DEFAULT NULL,
  `pan_document` varchar(500) DEFAULT NULL,
  `registration_certificate` varchar(500) DEFAULT NULL,
  `verification_status` enum('pending','verified','rejected') DEFAULT 'pending',
  `verified_at` timestamp NULL DEFAULT NULL,
  `rejected_reason` text,
  `is_active` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `pan_no` varchar(10) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user` (`user_id`),
  KEY `idx_verification_status` (`verification_status`),
  KEY `idx_city_state` (`city`,`state`),
  CONSTRAINT `fk_builder_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_unicode_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 DEFINER=`root`@`localhost`*/ /*!50003 TRIGGER `update_verified_at_timestamp` BEFORE UPDATE ON `builders` FOR EACH ROW BEGIN
                IF NEW.verification_status = 'verified' AND (OLD.verification_status != 'verified' OR OLD.verification_status IS NULL) THEN
                    SET NEW.verified_at = CURRENT_TIMESTAMP;
                END IF;
            END */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;

--
-- Table structure for table `chats`
--

DROP TABLE IF EXISTS `chats`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `chats` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user1_id` int NOT NULL,
  `user2_id` int NOT NULL,
  `inquiry_id` int DEFAULT NULL,
  `property_id` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `user2_id` (`user2_id`),
  KEY `idx_users` (`user1_id`,`user2_id`),
  KEY `idx_inquiry` (`inquiry_id`),
  KEY `fk_chats_property` (`property_id`),
  CONSTRAINT `chats_ibfk_1` FOREIGN KEY (`user1_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chats_ibfk_2` FOREIGN KEY (`user2_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chats_ibfk_3` FOREIGN KEY (`inquiry_id`) REFERENCES `inquiries` (`id`) ON DELETE SET NULL,
  CONSTRAINT `chats_ibfk_4` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_chats_enquiry` FOREIGN KEY (`inquiry_id`) REFERENCES `inquiries` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_chats_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `favorites`
--

DROP TABLE IF EXISTS `favorites`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `favorites` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `property_id` int NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_user_property` (`user_id`,`property_id`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_property_id` (`property_id`),
  CONSTRAINT `fk_favorites_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_favorites_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `inquiries`
--

DROP TABLE IF EXISTS `inquiries`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `inquiries` (
  `id` int NOT NULL AUTO_INCREMENT,
  `property_id` int NOT NULL,
  `user_id` int NOT NULL,
  `builder_id` int NOT NULL,
  `status` enum('pending','accepted','rejected','deal_closed') DEFAULT 'pending',
  `initial_message` text,
  `rejection_reason` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_builder_status` (`builder_id`,`status`),
  KEY `idx_user` (`user_id`),
  KEY `idx_property` (`property_id`),
  CONSTRAINT `inquiries_ibfk_1` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `inquiries_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `inquiries_ibfk_3` FOREIGN KEY (`builder_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `messages`
--

DROP TABLE IF EXISTS `messages`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `messages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `chat_id` int NOT NULL,
  `sender_id` int NOT NULL,
  `message` text NOT NULL,
  `is_read` tinyint(1) DEFAULT '0',
  `sent_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_chat` (`chat_id`),
  KEY `idx_sender` (`sender_id`),
  KEY `idx_read` (`is_read`),
  CONSTRAINT `messages_ibfk_1` FOREIGN KEY (`chat_id`) REFERENCES `chats` (`id`) ON DELETE CASCADE,
  CONSTRAINT `messages_ibfk_2` FOREIGN KEY (`sender_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `notifications`
--

DROP TABLE IF EXISTS `notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL COMMENT 'recipient (e.g. agent)',
  `type` varchar(50) NOT NULL DEFAULT 'info' COMMENT 'e.g. assignment, inquiry',
  `title` varchar(255) NOT NULL,
  `body` text,
  `related_entity_type` varchar(50) DEFAULT NULL COMMENT 'e.g. property, inquiry',
  `related_entity_id` int DEFAULT NULL,
  `is_read` tinyint(1) DEFAULT '0',
  `read_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_read` (`user_id`,`is_read`),
  KEY `idx_created` (`created_at` DESC),
  CONSTRAINT `fk_notif_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=20 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `otp_verifications`
--

DROP TABLE IF EXISTS `otp_verifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `otp_verifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int DEFAULT NULL,
  `email` varchar(255) NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `otp` varchar(6) NOT NULL,
  `purpose` varchar(50) DEFAULT 'email_verification',
  `is_used` tinyint(1) DEFAULT '0',
  `attempts` int DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` timestamp NULL DEFAULT NULL,
  `verified_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  KEY `idx_email` (`email`),
  KEY `idx_purpose` (`purpose`),
  CONSTRAINT `otp_verifications_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `properties`
--

DROP TABLE IF EXISTS `properties`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `properties` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(150) NOT NULL,
  `description` text NOT NULL,
  `price` decimal(12,2) NOT NULL,
  `currency_code` char(3) NOT NULL DEFAULT 'AED',
  `listing_type` enum('sale','rent') NOT NULL,
  `rental_period` enum('monthly','yearly') DEFAULT NULL,
  `security_deposit_aed` decimal(12,2) DEFAULT NULL,
  `number_of_cheques` smallint unsigned DEFAULT NULL,
  `agency_fee_aed` decimal(12,2) DEFAULT NULL,
  `property_type_id` int NOT NULL,
  `address` text NOT NULL,
  `emirate` enum('abu_dhabi','dubai','sharjah','ajman','umm_al_quwain','ras_al_khaimah','fujairah') DEFAULT NULL,
  `community` varchar(150) DEFAULT NULL,
  `building_name` varchar(150) DEFAULT NULL,
  `makani_number` varchar(20) DEFAULT NULL,
  `city` varchar(100) NOT NULL,
  `state` varchar(100) NOT NULL,
  `pincode` varchar(10) DEFAULT NULL,
  `latitude` decimal(10,7) DEFAULT NULL,
  `longitude` decimal(10,7) DEFAULT NULL,
  `uploaded_by` int NOT NULL,
  `uploaded_by_role` enum('builder','agent') NOT NULL,
  `is_verified` tinyint(1) DEFAULT '0',
  `status` enum('active','blocked','sold','rented') DEFAULT 'active',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `area_sqft` int DEFAULT NULL,
  `carpet_area_sqft` int DEFAULT NULL,
  `built_up_area_sqft` int DEFAULT NULL,
  `plot_area_sqft` int DEFAULT NULL,
  `bedrooms` int DEFAULT NULL,
  `is_studio` tinyint(1) DEFAULT NULL,
  `maids_room` tinyint(1) DEFAULT NULL,
  `bathrooms` int DEFAULT NULL,
  `balconies` int DEFAULT NULL,
  `furnishing_status` enum('unfurnished','semi_furnished','furnished','bare_shell','warm_shell') DEFAULT NULL,
  `year_built` smallint DEFAULT NULL,
  `floor_number` int DEFAULT NULL,
  `total_floors` int DEFAULT NULL,
  `parking_spaces` int DEFAULT NULL,
  `facing` varchar(30) DEFAULT NULL,
  `possession_status` enum('ready_to_move','under_construction') DEFAULT NULL,
  `completion_status` enum('ready','off_plan') DEFAULT NULL,
  `handover_date` varchar(20) DEFAULT NULL,
  `payment_plan` varchar(100) DEFAULT NULL,
  `ownership_type` enum('freehold','leasehold') DEFAULT NULL,
  `rera_permit_number` varchar(60) DEFAULT NULL,
  `trakheesi_qr_url` varchar(500) DEFAULT NULL,
  `service_charge_aed_per_sqft_year` decimal(12,2) DEFAULT NULL,
  `commercial_subtype` varchar(30) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `property_type_id` (`property_type_id`),
  KEY `uploaded_by` (`uploaded_by`),
  KEY `idx_prop_search` (`status`,`city`,`listing_type`,`property_type_id`,`price`),
  KEY `idx_prop_specs` (`property_type_id`,`bedrooms`,`furnishing_status`),
  KEY `idx_prop_emirate_listing` (`emirate`,`listing_type`,`status`),
  KEY `idx_prop_emirate_community_listing` (`emirate`,`community`,`listing_type`),
  KEY `idx_prop_completion_ownership` (`completion_status`,`ownership_type`),
  KEY `idx_prop_studio_bedrooms` (`property_type_id`,`is_studio`,`bedrooms`),
  CONSTRAINT `properties_ibfk_1` FOREIGN KEY (`property_type_id`) REFERENCES `property_types` (`id`),
  CONSTRAINT `properties_ibfk_2` FOREIGN KEY (`uploaded_by`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=47 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `property_agent_assignments`
--

DROP TABLE IF EXISTS `property_agent_assignments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `property_agent_assignments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `property_id` int NOT NULL,
  `agent_id` int NOT NULL,
  `builder_id` int NOT NULL COMMENT 'owner of the property (uploaded_by)',
  `assignment_origin` enum('builder_assigned','agent_submission_approved') NOT NULL DEFAULT 'builder_assigned',
  `source_property_request_id` int DEFAULT NULL,
  `status` enum('active','ended') NOT NULL DEFAULT 'active',
  `end_reason` enum('unassigned','reassigned','agent_removed','property_closed','other') DEFAULT NULL,
  `assigned_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `assigned_by` int DEFAULT NULL,
  `ended_at` timestamp NULL DEFAULT NULL,
  `ended_by` int DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `active_property_id` int GENERATED ALWAYS AS (if((`status` = _utf8mb4'active'),`property_id`,NULL)) VIRTUAL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_paa_active_property` (`active_property_id`),
  UNIQUE KEY `uq_paa_source_request` (`source_property_request_id`),
  KEY `idx_builder` (`builder_id`),
  KEY `idx_agent` (`agent_id`),
  KEY `idx_paa_property_status` (`property_id`,`status`,`assigned_at`),
  KEY `idx_paa_builder_agent_status` (`builder_id`,`agent_id`,`status`,`assigned_at`),
  KEY `idx_paa_agent_status` (`agent_id`,`status`),
  KEY `idx_paa_assigned_by` (`assigned_by`),
  KEY `idx_paa_ended_by` (`ended_by`),
  CONSTRAINT `fk_paa_agent` FOREIGN KEY (`agent_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_paa_assigned_by` FOREIGN KEY (`assigned_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_paa_builder` FOREIGN KEY (`builder_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_paa_ended_by` FOREIGN KEY (`ended_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_paa_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_paa_source_request` FOREIGN KEY (`source_property_request_id`) REFERENCES `property_requests` (`id`) ON DELETE SET NULL,
  CONSTRAINT `chk_paa_end_state` CHECK ((((`status` = _utf8mb4'active') and (`ended_at` is null)) or ((`status` = _utf8mb4'ended') and (`ended_at` is not null))))
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `property_features`
--

DROP TABLE IF EXISTS `property_features`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `property_features` (
  `id` int NOT NULL AUTO_INCREMENT,
  `property_id` int NOT NULL,
  `feature_name` varchar(100) NOT NULL,
  `feature_value` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_property_feature` (`property_id`,`feature_name`),
  KEY `fk_property_feature` (`property_id`),
  CONSTRAINT `fk_property_feature` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=87 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `property_images`
--

DROP TABLE IF EXISTS `property_images`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `property_images` (
  `id` int NOT NULL AUTO_INCREMENT,
  `property_id` int NOT NULL,
  `image_url` text NOT NULL,
  `is_primary` tinyint(1) DEFAULT '0',
  `sort_order` int DEFAULT '0',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `property_id` (`property_id`),
  CONSTRAINT `property_images_ibfk_1` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=82 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `property_requests`
--

DROP TABLE IF EXISTS `property_requests`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `property_requests` (
  `id` int NOT NULL AUTO_INCREMENT,
  `property_id` int NOT NULL,
  `agent_id` int NOT NULL,
  `builder_id` int NOT NULL,
  `status` enum('pending','approved','rejected') DEFAULT 'pending',
  `rejection_reason` text,
  `responded_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_property_request` (`property_id`),
  KEY `idx_builder_status` (`builder_id`,`status`),
  KEY `idx_agent_status` (`agent_id`,`status`),
  CONSTRAINT `property_requests_ibfk_1` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `property_requests_ibfk_2` FOREIGN KEY (`agent_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `property_requests_ibfk_3` FOREIGN KEY (`builder_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=14 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `property_types`
--

DROP TABLE IF EXISTS `property_types`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `property_types` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(50) NOT NULL,
  `category` enum('residential','commercial','land') NOT NULL,
  `is_active` tinyint(1) DEFAULT '1',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `property_view_options`
--

DROP TABLE IF EXISTS `property_view_options`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `property_view_options` (
  `id` int NOT NULL AUTO_INCREMENT,
  `slug` varchar(60) NOT NULL,
  `label` varchar(100) NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_view_option_slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `property_view_mappings`
--

DROP TABLE IF EXISTS `property_view_mappings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `property_view_mappings` (
  `property_id` int NOT NULL,
  `view_option_id` int NOT NULL,
  PRIMARY KEY (`property_id`,`view_option_id`),
  KEY `idx_pvm_view_option` (`view_option_id`),
  CONSTRAINT `fk_pvm_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pvm_view_option` FOREIGN KEY (`view_option_id`) REFERENCES `property_view_options` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `property_views`
--

DROP TABLE IF EXISTS `property_views`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `property_views` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `property_id` int NOT NULL,
  `viewed_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_property_id` (`property_id`),
  KEY `idx_viewed_at` (`viewed_at`),
  CONSTRAINT `fk_views_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_views_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `security_alerts`
--

DROP TABLE IF EXISTS `security_alerts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `security_alerts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `alert_type` varchar(100) DEFAULT NULL,
  `severity` enum('low','medium','high','critical') DEFAULT 'medium',
  `ip_address` varchar(45) DEFAULT NULL,
  `details` longtext,
  `is_resolved` tinyint(1) DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `resolved_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_alert_type` (`alert_type`),
  KEY `idx_severity` (`severity`),
  CONSTRAINT `security_alerts_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `user_login_logs`
--

DROP TABLE IF EXISTS `user_login_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_login_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int DEFAULT NULL,
  `login_time` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `logout_time` timestamp NULL DEFAULT NULL,
  `login_method` varchar(50) DEFAULT 'email',
  `ip_address` varchar(45) DEFAULT NULL,
  `user_agent` longtext,
  `device_type` varchar(50) DEFAULT NULL,
  `browser` varchar(100) DEFAULT NULL,
  `os` varchar(100) DEFAULT NULL,
  `activity_type` varchar(100) DEFAULT NULL,
  `description` longtext,
  PRIMARY KEY (`id`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_login_time` (`login_time`),
  KEY `idx_activity_type` (`activity_type`),
  CONSTRAINT `user_login_logs_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=396 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `email` varchar(255) NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `password` varchar(255) DEFAULT NULL,
  `role` enum('buyer','builder','agent','admin') NOT NULL,
  `is_blocked` tinyint(1) DEFAULT '0',
  `is_verified` tinyint(1) DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `last_login` date DEFAULT NULL,
  `profile_image` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_email` (`email`),
  UNIQUE KEY `uq_phone` (`phone`),
  KEY `idx_role` (`role`)
) ENGINE=InnoDB AUTO_INCREMENT=37 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-02-23 16:08:47

-- edits: 

-- SQL:

ALTER TABLE builders
ADD COLUMN total_projects INT default 0;



------------
CREATE TABLE agents (
	id INT AUTO_INCREMENT PRIMARY KEY,
    
    user_id INT NOT NULL,
    
    professional_title VARCHAR(150),
    about_me TEXT,
    agency_name VARCHAR(150),
    license_id VARCHAR(100),
    
    experience_years INT,
    city VARCHAR(100),
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP 
        ON UPDATE CURRENT_TIMESTAMP,
    
    CONSTRAINT unique_user_agent UNIQUE (user_id),
    
	FOREIGN KEY (user_id) 
        REFERENCES users(id) 
        ON DELETE CASCADE
);

UPDATE users
SET profile_image =
SUBSTRING(profile_image, LOCATE('/images_rs', profile_image))
WHERE profile_image LIKE 'http%/images_rs%';


ALTER TABLE builders DROP COLUMN profile_image;

-- ---------------------------------------------------------------------------
-- Migration 003: User Explicit Preferences (Phase 1 of Personalised Recommendations)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `user_preferences` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `listing_type` ENUM('sale','rent') DEFAULT NULL,
  `listing_type_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'must_have',
  `rental_period` ENUM('monthly','yearly') DEFAULT NULL,
  `currency_code` CHAR(3) NOT NULL DEFAULT 'AED',
  `min_budget_aed` DECIMAL(14,2) DEFAULT NULL,
  `max_budget_aed` DECIMAL(14,2) DEFAULT NULL,
  `budget_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'must_have',
  `min_bathrooms` TINYINT UNSIGNED DEFAULT NULL,
  `bathrooms_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `min_bua_sqft` INT UNSIGNED DEFAULT NULL,
  `max_bua_sqft` INT UNSIGNED DEFAULT NULL,
  `min_plot_area_sqft` INT UNSIGNED DEFAULT NULL,
  `max_plot_area_sqft` INT UNSIGNED DEFAULT NULL,
  `area_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `furnishing_status` ENUM('unfurnished','semi_furnished','furnished','bare_shell','warm_shell') DEFAULT NULL,
  `furnishing_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `maids_room` TINYINT(1) DEFAULT NULL,
  `maids_room_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `min_parking_spaces` TINYINT UNSIGNED DEFAULT NULL,
  `parking_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `completion_status` ENUM('ready','off_plan') DEFAULT NULL,
  `completion_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `ownership_type` ENUM('freehold','leasehold') DEFAULT NULL,
  `ownership_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_preferences_user` (`user_id`),
  KEY `idx_up_listing_budget` (`listing_type`, `min_budget_aed`, `max_budget_aed`),
  CONSTRAINT `fk_up_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_preference_locations` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `preference_id` INT NOT NULL,
  `emirate` ENUM('abu_dhabi','dubai','sharjah','ajman','umm_al_quwain','ras_al_khaimah','fujairah') NOT NULL,
  `community` VARCHAR(150) NOT NULL DEFAULT '',
  `priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pref_location` (`preference_id`, `emirate`, `community`),
  KEY `idx_pref_loc_emirate` (`emirate`, `community`),
  CONSTRAINT `fk_upl_pref` FOREIGN KEY (`preference_id`) REFERENCES `user_preferences` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_preference_property_types` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `preference_id` INT NOT NULL,
  `property_type_id` INT NOT NULL,
  `commercial_subtype` VARCHAR(30) NOT NULL DEFAULT '',
  `priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'must_have',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pref_prop_type` (`preference_id`, `property_type_id`, `commercial_subtype`),
  KEY `idx_pref_pt_type` (`property_type_id`, `commercial_subtype`),
  CONSTRAINT `fk_uppt_pref` FOREIGN KEY (`preference_id`) REFERENCES `user_preferences` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_uppt_type` FOREIGN KEY (`property_type_id`) REFERENCES `property_types` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_preference_bedrooms` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `preference_id` INT NOT NULL,
  `is_studio` TINYINT(1) NOT NULL DEFAULT 0,
  `bedrooms` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pref_bedroom_cfg` (`preference_id`, `is_studio`, `bedrooms`),
  KEY `idx_pref_bedrooms_lookup` (`is_studio`, `bedrooms`),
  CONSTRAINT `fk_upb_pref` FOREIGN KEY (`preference_id`) REFERENCES `user_preferences` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_preference_features` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `preference_id` INT NOT NULL,
  `feature_name` VARCHAR(100) NOT NULL,
  `priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pref_feature` (`preference_id`, `feature_name`),
  KEY `idx_pref_feature_name` (`feature_name`),
  CONSTRAINT `fk_upf_pref` FOREIGN KEY (`preference_id`) REFERENCES `user_preferences` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_preference_views` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `preference_id` INT NOT NULL,
  `view_option_id` INT NOT NULL,
  `priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pref_view` (`preference_id`, `view_option_id`),
  KEY `idx_pref_view_option` (`view_option_id`),
  CONSTRAINT `fk_upv_pref` FOREIGN KEY (`preference_id`) REFERENCES `user_preferences` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_upv_view` FOREIGN KEY (`view_option_id`) REFERENCES `property_view_options` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Migration 004: User Search & Filter Activity Tracking (Phase 3)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `user_search_activities` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `search_query` VARCHAR(255) DEFAULT NULL,
  `emirate` ENUM('abu_dhabi','dubai','sharjah','ajman','umm_al_quwain','ras_al_khaimah','fujairah') DEFAULT NULL,
  `community` VARCHAR(150) DEFAULT NULL,
  `listing_type` ENUM('sale','rent') DEFAULT NULL,
  `rental_period` ENUM('monthly','yearly') DEFAULT NULL,
  `property_type_id` INT DEFAULT NULL,
  `commercial_subtype` VARCHAR(30) DEFAULT NULL,
  `currency_code` CHAR(3) DEFAULT NULL,
  `min_price` DECIMAL(14,2) DEFAULT NULL,
  `max_price` DECIMAL(14,2) DEFAULT NULL,
  `is_studio` TINYINT(1) DEFAULT NULL,
  `bedrooms` TINYINT UNSIGNED DEFAULT NULL,
  `min_bedrooms` TINYINT UNSIGNED DEFAULT NULL,
  `min_bathrooms` TINYINT UNSIGNED DEFAULT NULL,
  `min_bua_sqft` INT UNSIGNED DEFAULT NULL,
  `max_bua_sqft` INT UNSIGNED DEFAULT NULL,
  `min_plot_area_sqft` INT UNSIGNED DEFAULT NULL,
  `max_plot_area_sqft` INT UNSIGNED DEFAULT NULL,
  `completion_status` ENUM('ready','off_plan') DEFAULT NULL,
  `ownership_type` ENUM('freehold','leasehold') DEFAULT NULL,
  `furnishing_status` ENUM('unfurnished','semi_furnished','furnished','bare_shell','warm_shell') DEFAULT NULL,
  `maids_room` TINYINT(1) DEFAULT NULL,
  `min_parking_spaces` TINYINT UNSIGNED DEFAULT NULL,
  `view_ids_json` JSON DEFAULT NULL,
  `extra_filters_json` JSON DEFAULT NULL,
  `result_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_usa_user_created` (`user_id`, `created_at`),
  KEY `idx_usa_created` (`created_at`),
  KEY `idx_usa_emirate_type` (`emirate`, `property_type_id`, `listing_type`),
  CONSTRAINT `fk_usa_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_usa_property_type` FOREIGN KEY (`property_type_id`) REFERENCES `property_types` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Migration 005: Behaviour Analysis & Inferred Interests (Phase 4)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `user_interest_profiles` (
  `user_id` INT NOT NULL,
  `is_stale` TINYINT(1) NOT NULL DEFAULT 1,
  `last_activity_at` TIMESTAMP NULL DEFAULT NULL,
  `last_calculated_at` TIMESTAMP NULL DEFAULT NULL,
  `activity_signal_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `decay_half_life_days` DECIMAL(6,2) NOT NULL DEFAULT 30.00,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  KEY `idx_uip_stale_calc` (`is_stale`, `last_calculated_at`),
  CONSTRAINT `fk_uip_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_inferred_interests` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `dimension` VARCHAR(50) NOT NULL,
  `interest_value` VARCHAR(150) NOT NULL,
  `interest_score` DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
  `normalized_score` DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  `confidence_score` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `positive_signal_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `distinct_source_count` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `metadata_json` JSON DEFAULT NULL,
  `last_observed_at` TIMESTAMP NULL DEFAULT NULL,
  `calculated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_uii_user_dim_val` (`user_id`, `dimension`, `interest_value`),
  KEY `idx_uii_user_dim_score` (`user_id`, `dimension`, `interest_score`),
  KEY `idx_uii_user_calc` (`user_id`, `calculated_at`),
  CONSTRAINT `fk_uii_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Migration 006: Property Similarity Storage (Phase 5)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `property_similarities` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `source_property_id` INT NOT NULL,
  `similar_property_id` INT NOT NULL,
  `similarity_score` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `similarity_details_json` JSON DEFAULT NULL,
  `algorithm_version` VARCHAR(20) NOT NULL DEFAULT 'v1',
  `calculated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ps_source_similar` (`source_property_id`, `similar_property_id`),
  KEY `idx_ps_source_score` (`source_property_id`, `similarity_score`, `similar_property_id`),
  KEY `idx_ps_similar_property` (`similar_property_id`),
  CONSTRAINT `fk_ps_source_property` FOREIGN KEY (`source_property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ps_similar_property` FOREIGN KEY (`similar_property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_ps_not_self` CHECK (`source_property_id` <> `similar_property_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Migration 007: Recommendation Feedback & Privacy Controls (Phase 8)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `user_recommendation_feedback` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `property_id` INT NOT NULL,
  `feedback_type` ENUM('not_interested','more_like_this') NOT NULL,
  `expires_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_urf_user_property` (`user_id`, `property_id`),
  KEY `idx_urf_user_type_exp` (`user_id`, `feedback_type`, `expires_at`),
  KEY `idx_urf_property` (`property_id`),
  CONSTRAINT `fk_urf_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_urf_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_recommendation_settings` (
  `user_id` INT NOT NULL,
  `personalization_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `activity_cleared_at` TIMESTAMP NULL DEFAULT NULL,
  `inferred_reset_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_urs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Migration 008: Builder Agent Performance & Deal Tracking (Phase 2)
-- ---------------------------------------------------------------------------

-- Note: `builder_agents` and `property_agent_assignments` definitions above
-- already reflect the Migration 008 lifecycle, origin, and history columns.

CREATE TABLE IF NOT EXISTS `property_deals` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `property_id` INT NOT NULL,
  `builder_id` INT NOT NULL COMMENT 'users.id of the owning builder',
  `attributed_to_role` ENUM('builder','agent') NOT NULL COMMENT 'Explicit attribution; never inferred from properties.status',
  `attributed_agent_id` INT NULL DEFAULT NULL COMMENT 'users.id of credited agent; NULL when attributed_to_role = builder',
  `assignment_id` INT NULL DEFAULT NULL COMMENT 'Optional link to property_agent_assignments.id',
  `inquiry_id` INT NULL DEFAULT NULL COMMENT 'Optional link to inquiries.id when closed via inquiry chat',
  `deal_type` ENUM('sold','rented') NOT NULL,
  `deal_status` ENUM('closed','voided') NOT NULL DEFAULT 'closed',
  `deal_price` DECIMAL(14,2) NULL DEFAULT NULL,
  `currency_code` CHAR(3) NOT NULL DEFAULT 'AED',
  `closed_by_user_id` INT NULL DEFAULT NULL,
  `closed_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `voided_at` TIMESTAMP NULL DEFAULT NULL,
  `voided_by_user_id` INT NULL DEFAULT NULL,
  `void_reason` VARCHAR(255) NULL DEFAULT NULL,
  `notes` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pd_inquiry` (`inquiry_id`),
  KEY `idx_pd_builder_agent_status_type` (`builder_id`, `attributed_agent_id`, `deal_status`, `deal_type`),
  KEY `idx_pd_builder_role_status_closed` (`builder_id`, `attributed_to_role`, `deal_status`, `closed_at`),
  KEY `idx_pd_property_status_closed` (`property_id`, `deal_status`, `closed_at`),
  KEY `idx_pd_assignment` (`assignment_id`),
  KEY `idx_pd_closed_by` (`closed_by_user_id`),
  KEY `idx_pd_voided_by` (`voided_by_user_id`),
  CONSTRAINT `fk_pd_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_pd_builder` FOREIGN KEY (`builder_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_pd_attributed_agent` FOREIGN KEY (`attributed_agent_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_pd_assignment` FOREIGN KEY (`assignment_id`) REFERENCES `property_agent_assignments` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pd_inquiry` FOREIGN KEY (`inquiry_id`) REFERENCES `inquiries` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pd_closed_by` FOREIGN KEY (`closed_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pd_voided_by` FOREIGN KEY (`voided_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `chk_pd_attribution_consistency` CHECK (
    (`attributed_to_role` = 'builder' AND `attributed_agent_id` IS NULL)
    OR (`attributed_to_role` = 'agent' AND `attributed_agent_id` IS NOT NULL)
  ),
  CONSTRAINT `chk_pd_price_non_neg` CHECK (`deal_price` IS NULL OR `deal_price` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;