# ติดตาม ADR · PGx

ระบบติดตามอาการไม่พึงประสงค์จากยา (ADR) และผลตรวจยีน PGx สำหรับ Allopurinol (HLA-B*58:01) และ Carbamazepine (HLA-B*15:02) — แผนกเภสัชกรรม

## เริ่มใช้งาน

```
npm install
npm run dev
```

เปิด http://localhost:5173

สร้างไฟล์สำหรับนำไปใช้จริง: `npm run build` แล้วเปิด `dist/index.html` ผ่านเว็บเซิร์ฟเวอร์

## หน้าจอ

- **วันนี้** – คิวโทรที่ถึงกำหนด, เกินกำหนด, ผลแล็บที่รอโทรแจ้ง, Positive ที่ยังไม่ให้บัตรแพ้ยา, 7 วันข้างหน้า
- **ติดตาม ADR** – ผู้ป่วยที่เริ่มยา พร้อมช่อง W1–W9 (คลิกช่องเพื่อบันทึกผลการโทร)
- **แล็บ PGx** – ส่งตรวจยีนแล้วยังไม่เริ่มยา ติดตามผลและการแจ้งผล
- **ปฏิทินโทร** – นัดโทรรายเดือน คลิกวันเพื่อดูรายชื่อ
- **สรุปรายเดือน** – สถิติกลุ่ม 1 / กลุ่ม 2 ตามยา ผล ADR และแพทย์

## ที่เก็บข้อมูล

- `npm run dev` = โหมดสาธิต ข้อมูลอยู่ใน localStorage ของเบราว์เซอร์
- `npm run build` = ใช้งานจริง ข้อมูลอยู่ใน MariaDB ผ่าน API (PHP) ในโฟลเดอร์ `api/`

## ติดตั้งและอัปเดตเครื่องโรงพยาบาลด้วย git

เครื่องนั้นต้องมี XAMPP และ Git (ไม่ต้องมี Node.js)

1. ครั้งแรก: `git clone https://github.com/kkochchakornfw-tech/ADR_Lab.git` ไว้นอก `htdocs` แล้วดับเบิลคลิก `update.bat`
2. ครั้งแรก: Import `database/adr_pgx.sql` ใน phpMyAdmin แล้วรัน `tools\setup-xampp.php` และ `tools\setup-his.php` ตามหัวข้อด้านล่าง
3. ครั้งต่อไป: ดับเบิลคลิก `update.bat` อย่างเดียว (`config.php` และฐานข้อมูลไม่ถูกแตะ) ถ้ามีไฟล์ `database/update_*.sql` ใหม่ ให้ Import ด้วย

ผู้พัฒนา: รัน `npm run release` ก่อน commit ทุกครั้งที่แก้หน้าจอ เพราะเครื่องโรงพยาบาลใช้ไฟล์ในโฟลเดอร์ `release/`

## ติดตั้งบน XAMPP

1. phpMyAdmin > Import > `database/adr_pgx.sql` (ข้ามได้ถ้ามีฐานข้อมูล `adr_pgx` แล้ว)
2. `npm run build` แล้วคัดลอกไฟล์ใน `dist/` ไปที่ `C:\xampp\htdocs\adr-pgx\` และโฟลเดอร์ `api/` ไปที่ `C:\xampp\htdocs\adr-pgx\api\`
3. เปิด MySQL ใน XAMPP แล้วรัน `C:\xampp\php\php.exe tools\setup-xampp.php` เพื่อตั้งรหัสผ่านใหม่แทน `demo` สร้างผู้ใช้ฐานข้อมูล `adr_app` และสร้าง `api/config.php`
4. เปิด http://localhost/adr-pgx/

เปลี่ยนรหัสผ่านพนักงานภายหลัง: `C:\xampp\php\php.exe tools\set-password.php 000001`

### ล็อกอินด้วยบัญชี iMed

ใช้ตาราง `employee` ของ iMed เหมือนระบบ rehab (อ่านอย่างเดียว ไม่เก็บรหัสผ่าน iMed ไว้ในแอป)

1. เปิด `C:\xampp\php\php.ini` ลบ `;` หน้า `extension=pdo_pgsql` แล้ว Stop/Start Apache
2. รัน `C:\xampp\php\php.exe tools\setup-his.php "<โฟลเดอร์ rehab>\.env.local"` แล้วใส่รหัสพนักงานของผู้ดูแลระบบ

- พนักงานที่ล็อกอินครั้งแรกจะถูกเพิ่มในตาราง `staff` เป็น `staff` เปลี่ยนเป็น `admin` หรือปิดบัญชี (`active = 0`) ได้ที่ตารางนั้น
- จำกัดแผนก: ใส่ `base_med_department_id` ใน `departments` ของ `api/config.php` (ว่าง = พนักงานทุกคนเข้าได้)
- เมื่อเปิดใช้แล้ว บัญชีเดิมในตาราง `staff` และ `tools\set-password.php` จะใช้ไม่ได้ ลบส่วน `his` ออกจาก `config.php` เพื่อกลับไปใช้แบบเดิม

### ดึง visit และผลตรวจยีนจาก iMed

ใช้การเชื่อมต่อ `his` ชุดเดียวกับการล็อกอิน (อ่านอย่างเดียว) ในฟอร์มเพิ่มผู้ป่วย ใส่ HN แล้วกดค้นหา

- `patient` (HN) → `visit` ทั้งหมด → `order_item` ที่ `item.item_code` ตรงกับรหัส Lab ในหน้าตั้งค่ายาและยีน หรือ O310 → `lab_test`
- วันที่ส่งตรวจ = `order_item.verify_date`, แพทย์ = `order_item.order_doctor_eid`, วันที่ผลออก = `lab_test.modify_date`
- ผลยีน Positive / Negative เติมตาม iMed ถ้าบรรทัดของยีนนั้นไม่ได้ขึ้นต้นด้วยสองคำนี้ (รวม O310) ให้คนอ่านและเลือกเอง
- Trigger tool ดึงรายการส่งตรวจใหม่และอัปเดตผลเอง (`api/his-sync.php`) เมื่อมีคนเปิดแอปอยู่ ถาม iMed ไม่เกิน 1 ครั้งต่อ 5 นาที ครั้งแรกย้อนหลัง 30 วัน
- เคสที่ลบแล้วไม่ถูกดึงกลับ และผลที่แก้ในแอปจะไม่ถูกทับจนกว่าผลใน iMed จะเปลี่ยน
- ฐานข้อมูลที่ติดตั้งก่อน 25/12/2026 ต้อง Import `database/update_his_sync.sql` ก่อน
- โหมดสาธิตลองได้ด้วย HN `67-26-000001`

พัฒนาแอปกับฐานข้อมูล: เปิด `npm run api` และ `npm run dev:db` พร้อมกัน

ย้ายเคสที่บันทึกไว้ในโหมดสาธิต: เปิด `npm run dev:db` ที่พอร์ตเดิม (5173) ในเบราว์เซอร์เดิม เข้าหน้าตั้งค่ายาและยีนด้วยบัญชี admin แล้วกด "นำเข้า"
