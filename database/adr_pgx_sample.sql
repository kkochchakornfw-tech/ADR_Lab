-- ข้อมูลตัวอย่าง (ผู้ป่วยสมมติ) สำหรับทดสอบเท่านั้น ห้าม import เข้าฐานข้อมูลที่ใช้งานจริง
-- import หลัง adr_pgx.sql · วันที่คำนวณจากวันที่ import
-- ลบออก: DELETE FROM patient_cases WHERE id LIKE 'sample-%';
SET NAMES utf8mb4;
USE adr_pgx;
START TRANSACTION;

-- นายสมชาย ใจดี
INSERT INTO patient_cases
  (id, category, hn, vn, name, dob, phone, drug_id, regimen, start_date, ordering_doctor, order_date, pgx_result, lab_result_date, notify_date, notify_pharm, pos_imed_recorded, pos_imed_by, pos_imed_at, pos_imed_doctor, pos_imed_note, allergy_card_issued, allergy_card_by, allergy_card_at, allergy_card_doctor, allergy_card_note, refusal_type, refusal_reason, refusal_imed_done, refusal_form_signed, adr_summary, adr_summary_note, status)
VALUES
  ('sample-01', 'started', '69-11-004812', NULL, 'นายสมชาย ใจดี', '1965-04-15', '081-234-5678', (SELECT id FROM drugs WHERE name = 'Allopurinol'), '100 mg รับประทานครั้งละ 1 เม็ด วันละ 1 ครั้ง หลังอาหารเช้า', CURDATE() - INTERVAL 7 DAY, 'นพ.ประเสริฐ ศรีวิไล', CURDATE() - INTERVAL 7 DAY, 'Unknown', NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, 'PhysicianRefusal', 'เคยใช้ยา Allopurinol มาก่อนและมีอาการปวดข้อเฉียบพลัน จำเป็นต้องเริ่มยาทันที', 1, NULL, 'No ADR', 'ผู้ป่วยเข้าใจคำแนะนำในการสังเกตอาการแพ้ยารุนแรง (SCARs) เป็นอย่างดี', 'กำลังติดตาม');

-- นางสาววิภาดา สุขสันต์
INSERT INTO patient_cases
  (id, category, hn, vn, name, dob, phone, drug_id, regimen, start_date, ordering_doctor, order_date, pgx_result, lab_result_date, notify_date, notify_pharm, pos_imed_recorded, pos_imed_by, pos_imed_at, pos_imed_doctor, pos_imed_note, allergy_card_issued, allergy_card_by, allergy_card_at, allergy_card_doctor, allergy_card_note, refusal_type, refusal_reason, refusal_imed_done, refusal_form_signed, adr_summary, adr_summary_note, status)
