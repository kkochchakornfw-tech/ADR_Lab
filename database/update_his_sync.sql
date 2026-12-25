-- เพิ่มตารางสำหรับดึงรายการตรวจยีนจาก iMed ให้ฐานข้อมูล adr_pgx ที่ติดตั้งก่อน 25/12/2026
-- phpMyAdmin > Import > เลือกไฟล์นี้  (ไม่แตะข้อมูลเดิม รันซ้ำได้)
SET NAMES utf8mb4;
USE adr_pgx;

CREATE TABLE IF NOT EXISTS his_orders (
  order_item_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'order_item.order_item_id ใน iMed',
  case_id       VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'ไม่มี foreign key: เคสที่ลบแล้วต้องไม่ถูกดึงกลับมาอีก',
  item_code     VARCHAR(50)  NOT NULL,
  result        ENUM('Negative','Positive') NULL COMMENT 'ผลล่าสุดที่อ่านได้จาก iMed',
  result_date   DATE             NULL COMMENT 'วันที่ผลออก มีค่าแต่ result ว่าง = ต้องให้คนอ่านผล',
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (order_item_id),
  KEY ix_his_orders_case (case_id)
) ENGINE=InnoDB COMMENT='รายการตรวจยีนที่ดึงจาก iMed แล้ว';

CREATE TABLE IF NOT EXISTS his_sync (
  id      TINYINT UNSIGNED NOT NULL,
  tried_at DATETIME            NULL COMMENT 'พยายามดึงครั้งล่าสุด',
  ok_at    DATETIME            NULL COMMENT 'ดึงสำเร็จครั้งล่าสุด',
  PRIMARY KEY (id)
) ENGINE=InnoDB COMMENT='สถานะการดึงข้อมูลจาก iMed (แถวเดียว)';

INSERT IGNORE INTO his_sync (id) VALUES (1);
