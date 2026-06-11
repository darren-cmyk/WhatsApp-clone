-- ============================================================================
-- WhatsApp-like Chat Application
-- Advanced MySQL schema with PL/SQL-style logic using:
-- 1. Stored procedures
-- 2. Functions
-- 3. Triggers
-- 4. Cursor-based moderation
-- 5. Transactions
-- 6. Event scheduler
-- ============================================================================

DROP DATABASE IF EXISTS whatsapp_clone;
CREATE DATABASE whatsapp_clone;
USE whatsapp_clone;

-- ============================================================================
-- TABLES
-- ============================================================================

-- Stores user accounts.
CREATE TABLE users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    avatar_color VARCHAR(7) NOT NULL DEFAULT '#25D366',
    moderation_status ENUM('ACTIVE', 'WARNING', 'BLOCKED') NOT NULL DEFAULT 'ACTIVE',
    strike_count INT NOT NULL DEFAULT 0,
    last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Stores one row for every conversation.
-- DIRECT = 1-to-1 chat, GROUP = group chat.
CREATE TABLE chats (
    chat_id INT AUTO_INCREMENT PRIMARY KEY,
    chat_type ENUM('DIRECT', 'GROUP') NOT NULL,
    created_by INT NULL,
    last_message_id INT NULL,
    last_message_preview VARCHAR(255) NULL,
    last_updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_chats_created_by
        FOREIGN KEY (created_by) REFERENCES users(user_id)
        ON DELETE SET NULL
);

