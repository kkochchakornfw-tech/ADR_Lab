<?php
// คัดลอกไฟล์นี้เป็น config.php แล้วแก้ค่าให้ตรงกับเครื่องที่ติดตั้ง (config.php ไม่ถูก commit)
return [
    'host' => '127.0.0.1',
    'port' => 3306,
    'name' => 'adr_pgx',
    'user' => 'adr_app',
    'pass' => 'ใส่รหัสผ่านของ adr_app',

    // ล็อกอินด้วยบัญชี iMed: ใช้ tools/setup-his.php สร้างส่วนนี้ (ไม่มีส่วนนี้ = ใช้บัญชีในตาราง staff)
    // 'his' => [
    //     'host' => '', 'port' => 5432, 'name' => 'imed_pih', 'user' => '', 'pass' => '',
    //     'admins' => ['รหัสพนักงาน'],  // เปิดหน้าตั้งค่ายาและยีนได้เสมอ
    //     'departments' => [],          // base_med_department_id ที่เข้าได้ ว่าง = พนักงานทุกคน
    // ],
];