VALUES
  ('sample-02', 'started', '69-11-005190', NULL, 'นางสาววิภาดา สุขสันต์', '1980-08-22', '089-876-5432', (SELECT id FROM drugs WHERE name = 'Carbamazepine'), '200 mg รับประทานครั้งละ 1 เม็ด วันละ 2 ครั้ง เช้า-เย็น', CURDATE() - INTERVAL 14 DAY, 'พญ.กมลวรรณ จิตต์งาม', CURDATE() - INTERVAL 16 DAY, 'Negative', NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Side effects', 'ง่วงซึมช่วงเริ่มยา ไม่พบผื่นแพ้ยา', 'กำลังติดตาม');

-- นายบุญเลิศ ทองคำ
INSERT INTO patient_cases
  (id, category, hn, vn, name, dob, phone, drug_id, regimen, start_date, ordering_doctor, order_date, pgx_result, lab_result_date, notify_date, notify_pharm, pos_imed_recorded, pos_imed_by, pos_imed_at, pos_imed_doctor, pos_imed_note, allergy_card_issued, allergy_card_by, allergy_card_at, allergy_card_doctor, allergy_card_note, refusal_type, refusal_reason, refusal_imed_done, refusal_form_signed, adr_summary, adr_summary_note, status)
VALUES
  ('sample-03', 'started', '69-10-003377', NULL, 'นายบุญเลิศ ทองคำ', '1952-11-03', '082-111-2299', (SELECT id FROM drugs WHERE name = 'Allopurinol'), '100 mg วันละ 1 ครั้ง หลังอาหารเช้า', CURDATE() - INTERVAL 23 DAY, 'นพ.ประเสริฐ ศรีวิไล', CURDATE() - INTERVAL 24 DAY, 'Unknown', NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, 'PatientRefusal', 'ไม่สะดวกเรื่องค่าใช้จ่าย', 1, 1, 'No ADR', NULL, 'กำลังติดตาม');

-- นางมาลี ศรีสุข
INSERT INTO patient_cases
  (id, category, hn, vn, name, dob, phone, drug_id, regimen, start_date, ordering_doctor, order_date, pgx_result, lab_result_date, notify_date, notify_pharm, pos_imed_recorded, pos_imed_by, pos_imed_at, pos_imed_doctor, pos_imed_note, allergy_card_issued, allergy_card_by, allergy_card_at, allergy_card_doctor, allergy_card_note, refusal_type, refusal_reason, refusal_imed_done, refusal_form_signed, adr_summary, adr_summary_note, status)
VALUES
  ('sample-04', 'started', '69-09-001845', NULL, 'นางมาลี ศรีสุข', '1970-02-14', '090-345-6712', (SELECT id FROM drugs WHERE name = 'Carbamazepine'), '200 mg วันละ 2 ครั้ง', CURDATE() - INTERVAL 63 DAY, 'พญ.กมลวรรณ จิตต์งาม', CURDATE() - INTERVAL 66 DAY, 'Unknown', NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, 'PhysicianRefusal', 'ผู้ป่วยชักบ่อย จำเป็นต้องเริ่มยาด่วน', 0, NULL, 'Allergy (minor)', 'ผื่นแพ้ยาไม่รุนแรงในสัปดาห์ที่ 2 หายดี', 'กำลังติดตาม');

-- นางสุนีย์ แก้วประเสริฐ
INSERT INTO patient_cases
  (id, category, hn, vn, name, dob, phone, drug_id, regimen, start_date, ordering_doctor, order_date, pgx_result, lab_result_date, notify_date, notify_pharm, pos_imed_recorded, pos_imed_by, pos_imed_at, pos_imed_doctor, pos_imed_note, allergy_card_issued, allergy_card_by, allergy_card_at, allergy_card_doctor, allergy_card_note, refusal_type, refusal_reason, refusal_imed_done, refusal_form_signed, adr_summary, adr_summary_note, status)
VALUES
  ('sample-05', 'started', '69-09-002266', NULL, 'นางสุนีย์ แก้วประเสริฐ', '1962-07-19', '081-902-3345', (SELECT id FROM drugs WHERE name = 'Allopurinol'), '100 mg รับประทานครั้งละ 1 เม็ด วันละ 1 ครั้ง หลังอาหารเช้า', CURDATE() - INTERVAL 65 DAY, 'นพ.ประเสริฐ ศรีวิไล', CURDATE() - INTERVAL 66 DAY, 'Unknown', NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, 'PatientRefusal', 'ไม่สมัครใจตรวจ', 1, 1, 'No ADR', 'ติดตามครบ 5 ครั้ง ไม่พบอาการไม่พึงประสงค์จากยา', 'ปิดเคส');

-- นายวิชัย มั่นคง
INSERT INTO patient_cases
  (id, category, hn, vn, name, dob, phone, drug_id, regimen, start_date, ordering_doctor, order_date, pgx_result, lab_result_date, notify_date, notify_pharm, pos_imed_recorded, pos_imed_by, pos_imed_at, pos_imed_doctor, pos_imed_note, allergy_card_issued, allergy_card_by, allergy_card_at, allergy_card_doctor, allergy_card_note, refusal_type, refusal_reason, refusal_imed_done, refusal_form_signed, adr_summary, adr_summary_note, status)
VALUES
  ('sample-06', 'pending', '69-11-006305', '6912-0071', 'นายวิชัย มั่นคง', '1958-01-10', '086-555-1234', (SELECT id FROM drugs WHERE name = 'Allopurinol'), NULL, NULL, 'นพ.ธนกร วงศ์สุวรรณ', CURDATE() - INTERVAL 2 DAY, 'Waiting', NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'No ADR', NULL, 'กำลังติดตาม');

-- นางสาวปิยะนุช แสงทอง
INSERT INTO patient_cases
  (id, category, hn, vn, name, dob, phone, drug_id, regimen, start_date, ordering_doctor, order_date, pgx_result, lab_result_date, notify_date, notify_pharm, pos_imed_recorded, pos_imed_by, pos_imed_at, pos_imed_doctor, pos_imed_note, allergy_card_issued, allergy_card_by, allergy_card_at, allergy_card_doctor, allergy_card_note, refusal_type, refusal_reason, refusal_imed_done, refusal_form_signed, adr_summary, adr_summary_note, status)
VALUES
  ('sample-07', 'pending', '69-11-006011', '6911-1184', 'นางสาวปิยะนุช แสงทอง', '1991-06-30', '087-220-4411', (SELECT id FROM drugs WHERE name = 'Carbamazepine'), NULL, NULL, 'นพ.ธนกร วงศ์สุวรรณ', CURDATE() - INTERVAL 9 DAY, 'Positive', CURDATE() - INTERVAL 1 DAY, NULL, NULL, 0, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'No ADR', NULL, 'กำลังติดตาม');

-- นายอนุชา พรหมมา
INSERT INTO patient_cases
  (id, category, hn, vn, name, dob, phone, drug_id, regimen, start_date, ordering_doctor, order_date, pgx_result, lab_result_date, notify_date, notify_pharm, pos_imed_recorded, pos_imed_by, pos_imed_at, pos_imed_doctor, pos_imed_note, allergy_card_issued, allergy_card_by, allergy_card_at, allergy_card_doctor, allergy_card_note, refusal_type, refusal_reason, refusal_imed_done, refusal_form_signed, adr_summary, adr_summary_note, status)
VALUES
  ('sample-08', 'pending', '69-10-005522', '6911-0957', 'นายอนุชา พรหมมา', '1975-09-09', '085-998-1200', (SELECT id FROM drugs WHERE name = 'Allopurinol'), NULL, NULL, 'พญ.ศิริพร เกษมสุข', CURDATE() - INTERVAL 12 DAY, 'Negative', CURDATE() - INTERVAL 4 DAY, CURDATE() - INTERVAL 3 DAY, 'ภญ.สายธาร รักษ์ยา', 0, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'No ADR', NULL, 'กำลังติดตาม');

-- นายสุรชัย ศรีงาม
INSERT INTO patient_cases
  (id, category, hn, vn, name, dob, phone, drug_id, regimen, start_date, ordering_doctor, order_date, pgx_result, lab_result_date, notify_date, notify_pharm, pos_imed_recorded, pos_imed_by, pos_imed_at, pos_imed_doctor, pos_imed_note, allergy_card_issued, allergy_card_by, allergy_card_at, allergy_card_doctor, allergy_card_note, refusal_type, refusal_reason, refusal_imed_done, refusal_form_signed, adr_summary, adr_summary_note, status)
VALUES
  ('sample-09', 'pending', '69-11-006420', '6912-0012', 'นายสุรชัย ศรีงาม', '1969-03-21', '084-771-2093', (SELECT id FROM drugs WHERE name = 'Allopurinol'), NULL, NULL, 'พญ.ศิริพร เกษมสุข', CURDATE() - INTERVAL 8 DAY, 'Positive', CURDATE() - INTERVAL 3 DAY, CURDATE() - INTERVAL 2 DAY, 'ภญ.สายธาร รักษ์ยา', 1, 'ภญ.สายธาร รักษ์ยา', CURDATE() - INTERVAL 2 DAY, 'พญ.ศิริพร เกษมสุข', 'บันทึก HLA-B*58:01 positive', 1, 'ภญ.สายธาร รักษ์ยา', CURDATE() - INTERVAL 2 DAY, 'พญ.ศิริพร เกษมสุข', 'ให้บัตรที่ห้องยา OPD', NULL, NULL, NULL, NULL, 'No ADR', NULL, 'กำลังติดตาม');

INSERT INTO case_weeks
  (case_id, week_no, done, call_date, channel, respondent, relation, adr, pharmacist, note)
VALUES
  ('sample-02', 1, 1, CURDATE() - INTERVAL 7 DAY, 'Telephone', 'patient', NULL, 'Side effects', 'ภญ.สายธาร รักษ์ยา', 'กินยาสม่ำเสมอ, ปกติ, ง่วงซึมเล็กน้อยช่วง 3 วันแรก ปัจจุบันดีขึ้น ไม่มีผื่น'),
  ('sample-03', 1, 1, CURDATE() - INTERVAL 16 DAY, 'Telephone', 'patient', NULL, 'No ADR', 'ภก.ธีรวัฒน์ ใจงาม', 'กินยาสม่ำเสมอ, ปกติ, ไม่มีผื่น ไม่มีไข้'),
  ('sample-03', 2, 1, CURDATE() - INTERVAL 9 DAY, 'Telephone', 'relative', 'บุตรสาว', 'No ADR', 'ภก.ธีรวัฒน์ ใจงาม', 'กินยาสม่ำเสมอ, ปกติ, ทานยาต่อเนื่องได้'),
  ('sample-04', 1, 1, CURDATE() - INTERVAL 56 DAY, 'Telephone', 'patient', NULL, 'No ADR', 'ภญ.สายธาร รักษ์ยา', 'กินยาสม่ำเสมอ, ปกติ'),
  ('sample-04', 2, 1, CURDATE() - INTERVAL 49 DAY, 'Telephone', 'patient', NULL, 'Allergy (minor)', 'ภญ.สายธาร รักษ์ยา', 'กินยาสม่ำเสมอ, ผื่น, ผื่นแดงคันบริเวณแขน ไม่มีแผลในปาก แนะนำพบแพทย์'),
  ('sample-04', 3, 1, CURDATE() - INTERVAL 42 DAY, 'OPD', 'patient', NULL, 'No ADR', 'ภญ.สายธาร รักษ์ยา', 'ผื่นยุบลงหลังได้ยาแก้แพ้'),
  ('sample-04', 4, 1, CURDATE() - INTERVAL 35 DAY, 'Telephone', 'patient', NULL, 'No ADR', 'ภก.ธีรวัฒน์ ใจงาม', 'กินยาสม่ำเสมอ, ปกติ, ไม่มีอาการผิดปกติ'),
  ('sample-05', 1, 1, CURDATE() - INTERVAL 58 DAY, 'Telephone', 'patient', NULL, 'No ADR', 'ภญ.สายธาร รักษ์ยา', 'กินยาสม่ำเสมอ, ปกติ, ไม่มีผื่น ไม่มีไข้'),
  ('sample-05', 2, 1, CURDATE() - INTERVAL 51 DAY, 'Telephone', 'patient', NULL, 'No ADR', 'ภญ.สายธาร รักษ์ยา', 'กินยาสม่ำเสมอ, ปกติ, ไม่มีอาการผิดปกติ'),
  ('sample-05', 3, 1, CURDATE() - INTERVAL 44 DAY, 'Telephone', 'patient', NULL, 'No ADR', 'ภก.ธีรวัฒน์ ใจงาม', 'กินยาสม่ำเสมอ, ปกติ, ไม่มีอาการผิดปกติ'),
  ('sample-05', 4, 1, CURDATE() - INTERVAL 37 DAY, 'Telephone', 'relative', 'สามี', 'No ADR', 'ภก.ธีรวัฒน์ ใจงาม', 'กินยาสม่ำเสมอ, ปกติ, ไม่มีอาการผิดปกติ'),
  ('sample-05', 9, 1, CURDATE() - INTERVAL 2 DAY, 'Telephone', 'patient', NULL, 'No ADR', 'ภญ.สายธาร รักษ์ยา', 'กินยาสม่ำเสมอ, ปกติ, ทานยาต่อเนื่องได้ ไม่มีอาการผิดปกติ');

COMMIT;
