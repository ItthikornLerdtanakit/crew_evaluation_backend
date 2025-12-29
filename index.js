import express from 'express';
import cors from 'cors';
import { configDotenv } from 'dotenv';
import bodyparser from 'body-parser';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

import { check_permission, get_part, get_evalquestion, get_evaluator, get_evaluator_person, get_result_evaluation, get_result_evaluation_group, get_result_evaluation_item } from './component/select.js';
import { save_evaluation } from './component/insert.js';

configDotenv();
const ipaddress = process.env.IPADDRESS;
const app = express();
const port = 5502;

app.set('trust proxy', 'loopback');

// -------------------------
//   RATE LIMIT ปลอดภัย IPv6
// -------------------------
// สร้าง Rate Limiter เพื่อลดการโจมตี DDoS
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 นาที
    max: 100, // จำกัดที่ 100 requests ต่อ 15 นาที
    keyGenerator: (req, res) => {
        // ใช้ helper ที่ถูกต้อง (รองรับ IPv6)
        let ip = ipKeyGenerator(req);
        // ถ้ามี port เช่น 10.1.1.5:54321 → remove port
        if (typeof ip === 'string' && ip.includes(':')) {
            // IPv4 + port (มีส่วนยาว 2 ส่วน เช่น 10.1.1.5:1234)
            if (ip.split(':').length === 2 && ip.includes('.')) {
                ip = ip.split(':')[0];
            }
        }
        return ip;
    },
    message: 'Too many requests from this IP, please try again later.'
});
app.use(limiter);

// -------------------------
// CORS
// -------------------------
app.use(cors({
    origin: ipaddress,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept']
}));
app.use(express.urlencoded({ extended: false }));
app.use(bodyparser.json());

// -------------------------
// ROUTES
// -------------------------
// ตรวจสอบสิทธิ์ว่ามีสิทธิ์การเข้าถึงหรือไม่
app.post(process.env.CHECK_PERMISSION, async (req, res) => {
    try {
        const result = await check_permission(req.body.oid);
        res.send(result);
    } catch (error) {
        console.error(error);
    }
});

// สำหรับดึง Part ทั้งหมด
app.get(process.env.PART, async (_, res) => {
    try {
        const result = await get_part();
        res.send(result);
    } catch (error) {
        console.error(error);
    }
});

// สำหรับดึงคำถามการประเมินทั้งหมด
app.get(process.env.EVAL_QUESTION, async (_, res) => {
    try {
        const result = await get_evalquestion();
        res.send(result);
    } catch (error) {
        console.error(error);
    }
});

// สำหรับบันทึกคะแนนและรายละเอียดหัวข้อย่อยของการประเมิน
app.post(process.env.SAVE_EVALUATION, async (req, res) => {
    try {
        const result = await save_evaluation(req.body);
        res.send(result);
    } catch (error) {
        console.error(error);
    }
});

// ดึงข้อมูลผู้ประเมิน
app.post(process.env.EVALUATOR, async (req, res) => {
    try {
        const result = await get_evaluator(req.body.level, req.body.supervisor, req.body.status);
        res.send(result);
    } catch (error) {
        console.error(error);
    }
});

// ดึงข้อมูลผู้ประเมินรายคน
app.post(process.env.EVALUATOR_PERSON, async (req, res) => {
    try {
        const result = await get_evaluator_person(req.body.employeeid);
        res.send(result);
    } catch (error) {
        console.error(error);
    }
});

// ดึงข้อมูบผลการประเมินของลูกเรือ
app.post(process.env.RESULT_EVALUATION, async (req, res) => {
    try {
        const result = await get_result_evaluation(req.body.id);
        res.send(result);
    } catch (error) {
        console.error(error);
    }
});

// ดึงข้อมูบผลการประเมินของลูกเรือสำหรับหัวข้อใหญ่
app.post(process.env.RESULT_EVALUATION_GROUP, async (req, res) => {
    try {
        const result = await get_result_evaluation_group(req.body.id);
        res.send(result);
    } catch (error) {
        console.error(error);
    }
});

// ดึงข้อมูบผลการประเมินของลูกเรือสำหรับหัวข้อย่อย
app.post(process.env.RESULT_EVALUATION_ITEM, async (req, res) => {
    try {
        const result = await get_result_evaluation_item(req.body.id);
        res.send(result);
    } catch (error) {
        console.error(error);
    }
});

// -------------------------
// LISTEN
// -------------------------
app.listen(port, () => console.log(`Server Running On URL http://localhost:${port}`));