-- Stores members for every chat.
-- For direct chat there will be exactly 2 rows.
CREATE TABLE chat_members (
    chat_member_id INT AUTO_INCREMENT PRIMARY KEY,
    chat_id INT NOT NULL,
    user_id INT NOT NULL,
    role ENUM('ADMIN', 'MEMBER') NOT NULL DEFAULT 'MEMBER',
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_chat_members_chat
        FOREIGN KEY (chat_id) REFERENCES chats(chat_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_chat_members_user
        FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON DELETE CASCADE,
    CONSTRAINT uq_chat_member UNIQUE (chat_id, user_id)
);

-- Extra details for group chats.
-- Each group points to one chat row.
CREATE TABLE `groups` (
    group_id INT AUTO_INCREMENT PRIMARY KEY,
    chat_id INT NOT NULL UNIQUE,
    group_name VARCHAR(100) NOT NULL,
    creator_id INT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_groups_chat
        FOREIGN KEY (chat_id) REFERENCES chats(chat_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_groups_creator
        FOREIGN KEY (creator_id) REFERENCES users(user_id)
        ON DELETE CASCADE
);

-- Stores messages for both direct and group chats.
CREATE TABLE messages (
    message_id INT AUTO_INCREMENT PRIMARY KEY,
    chat_id INT NOT NULL,
    sender_id INT NOT NULL,
    content TEXT NOT NULL,
    is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
    flagged_word VARCHAR(100) NULL,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    is_forwarded BOOLEAN NOT NULL DEFAULT FALSE,
    original_sender_id INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_messages_chat
        FOREIGN KEY (chat_id) REFERENCES chats(chat_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_messages_sender
        FOREIGN KEY (sender_id) REFERENCES users(user_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_messages_original_sender
        FOREIGN KEY (original_sender_id) REFERENCES users(user_id)
        ON DELETE SET NULL
);

-- Per-user read/unread tracking.
CREATE TABLE message_status (
    message_status_id INT AUTO_INCREMENT PRIMARY KEY,
    message_id INT NOT NULL,
    user_id INT NOT NULL,
    delivery_status ENUM('UNREAD', 'READ') NOT NULL DEFAULT 'UNREAD',
    read_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_message_status_message
        FOREIGN KEY (message_id) REFERENCES messages(message_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_message_status_user
        FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON DELETE CASCADE,
    CONSTRAINT uq_message_user UNIQUE (message_id, user_id)
);

-- List of restricted words used by moderation logic.
CREATE TABLE restricted_words (
    word_id INT AUTO_INCREMENT PRIMARY KEY,
    word VARCHAR(100) NOT NULL UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Keeps deleted message history for audit/demo purposes.
CREATE TABLE deleted_messages_log (
    log_id INT AUTO_INCREMENT PRIMARY KEY,
    message_id INT NOT NULL,
    chat_id INT NOT NULL,
    sender_id INT NOT NULL,
    deleted_by INT NULL,
    original_content TEXT NOT NULL,
    deleted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_deleted_log_sender
        FOREIGN KEY (sender_id) REFERENCES users(user_id)
        ON DELETE CASCADE
);

-- ============================================================================
-- INDEXES
-- ============================================================================

CREATE INDEX idx_users_last_seen ON users(last_seen);

CREATE INDEX idx_chats_type_updated ON chats(chat_type, last_updated DESC);

CREATE INDEX idx_chat_members_user_chat ON chat_members(user_id, chat_id);
CREATE INDEX idx_chat_members_chat_role ON chat_members(chat_id, role);

CREATE INDEX idx_groups_creator ON `groups`(creator_id);
CREATE INDEX idx_groups_name ON `groups`(group_name);

CREATE INDEX idx_messages_chat_time ON messages(chat_id, created_at);
CREATE INDEX idx_messages_sender_time ON messages(sender_id, created_at);
CREATE INDEX idx_messages_deleted_time ON messages(is_deleted, created_at);

CREATE INDEX idx_message_status_user_status ON message_status(user_id, delivery_status);
CREATE INDEX idx_message_status_message_user ON message_status(message_id, user_id);

CREATE INDEX idx_restricted_words_active ON restricted_words(is_active);
CREATE INDEX idx_deleted_messages_deleted_at ON deleted_messages_log(deleted_at);

-- Foreign key to last message is added after messages table exists.
ALTER TABLE chats
    ADD CONSTRAINT fk_chats_last_message
    FOREIGN KEY (last_message_id) REFERENCES messages(message_id)
    ON DELETE SET NULL;

-- ============================================================================
-- SAMPLE MODERATION DATA
-- ============================================================================

INSERT INTO restricted_words (word) VALUES
('spam'),
('scam'),
('abuse'),
('hate'),
('badword');

-- ============================================================================
-- FUNCTIONS
-- ============================================================================

DELIMITER $$

-- Returns the number of unread messages for one user across all chats.
CREATE FUNCTION get_unread_count(p_user_id INT)
RETURNS INT
DETERMINISTIC
READS SQL DATA
BEGIN
    DECLARE v_count INT DEFAULT 0;

    SELECT COUNT(*)
    INTO v_count
    FROM message_status
    WHERE user_id = p_user_id
      AND delivery_status = 'UNREAD';

    RETURN IFNULL(v_count, 0);
END$$

-- Returns TRUE if the user was seen recently.
-- We treat "online" as active within the last 2 minutes.
CREATE FUNCTION is_user_online(p_user_id INT)
RETURNS TINYINT
DETERMINISTIC
READS SQL DATA
BEGIN
    DECLARE v_last_seen DATETIME;

    SELECT last_seen
    INTO v_last_seen
    FROM users
    WHERE user_id = p_user_id;

    IF v_last_seen IS NULL THEN
        RETURN 0;
    END IF;

    RETURN IF(TIMESTAMPDIFF(SECOND, v_last_seen, NOW()) <= 120, 1, 0);
END$$

-- ============================================================================
-- STORED PROCEDURES
-- ============================================================================

-- Creates a new user after backend hashing.
CREATE PROCEDURE create_user(
    IN p_username VARCHAR(50),
    IN p_password_hash VARCHAR(255),
    IN p_avatar_color VARCHAR(7)
)
BEGIN
    DECLARE v_exists INT DEFAULT 0;
    DECLARE v_user_id INT;

    SELECT COUNT(*)
    INTO v_exists
    FROM users
    WHERE username = p_username;

    IF v_exists > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Username already taken';
    END IF;

    INSERT INTO users (username, password_hash, avatar_color)
    VALUES (p_username, p_password_hash, COALESCE(p_avatar_color, '#25D366'));

    SET v_user_id = LAST_INSERT_ID();

    SELECT
        user_id,
        username,
        avatar_color,
        moderation_status AS status,
        strike_count,
        created_at
    FROM users
    WHERE user_id = v_user_id;
END$$

-- Used by the backend login route.
CREATE PROCEDURE get_user_by_username(IN p_username VARCHAR(50))
BEGIN
    SELECT
        user_id,
        username,
        password_hash,
        avatar_color,
        moderation_status AS status,
        strike_count,
        last_seen,
        created_at
    FROM users
    WHERE username = p_username;
END$$

-- Used by /me and post-login refresh.
CREATE PROCEDURE get_user_profile(IN p_user_id INT)
BEGIN
    SELECT
        u.user_id,
        u.username,
        u.avatar_color,
        u.moderation_status AS status,
        u.strike_count,
        u.last_seen,
        get_unread_count(u.user_id) AS unread_count,
        is_user_online(u.user_id) AS is_online,
        u.created_at
    FROM users u
    WHERE u.user_id = p_user_id;
END$$

-- Keeps last_seen fresh for the online status function.
CREATE PROCEDURE update_user_last_seen(IN p_user_id INT)
BEGIN
    UPDATE users
    SET last_seen = NOW()
    WHERE user_id = p_user_id;
END$$

-- Moderates one outgoing message before it is inserted.
-- This lives in a procedure instead of a failing trigger so strike updates persist.
CREATE PROCEDURE moderate_outgoing_message(
    IN p_sender_id INT,
    IN p_content TEXT
)
BEGIN
    DECLARE v_word VARCHAR(100);
    DECLARE v_done INT DEFAULT 0;
    DECLARE v_status VARCHAR(20);
    DECLARE v_strikes INT DEFAULT 0;
    DECLARE v_signal_message VARCHAR(255);
    DECLARE restricted_cursor CURSOR FOR
        SELECT word
        FROM restricted_words
        WHERE is_active = TRUE;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

    IF p_content IS NULL OR CHAR_LENGTH(TRIM(p_content)) = 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Empty messages are not allowed';
    END IF;

    SELECT moderation_status, strike_count
    INTO v_status, v_strikes
    FROM users
    WHERE user_id = p_sender_id;

    IF v_status = 'BLOCKED' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'BLOCKED: This user cannot send messages';
    END IF;

    OPEN restricted_cursor;

    moderation_loop: LOOP
        FETCH restricted_cursor INTO v_word;

        IF v_done = 1 THEN
            LEAVE moderation_loop;
        END IF;

        IF LOCATE(LOWER(v_word), LOWER(p_content)) > 0 THEN
            SET v_strikes = v_strikes + 1;

            UPDATE users
            SET
                strike_count = v_strikes,
                moderation_status = CASE
                    WHEN v_strikes >= 3 THEN 'BLOCKED'
                    ELSE 'WARNING'
                END
            WHERE user_id = p_sender_id;

            CLOSE restricted_cursor;

            IF v_strikes >= 3 THEN
                SET v_signal_message = CONCAT('BLOCKED: Restricted word detected: ', v_word);
                SIGNAL SQLSTATE '45000'
                    SET MESSAGE_TEXT = v_signal_message;
            ELSE
                SET v_signal_message = CONCAT('WARNING: Restricted word detected: ', v_word);
                SIGNAL SQLSTATE '45000'
                    SET MESSAGE_TEXT = v_signal_message;
            END IF;
        END IF;
    END LOOP;

    CLOSE restricted_cursor;
END$$

-- Helper procedure to create or return a direct chat for two users.
CREATE PROCEDURE ensure_direct_chat(
    IN p_user1_id INT,
    IN p_user2_id INT
)
BEGIN
    DECLARE v_chat_id INT DEFAULT NULL;

    IF p_user1_id = p_user2_id THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'A user cannot create a direct chat with themselves';
    END IF;

    SELECT c.chat_id
    INTO v_chat_id
    FROM chats c
    JOIN chat_members cm1
      ON cm1.chat_id = c.chat_id AND cm1.user_id = LEAST(p_user1_id, p_user2_id)
    JOIN chat_members cm2
      ON cm2.chat_id = c.chat_id AND cm2.user_id = GREATEST(p_user1_id, p_user2_id)
    WHERE c.chat_type = 'DIRECT'
    LIMIT 1;

    IF v_chat_id IS NULL THEN
        INSERT INTO chats (chat_type, created_by, last_updated)
        VALUES ('DIRECT', p_user1_id, NOW());

        SET v_chat_id = LAST_INSERT_ID();

        INSERT INTO chat_members (chat_id, user_id, role)
        VALUES
            (v_chat_id, p_user1_id, 'MEMBER'),
            (v_chat_id, p_user2_id, 'MEMBER');
    END IF;

    SELECT v_chat_id AS chat_id;
END$$

-- Sends a direct message and creates message_status rows.
-- Chat metadata is updated later by an AFTER INSERT trigger.
CREATE PROCEDURE send_message(
    IN p_sender_id INT,
    IN p_receiver_id INT,
    IN p_content TEXT,
    IN p_is_forwarded BOOLEAN,
    IN p_original_sender_id INT
)
BEGIN
    DECLARE v_chat_id INT;
    DECLARE v_message_id INT;
    DECLARE v_sender_exists INT DEFAULT 0;
    DECLARE v_receiver_exists INT DEFAULT 0;

    SELECT COUNT(*) INTO v_sender_exists FROM users WHERE user_id = p_sender_id;
    SELECT COUNT(*) INTO v_receiver_exists FROM users WHERE user_id = p_receiver_id;

    IF v_sender_exists = 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Sender not found';
    END IF;

    IF v_receiver_exists = 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Receiver not found';
    END IF;

    CALL moderate_outgoing_message(p_sender_id, p_content);

    CALL ensure_direct_chat(p_sender_id, p_receiver_id);

    SELECT c.chat_id
    INTO v_chat_id
    FROM chats c
    JOIN chat_members cm1
      ON cm1.chat_id = c.chat_id AND cm1.user_id = p_sender_id
    JOIN chat_members cm2
      ON cm2.chat_id = c.chat_id AND cm2.user_id = p_receiver_id
    WHERE c.chat_type = 'DIRECT'
    LIMIT 1;

    INSERT INTO messages (
        chat_id,
        sender_id,
        content,
        is_forwarded,
        original_sender_id
    )
    VALUES (
        v_chat_id,
        p_sender_id,
        p_content,
        IFNULL(p_is_forwarded, FALSE),
        p_original_sender_id
    );

    SET v_message_id = LAST_INSERT_ID();

    INSERT INTO message_status (message_id, user_id, delivery_status, read_at)
    VALUES
        (v_message_id, p_sender_id, 'READ', NOW()),
        (v_message_id, p_receiver_id, 'UNREAD', NULL);

    SELECT
        m.message_id,
        m.chat_id,
        m.sender_id,
        p_receiver_id AS receiver_id,
        m.content,
        IF(ms_receiver.delivery_status = 'READ', 'READ', 'SENT') AS status,
        m.is_deleted,
        m.is_forwarded,
        m.original_sender_id AS original_sender,
        sender.username AS sender_username,
        sender.avatar_color AS sender_avatar,
        receiver.username AS receiver_username,
        original_sender.username AS original_sender_username,
        m.created_at,
        m.updated_at
    FROM messages m
    JOIN users sender ON sender.user_id = m.sender_id
    JOIN users receiver ON receiver.user_id = p_receiver_id
    LEFT JOIN users original_sender ON original_sender.user_id = m.original_sender_id
    LEFT JOIN message_status ms_receiver
      ON ms_receiver.message_id = m.message_id
     AND ms_receiver.user_id = p_receiver_id
    WHERE m.message_id = v_message_id;
END$$

-- Returns the message history between two users.
CREATE PROCEDURE get_chat_history(
    IN p_user1_id INT,
    IN p_user2_id INT
)
BEGIN
    DECLARE v_chat_id INT DEFAULT NULL;

    SELECT c.chat_id
    INTO v_chat_id
    FROM chats c
    JOIN chat_members cm1
      ON cm1.chat_id = c.chat_id AND cm1.user_id = p_user1_id
    JOIN chat_members cm2
      ON cm2.chat_id = c.chat_id AND cm2.user_id = p_user2_id
    WHERE c.chat_type = 'DIRECT'
    LIMIT 1;

    IF v_chat_id IS NULL THEN
        SELECT
            NULL AS message_id,
            NULL AS chat_id,
            NULL AS sender_id,
            NULL AS receiver_id,
            NULL AS content,
            NULL AS status,
            NULL AS is_deleted,
            NULL AS is_forwarded,
            NULL AS original_sender,
            NULL AS sender_username,
            NULL AS sender_avatar,
            NULL AS receiver_username,
            NULL AS original_sender_username,
            NULL AS created_at,
            NULL AS updated_at
        WHERE 1 = 0;
    ELSE
        SELECT
            m.message_id,
            m.chat_id,
            m.sender_id,
            CASE
                WHEN m.sender_id = p_user1_id THEN p_user2_id
                ELSE p_user1_id
            END AS receiver_id,
            m.content,
            CASE
                WHEN ms.delivery_status = 'READ' THEN 'READ'
                ELSE 'SENT'
            END AS status,
            m.is_deleted,
            m.is_forwarded,
            m.original_sender_id AS original_sender,
            sender.username AS sender_username,
            sender.avatar_color AS sender_avatar,
            receiver.username AS receiver_username,
            original_sender.username AS original_sender_username,
            m.created_at,
            m.updated_at
        FROM messages m
        JOIN users sender ON sender.user_id = m.sender_id
        JOIN users receiver
          ON receiver.user_id = CASE
                WHEN m.sender_id = p_user1_id THEN p_user2_id
                ELSE p_user1_id
            END
        LEFT JOIN users original_sender ON original_sender.user_id = m.original_sender_id
        LEFT JOIN message_status ms
          ON ms.message_id = m.message_id
         AND ms.user_id = p_user1_id
        WHERE m.chat_id = v_chat_id
        ORDER BY m.created_at ASC;
    END IF;
END$$

-- Creates a group and its backing chat inside one transaction.
CREATE PROCEDURE create_group(
    IN p_group_name VARCHAR(100),
    IN p_creator_id INT
)
BEGIN
    DECLARE v_chat_id INT;
    DECLARE v_group_id INT;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    INSERT INTO chats (chat_type, created_by, last_updated)
    VALUES ('GROUP', p_creator_id, NOW());

    SET v_chat_id = LAST_INSERT_ID();

    INSERT INTO `groups` (chat_id, group_name, creator_id)
    VALUES (v_chat_id, p_group_name, p_creator_id);

    SET v_group_id = LAST_INSERT_ID();

    INSERT INTO chat_members (chat_id, user_id, role)
    VALUES (v_chat_id, p_creator_id, 'ADMIN');

    COMMIT;

    SELECT
        g.group_id,
        g.chat_id,
        g.group_name,
        g.creator_id AS created_by,
        g.created_at
    FROM `groups` g
    WHERE g.group_id = v_group_id;
END$$

-- Adds one member to a group chat.
CREATE PROCEDURE add_group_member(
    IN p_group_id INT,
    IN p_user_id INT
)
BEGIN
    DECLARE v_chat_id INT;

    SELECT chat_id
    INTO v_chat_id
    FROM `groups`
    WHERE group_id = p_group_id;

    IF v_chat_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Group not found';
    END IF;

    INSERT IGNORE INTO chat_members (chat_id, user_id, role)
    VALUES (v_chat_id, p_user_id, 'MEMBER');

    SELECT
        user_id,
        role
    FROM chat_members
    WHERE chat_id = v_chat_id
      AND user_id = p_user_id;
END$$

-- Removes a member from a group chat.
CREATE PROCEDURE remove_group_member(
    IN p_group_id INT,
    IN p_user_id INT
)
BEGIN
    DECLARE v_chat_id INT;

    SELECT chat_id
    INTO v_chat_id
    FROM `groups`
    WHERE group_id = p_group_id;

    DELETE FROM chat_members
    WHERE chat_id = v_chat_id
      AND user_id = p_user_id;
END$$

-- Sends a message to a group chat.
CREATE PROCEDURE send_group_message(
    IN p_group_id INT,
    IN p_sender_id INT,
    IN p_content TEXT,
    IN p_is_forwarded BOOLEAN,
    IN p_original_sender_id INT
)
BEGIN
    DECLARE v_chat_id INT;
    DECLARE v_message_id INT;

    SELECT g.chat_id
    INTO v_chat_id
    FROM `groups` g
    JOIN chat_members cm
      ON cm.chat_id = g.chat_id
     AND cm.user_id = p_sender_id
    WHERE g.group_id = p_group_id;

    IF v_chat_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'You are not a member of this group';
    END IF;

    CALL moderate_outgoing_message(p_sender_id, p_content);

    INSERT INTO messages (
        chat_id,
        sender_id,
        content,
        is_forwarded,
        original_sender_id
    )
    VALUES (
        v_chat_id,
        p_sender_id,
        p_content,
        IFNULL(p_is_forwarded, FALSE),
        p_original_sender_id
    );

    SET v_message_id = LAST_INSERT_ID();

    INSERT INTO message_status (message_id, user_id, delivery_status, read_at)
    SELECT
        v_message_id,
        cm.user_id,
        CASE
            WHEN cm.user_id = p_sender_id THEN 'READ'
            ELSE 'UNREAD'
        END,
        CASE
            WHEN cm.user_id = p_sender_id THEN NOW()
            ELSE NULL
        END
    FROM chat_members cm
    WHERE cm.chat_id = v_chat_id;

    SELECT
        m.message_id,
        g.group_id,
        m.chat_id,
        m.sender_id,
        m.content,
        m.is_deleted,
        m.is_forwarded,
        m.original_sender_id AS original_sender,
        sender.username AS sender_username,
        sender.avatar_color AS sender_avatar,
        original_sender.username AS original_sender_username,
        m.created_at,
        m.updated_at
    FROM messages m
    JOIN `groups` g ON g.chat_id = m.chat_id
    JOIN users sender ON sender.user_id = m.sender_id
    LEFT JOIN users original_sender ON original_sender.user_id = m.original_sender_id
    WHERE m.message_id = v_message_id;
END$$

-- Marks all unread messages in one chat as read for one user.
CREATE PROCEDURE mark_messages_as_read(
    IN p_user_id INT,
    IN p_chat_id INT
)
BEGIN
    UPDATE message_status ms
    JOIN messages m ON m.message_id = ms.message_id
    SET
        ms.delivery_status = 'READ',
        ms.read_at = NOW()
    WHERE ms.user_id = p_user_id
      AND ms.delivery_status = 'UNREAD'
      AND m.chat_id = p_chat_id
      AND m.sender_id <> p_user_id;
END$$

-- Returns direct chat summaries for the sidebar.
CREATE PROCEDURE get_user_conversations(IN p_user_id INT)
BEGIN
    SELECT
        other_user.user_id,
        other_user.username,
        other_user.avatar_color,
        other_user.moderation_status AS status,
        c.chat_id,
        c.last_message_preview AS last_message,
        c.last_updated AS last_message_time,
        last_message.sender_id AS last_sender_id,
        (
            SELECT COUNT(*)
            FROM message_status ms
            JOIN messages um ON um.message_id = ms.message_id
            WHERE ms.user_id = p_user_id
              AND ms.delivery_status = 'UNREAD'
              AND um.chat_id = c.chat_id
        ) AS unread_count
    FROM chats c
    JOIN chat_members my_membership
      ON my_membership.chat_id = c.chat_id
     AND my_membership.user_id = p_user_id
    JOIN chat_members other_membership
      ON other_membership.chat_id = c.chat_id
     AND other_membership.user_id <> p_user_id
    JOIN users other_user ON other_user.user_id = other_membership.user_id
    LEFT JOIN messages last_message ON last_message.message_id = c.last_message_id
    WHERE c.chat_type = 'DIRECT'
    ORDER BY c.last_updated DESC;
END$$

-- Returns searchable users except the current user.
CREATE PROCEDURE search_users(
    IN p_current_user_id INT,
    IN p_search_text VARCHAR(50)
)
BEGIN
    SELECT
        user_id,
        username,
        avatar_color,
        moderation_status AS status,
        strike_count,
        is_user_online(user_id) AS is_online
    FROM users
    WHERE user_id <> p_current_user_id
      AND (
            p_search_text IS NULL
            OR p_search_text = ''
            OR username LIKE CONCAT('%', p_search_text, '%')
          )
    ORDER BY username
    LIMIT 50;
END$$

-- Returns groups for the current user.
CREATE PROCEDURE get_user_groups(IN p_user_id INT)
BEGIN
    SELECT
        g.group_id,
        g.chat_id,
        g.group_name,
        g.creator_id AS created_by,
        g.created_at,
        my_membership.role AS my_role,
        creator.username AS creator_username,
        (
            SELECT COUNT(*)
            FROM chat_members count_members
            WHERE count_members.chat_id = g.chat_id
        ) AS member_count,
        c.last_message_preview AS last_message,
        c.last_updated AS last_message_time
    FROM `groups` g
    JOIN chats c ON c.chat_id = g.chat_id
    JOIN chat_members my_membership
      ON my_membership.chat_id = g.chat_id
     AND my_membership.user_id = p_user_id
    JOIN users creator ON creator.user_id = g.creator_id
    ORDER BY c.last_updated DESC;
END$$

-- Returns group members.
CREATE PROCEDURE get_group_members(IN p_group_id INT)
BEGIN
    SELECT
        u.user_id,
        u.username,
        u.avatar_color,
        u.moderation_status AS status,
        cm.role,
        cm.joined_at,
        is_user_online(u.user_id) AS is_online
    FROM `groups` g
    JOIN chat_members cm ON cm.chat_id = g.chat_id
    JOIN users u ON u.user_id = cm.user_id
    WHERE g.group_id = p_group_id
    ORDER BY cm.role DESC, u.username ASC;
END$$

-- Returns messages for one group.
CREATE PROCEDURE get_group_messages(IN p_group_id INT)
BEGIN
    SELECT
        m.message_id,
        g.group_id,
        m.chat_id,
        m.sender_id,
        m.content,
        'READ' AS status,
        m.is_deleted,
        m.is_forwarded,
        m.original_sender_id AS original_sender,
        sender.username AS sender_username,
        sender.avatar_color AS sender_avatar,
        original_sender.username AS original_sender_username,
        m.created_at,
        m.updated_at
    FROM `groups` g
    JOIN messages m ON m.chat_id = g.chat_id
    JOIN users sender ON sender.user_id = m.sender_id
    LEFT JOIN users original_sender ON original_sender.user_id = m.original_sender_id
    WHERE g.group_id = p_group_id
    ORDER BY m.created_at ASC;
END$$

-- Lets the sender edit their own message.
CREATE PROCEDURE edit_message(
    IN p_message_id INT,
    IN p_user_id INT,
    IN p_new_content TEXT
)
BEGIN
    DECLARE v_sender_id INT;
    DECLARE v_is_deleted BOOLEAN;

    SELECT sender_id, is_deleted
    INTO v_sender_id, v_is_deleted
    FROM messages
    WHERE message_id = p_message_id;

    IF v_sender_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Message not found';
    END IF;

    IF v_sender_id <> p_user_id THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Only the sender can edit this message';
    END IF;

    IF v_is_deleted = TRUE THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Deleted messages cannot be edited';
    END IF;

    UPDATE messages
    SET content = p_new_content
    WHERE message_id = p_message_id;

    SELECT
        message_id,
        content,
        updated_at
    FROM messages
    WHERE message_id = p_message_id;
END$$

-- Deletes a message physically.
-- BEFORE DELETE trigger will archive it in deleted_messages_log.
CREATE PROCEDURE delete_message(
    IN p_message_id INT,
    IN p_user_id INT
)
BEGIN
    DECLARE v_sender_id INT;

    SELECT sender_id
    INTO v_sender_id
    FROM messages
    WHERE message_id = p_message_id;

    IF v_sender_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Message not found';
    END IF;

    IF v_sender_id <> p_user_id THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Only the sender can delete this message';
    END IF;

    DELETE FROM messages
    WHERE message_id = p_message_id;
END$$

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- Only keeps basic message validation in the trigger.
-- Moderation now runs in stored procedures so strike updates are not rolled back.
CREATE TRIGGER before_insert_messages
BEFORE INSERT ON messages
FOR EACH ROW
BEGIN
    IF NEW.content IS NULL OR CHAR_LENGTH(TRIM(NEW.content)) = 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Empty messages are not allowed';
    END IF;
END$$

-- Keeps chat summary data fresh automatically.
CREATE TRIGGER after_insert_messages
AFTER INSERT ON messages
FOR EACH ROW
BEGIN
    UPDATE chats
    SET
        last_message_id = NEW.message_id,
        last_message_preview = LEFT(NEW.content, 255),
        last_updated = NEW.created_at
    WHERE chat_id = NEW.chat_id;
END$$

-- Logs the message before physical deletion.
CREATE TRIGGER before_delete_messages
BEFORE DELETE ON messages
FOR EACH ROW
BEGIN
    INSERT INTO deleted_messages_log (
        message_id,
        chat_id,
        sender_id,
        deleted_by,
        original_content,
        deleted_at
    )
    VALUES (
        OLD.message_id,
        OLD.chat_id,
        OLD.sender_id,
        OLD.sender_id,
        OLD.content,
        NOW()
    );
END$$

-- ============================================================================
-- EVENT SCHEDULER
-- ============================================================================

-- Optional advanced feature:
-- 1. Archive all messages older than 30 days into deleted_messages_log
-- 2. Delete them from messages
-- Enable MySQL event scheduler if needed:
-- SET GLOBAL event_scheduler = ON;
CREATE EVENT IF NOT EXISTS ev_expire_old_messages
ON SCHEDULE EVERY 1 DAY
DO
BEGIN
    INSERT INTO deleted_messages_log (
        message_id,
        chat_id,
        sender_id,
        deleted_by,
        original_content,
        deleted_at
    )
    SELECT
        m.message_id,
        m.chat_id,
        m.sender_id,
        NULL,
        m.content,
        NOW()
    FROM messages m
    WHERE m.created_at < DATE_SUB(NOW(), INTERVAL 30 DAY)
      AND NOT EXISTS (
          SELECT 1
          FROM deleted_messages_log dml
          WHERE dml.message_id = m.message_id
      );

    DELETE FROM messages
    WHERE created_at < DATE_SUB(NOW(), INTERVAL 30 DAY);
END$$

DELIMITER ;
