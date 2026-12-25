-- =====================================================================
-- ติดตาม ADR · PGx  —  ฐานข้อมูลสำหรับ MariaDB 10.4+ (XAMPP)
--
-- วิธีใช้: เปิด MySQL ใน XAMPP > phpMyAdmin > Import > เลือกไฟล์นี้
-- ไฟล์นี้ไม่ลบตารางเดิม ถ้ามีตารางอยู่แล้วจะหยุดพร้อม error และข้อมูลเดิมไม่หาย
--
-- ค่าที่แอปเก็บเป็น '-' , 'N/A' หรือ '' ให้เก็บเป็น NULL ในฐานข้อมูลนี้
-- =====================================================================

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS adr_pgx
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE adr_pgx;

-- ---------------------------------------------------------------------
-- ผู้ใช้งาน
-- ---------------------------------------------------------------------
CREATE TABLE staff (
  employee_id   VARCHAR(20)  NOT NULL COMMENT 'รหัสพนักงาน ใช้ล็อกอิน',
  password_hash VARCHAR(255) NOT NULL COMMENT 'PHP password_hash() ห้ามเก็บรหัสผ่านตรง ๆ',
  name          VARCHAR(150) NOT NULL,
  role          ENUM('admin','staff') NOT NULL DEFAULT 'staff' COMMENT 'admin เปิดหน้าตั้งค่ายาและยีนได้',
  active        TINYINT(1)   NOT NULL DEFAULT 1,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (employee_id)
) ENGINE=InnoDB COMMENT='ผู้ใช้งานระบบ';

-- ---------------------------------------------------------------------
-- ยาและยีน (หน้า Admin)
-- ---------------------------------------------------------------------
CREATE TABLE drugs (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(100) NOT NULL,
  gene       VARCHAR(100) NOT NULL COMMENT 'เช่น HLA-B*58:01',
  short_name VARCHAR(30)      NULL COMMENT 'ชื่อย่อในแดชบอร์ด',
  active     TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0 = ปิดใช้งาน ผู้ป่วยเดิมยังอยู่',
  sort_order INT          NOT NULL DEFAULT 0 COMMENT 'ลำดับแท็บ',
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_drugs_name (name)
) ENGINE=InnoDB COMMENT='ยาที่ติดตามและยีนที่ตรวจ';

CREATE TABLE drug_codes (
  item_code VARCHAR(50)  NOT NULL COMMENT 'ite.item_code ใน HIS',
  drug_id   INT UNSIGNED NOT NULL,
  kind      ENUM('drug','lab','other') NOT NULL COMMENT 'จาก ite.fix_item_type_id: 0 = drug, 1 = lab',
  item_name VARCHAR(255)     NULL COMMENT 'ite.common_name ตอนที่เพิ่ม',
  PRIMARY KEY (item_code),
  KEY ix_drug_codes_drug (drug_id),
  CONSTRAINT fk_drug_codes_drug FOREIGN KEY (drug_id) REFERENCES drugs (id) ON DELETE CASCADE
) ENGINE=InnoDB COMMENT='รหัส HIS ของแต่ละยา (1 รหัสผูกได้ยาเดียว)';

CREATE TABLE drug_schedules (
  drug_id    INT UNSIGNED NOT NULL,
  pgx_result ENUM('Negative','Unknown') NOT NULL COMMENT 'Positive ไม่ต้องโทรติดตาม / Waiting ใช้ชุด Unknown',
  week_no    TINYINT UNSIGNED NOT NULL COMMENT '1-9 วันโทร = วันเริ่มยา + week_no x 7',
  PRIMARY KEY (drug_id, pgx_result, week_no),
  CONSTRAINT fk_drug_schedules_drug FOREIGN KEY (drug_id) REFERENCES drugs (id) ON DELETE CASCADE,
  CONSTRAINT ck_drug_schedules_week CHECK (week_no BETWEEN 1 AND 9)
) ENGINE=InnoDB COMMENT='สัปดาห์ที่ต้องโทร แยกตามยาและผลยีน';

