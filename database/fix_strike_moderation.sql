USE whatsapp_clone;

DELIMITER $$

DROP TRIGGER IF EXISTS before_insert_messages$$
DROP PROCEDURE IF EXISTS moderate_outgoing_message$$
DROP PROCEDURE IF EXISTS send_message$$
DROP PROCEDURE IF EXISTS send_group_message$$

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

CREATE TRIGGER before_insert_messages
BEFORE INSERT ON messages
FOR EACH ROW
BEGIN
    IF NEW.content IS NULL OR CHAR_LENGTH(TRIM(NEW.content)) = 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Empty messages are not allowed';
    END IF;
END$$

DELIMITER ;