-- ---------------------------------------------------------------------
-- เคสผู้ป่วย (1 แถว = 1 เคส ผู้ป่วย HN เดียวมีได้หลายเคส)
-- ---------------------------------------------------------------------
CREATE TABLE patient_cases (
  id                   VARCHAR(32)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'id จากแอป',
  category             ENUM('started','pending') NOT NULL COMMENT 'started = ติดตาม ADR, pending = Trigger tool',

  -- ผู้ป่วยและยา
  hn                   VARCHAR(30)  NOT NULL,
  vn                   VARCHAR(30)      NULL COMMENT 'visit ที่ส่งตรวจยีน',
  name                 VARCHAR(200)     NULL,
  dob                  DATE             NULL,
  phone                VARCHAR(50)      NULL,
  drug_id              INT UNSIGNED NOT NULL,
  regimen              VARCHAR(500)     NULL COMMENT 'ขนาดและวิธีใช้',
  start_date           DATE             NULL COMMENT 'วันที่เริ่มทานยา (บังคับเมื่อเริ่มยาแล้ว)',
  ordering_doctor      VARCHAR(150)     NULL,
  order_date           DATE             NULL COMMENT 'วันที่สั่งยา หรือวันที่ส่งตรวจ',

  -- ผลตรวจยีนและการแจ้งผล
  pgx_result           ENUM('Negative','Unknown','Waiting','Positive') NOT NULL,
  from_trigger         TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'ย้ายมาจาก Trigger tool',
  gene_order_date      DATE             NULL COMMENT 'วันที่ส่งตรวจเดิม ของเคสที่ย้ายมา',
  lab_name             VARCHAR(150)     NULL,
  expected_result_date DATE             NULL,
  lab_result_date      DATE             NULL,
  notify_date          DATE             NULL COMMENT 'มีวันที่ = แจ้งผลแล้ว',
  notify_pharm         VARCHAR(150)     NULL,

  -- Positive: IMED และบัตรแพ้ยา
  pos_imed_recorded    TINYINT(1)   NOT NULL DEFAULT 0,
  pos_imed_by          VARCHAR(150)     NULL,
  pos_imed_at          DATE             NULL,
  pos_imed_doctor      VARCHAR(150)     NULL,
  pos_imed_note        TEXT             NULL,
  allergy_card_issued  TINYINT(1)   NOT NULL DEFAULT 0,
  allergy_card_by      VARCHAR(150)     NULL,
  allergy_card_at      DATE             NULL,
  allergy_card_doctor  VARCHAR(150)     NULL,
  allergy_card_note    TEXT             NULL,

  -- Unknown: สาเหตุที่ไม่ได้ตรวจยีน
  refusal_type         ENUM('PhysicianRefusal','PatientRefusal') NULL,
  refusal_reason       TEXT             NULL COMMENT 'docReason หรือ patReason ตาม refusal_type',
  refusal_imed_done    TINYINT(1)       NULL COMMENT 'Key Occurrence + Note ใน IMED: 1 = เรียบร้อยแล้ว, 0 = ยังไม่ทำ',
  refusal_form_signed  TINYINT(1)       NULL COMMENT 'หนังสือแสดงเจตจำนง (เฉพาะผู้ป่วยปฏิเสธ)',

  -- สรุปและสถานะ
  adr_summary          ENUM('No ADR','Side effects','Allergy (minor)','Allergy (major)','Lost to follow-up','Other') NOT NULL DEFAULT 'No ADR',
  adr_summary_custom   VARCHAR(500)     NULL COMMENT 'ข้อความพิมพ์เอง เมื่อเลือก Other',
  adr_summary_note     TEXT             NULL COMMENT 'Note ในรายงาน',
  status               ENUM('กำลังติดตาม','ปิดเคส','ปิดเคส ติดตามไม่ได้','หยุดยา/เปลี่ยนยา') NOT NULL DEFAULT 'กำลังติดตาม',
  closed_at            DATE             NULL,

  created_at           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY ix_cases_hn (hn),
  KEY ix_cases_vn (vn),
  KEY ix_cases_drug (drug_id),
  KEY ix_cases_list (category, status),
  KEY ix_cases_order_date (order_date),
  CONSTRAINT fk_cases_drug FOREIGN KEY (drug_id) REFERENCES drugs (id),
  CONSTRAINT ck_cases_hn CHECK (hn <> ''),
  CONSTRAINT ck_cases_start CHECK (category = 'pending' OR start_date IS NOT NULL)
) ENGINE=InnoDB COMMENT='เคสผู้ป่วย';

-- ---------------------------------------------------------------------
-- ผลการโทรรายสัปดาห์ (มีแถวเมื่อบันทึกผล เลื่อนวัน หรือติดตามไม่ได้)
-- ---------------------------------------------------------------------
CREATE TABLE case_weeks (
  case_id       VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  week_no       TINYINT UNSIGNED NOT NULL,
  done          TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1 = บันทึกผลการโทรแล้ว',
  call_date     DATE             NULL COMMENT 'วันที่โทรจริง',
  due_date      DATE             NULL COMMENT 'วันโทรที่เลื่อน NULL = ตามกำหนดเดิม',
  channel       ENUM('Telephone','OPD','IPD','Others') NOT NULL DEFAULT 'Telephone',
  channel_other VARCHAR(150)     NULL,
  respondent    ENUM('patient','relative') NOT NULL DEFAULT 'patient',
  relation      VARCHAR(100)     NULL COMMENT 'ความสัมพันธ์ของญาติ',
  adr           ENUM('No ADR','Side effects','Allergy (minor)','Allergy (major)') NOT NULL DEFAULT 'No ADR',
  pharmacist    VARCHAR(150)     NULL,
  note          TEXT             NULL COMMENT 'รวม Compliance / ADR monitor ที่กดเลือก คั่นด้วย ,',
  lost          TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1 = ติดตามไม่ได้ สัปดาห์ถัดไปไม่ต้องโทร',
  lost_note     TEXT             NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (case_id, week_no),
  KEY ix_case_weeks_call_date (call_date),
  CONSTRAINT fk_case_weeks_case FOREIGN KEY (case_id) REFERENCES patient_cases (id) ON DELETE CASCADE,
  CONSTRAINT ck_case_weeks_week CHECK (week_no BETWEEN 1 AND 9)
) ENGINE=InnoDB COMMENT='ผลการติดตามรายสัปดาห์';

CREATE TABLE case_call_attempts (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  case_id      VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  week_no      TINYINT UNSIGNED NOT NULL,
  attempt_date DATE         NOT NULL COMMENT 'วันที่โทรแล้วไม่รับสาย (วันเดียวมีได้หลายครั้ง)',
  PRIMARY KEY (id),
  KEY ix_attempts_week (case_id, week_no),
  CONSTRAINT fk_attempts_week FOREIGN KEY (case_id, week_no) REFERENCES case_weeks (case_id, week_no) ON DELETE CASCADE
) ENGINE=InnoDB COMMENT='ประวัติโทรไม่ติด';

-- ---------------------------------------------------------------------
-- การดึงรายการตรวจยีนจาก iMed (เหมือนกับ update_his_sync.sql)
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- ข้อมูลตั้งต้น
-- ---------------------------------------------------------------------
-- บัญชีทดสอบ 2 บัญชี รหัสผ่าน demo : ต้องลบหรือเปลี่ยนรหัสก่อนใช้งานจริง
INSERT INTO staff (employee_id, password_hash, name, role) VALUES
  ('000001', '$2y$10$1iV98k5lR8UmxK0VP3t/sucTUI0TyNy2NxyZw1XYbfJ0xabgoB/sy', 'ภก.ทดสอบ ระบบ', 'admin'),
  ('000002', '$2y$10$KX36NHYydbYGKXhUGGNaXOGze099zzSLCcAq4d0wnG0MTbIv2ARt.', 'ภญ.ทดสอบ เจ้าหน้าที่', 'staff');

INSERT INTO drugs (id, name, gene, short_name, sort_order) VALUES
  (1, 'Allopurinol',   'HLA-B*58:01', 'Allo',  1),
  (2, 'Carbamazepine', 'HLA-B*15:02', 'Carba', 2);

INSERT INTO drug_codes (item_code, drug_id, kind, item_name) VALUES
  ('M513', 1, 'lab', 'Pharmacogenetics for Allopurinol by HLA-B*5801'),
  ('M321', 2, 'lab', 'Pharmacogenetics for Carbamazepine by HLA-B*1502 (East Asian non Japanese/Korean)');

INSERT INTO drug_schedules (drug_id, pgx_result, week_no) VALUES
  (1, 'Negative', 1), (1, 'Negative', 2), (1, 'Negative', 4),
  (1, 'Unknown', 1), (1, 'Unknown', 2), (1, 'Unknown', 3), (1, 'Unknown', 4), (1, 'Unknown', 6), (1, 'Unknown', 9),
  (2, 'Negative', 1), (2, 'Negative', 2), (2, 'Negative', 4),
  (2, 'Unknown', 1), (2, 'Unknown', 2), (2, 'Unknown', 3), (2, 'Unknown', 4), (2, 'Unknown', 6), (2, 'Unknown', 9);
