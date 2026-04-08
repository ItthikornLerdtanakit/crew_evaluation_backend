import db from './connectdatabase.js';
import moment from 'moment-timezone';
import jwt from 'jsonwebtoken';

// ตรวจสอบช่วงเดือนและกำหนดค่าให้ตัวแปร period
const now = new Date();
const get_period = `${now.getMonth() + 1 <= 6 ? 1 : 2}-${now.getFullYear()}`;

// ตรวจสอบสิทธิ์ว่ามีสิทธิ์การเข้าถึงหรือไม่
export const check_permission = async (oid) => {
    const select = 'select e.employee_id, e.employee_code, e.employee_nameen, e.employee_position, e.employee_usertype, e.employee_level, d.department_id, d.department_code, d.department_name from employees e inner join departments d on e.department_id = d.department_id where e.employee_oid = ? and (e.employee_usertype = ? or (e.department_id >= ? and e.department_id <= ?))';
    const [result_employee] = await db.connectdatabase.query(select, [oid, 'admin', 23, 24]);
    if (result_employee.length < 1) {
        return { status: 'no_exist_employee' };
    } else {
        const token = jwt.sign({ result_employee: result_employee[0] }, process.env.SECRET_KEY, { expiresIn: '1h' });
        return { status: 'success', token, usertype: result_employee[0].employee_usertype };
    }
}

// ดึงข้อมูลชื่อ Part
export const get_part = async () => {
    const sql = 'select * from parts';
    const [result] = await db.connectdatabase_crew.query(sql);
    return result;
}

// ดึงข้อมูลคำถามทั้งหมด
export const get_evalquestion = async () => {
    const sql = 'select * from evaluation_questions inner join parts on evaluation_questions.part_id = parts.part_id';
    const [result] = await db.connectdatabase_crew.query(sql);
    return result;
}

// ดึงข้อมผูลผู้ประเมินทั้งเมินตามเงื่อนไข
export const get_evaluator = async (usertype, employee_id, status) => {
    let sql = '', parameter = [];
    // กำหนด SQL query ตามเงื่อนไข
    if (usertype === 'admin' || usertype === 'user' || usertype === 'OBE Sup') {
        sql = 'select * from employees where employee_usertype != ? and employee_usertype != ? and (department_id >= ? and department_id <= ?)';
        parameter.push('user', 'GBE Sup', 23, 24);
    } else if (usertype === 'Team Leader') {
        sql = 'select * from employees where employee_usertype = ? or employee_usertype = ? and (department_id >= ? and department_id <= ?)';
        parameter.push('Cabin Leader', 'Cabin Crew', 23, 24);
    } else if (usertype === 'Cabin Leader') {
        sql = 'select * from employees where employee_usertype = ? and (department_id >= ? and department_id <= ?)';
        parameter.push('Cabin Crew', 23, 24);
    }
    if (sql === '') {
        return 'nodata';
    } else {
        const [result] = await db.connectdatabase.query(sql, parameter);
        const processed = await process_evaluations(result, employee_id, usertype);
        return processed;
    }
}

// ฟังก์ชันแยกการจัดการข้อมูลการประเมิน
const process_evaluations = async (crews, supervisor, usertype) => {
    const promises = crews.map(item =>
        process_evaluation_for_crew(item, supervisor, usertype)
    );
    const crewnew = await Promise.all(promises);
    return crewnew;
};


// ฟังก์ชันที่ใช้ในการจัดการข้อมูลการประเมินสำหรับแต่ละ crew
const process_evaluation_for_crew = async (crew, supervisor, usertype) => {
    if (usertype === 'user' || usertype === 'GBE Sup') {
        const sql = 'select * from evaluations where employee_id = ? and evaluation_round = ? order by evaluation_created_at desc';
        const [result] = await db.connectdatabase_crew.query(sql, [crew.employee_id, get_period]);
        crew.status = result.length > 0;
        if (result.length > 0) {
            const row = result[0];
            crew.evaluation_id = row.evaluation_id;
            crew.evaluation_totalscore = row.evaluation_totalscore;
            crew.evaluation_status = row.evaluation_status;
            crew.evaluation_created_at = moment.utc(row.evaluation_created_at).tz('Asia/Bangkok').format('DD/MM/YYYY HH:mm:ss');
        }
    } else {
        const sql = 'select * from evaluations where employee_id = ? and evaluator_id = ? and evaluation_round = ?';
        const [result] = await db.connectdatabase_crew.query(sql, [crew.employee_id, supervisor, get_period]);
        crew.status = result.length > 0;
        if (result.length > 0) {
            crew.evaluation_id = result[0].evaluation_id;
            crew.evaluation_totalscore = result[0].evaluation_totalscore;
            crew.evaluation_status = result[0].evaluation_status;
            crew.evaluation_created_at = moment.utc(result[0].evaluation_created_at).tz('Asia/Bangkok').format('DD/MM/YYYY HH:mm:ss');
        }
    }
    return crew;
}

// ดึงข้อมผูลผู้ประเมินทั้งเมินสำหรับเลือกดูแต่ละคน
export const get_evaluator_person = async (employee_id) => {
    const sql = `
            select e.evaluation_id, e.employee_id, e.evaluator_id, e.evaluation_totalscore, e.evaluation_status,
            round(avg(case when q.part_id = 1 then eg.evaluation_group_score end), 2) as part1,
            round(avg(case when q.part_id = 2 then eg.evaluation_group_score end), 2) as part2,
            round(avg(case when q.part_id = 3 then eg.evaluation_group_score end), 2) as part3,
            round(avg(case when q.part_id = 4 then eg.evaluation_group_score end), 2) as part4
            from evaluations e
            join evaluation_groups eg
            on eg.evaluation_id = e.evaluation_id
            join evaluation_questions q
            on q.evaluation_question_id = eg.evaluation_question_id
            where e.employee_id = ?
            and e.evaluation_id IN (
                select ev.evaluation_id
                from evaluations ev
                where ev.employee_id = ?
                order by ev.evaluation_created_at desc
            )
            and evaluation_round = ?
            group by e.evaluation_id;
        `;
    const [result] = await db.connectdatabase_crew.query(sql, [employee_id, employee_id, get_period]);
    const enriched = await process_crews(result);
    return enriched; // คืนค่าข้อมูล evaluations ที่รวม evaluator แล้ว
};

// ฟังก์ชันประมวลผล evaluations หลายรายการ
const process_crews = (evaluations) => {
    const promises = evaluations.map(evaluation => process_crew_for_evaluation(evaluation));
    return Promise.all(promises);
};

// เพิ่มข้อมูล evaluator เข้าไปในแต่ละ evaluation object
const process_crew_for_evaluation = async (evaluation) => {
    const sql = 'select * from employees where employee_id = ?';
    const [result] = await db.connectdatabase.query(sql, [evaluation.evaluator_id]);
    const evaluator = result[0] || {};
    // Merge evaluator เข้า evaluation ในระดับเดียวกัน (flat)
    const formattedDate = moment.utc(evaluation.evaluation_created_at).tz('Asia/Bangkok').format('DD/MM/YYYY HH:mm:ss');
    const merged = { ...evaluation, ...evaluator, evaluation_created_at: formattedDate };
    return merged;
};

// ดึงข้อมูลการประเมิน
export const get_result_evaluation = async (id) => {
    const sql = 'select * from evaluations where employee_id = ? order by evaluation_created_at desc';
    const [result] = await db.connectdatabase_crew.query(sql, [id]);
    // map สำหรับดึง supervisor ของแต่ละ evaluator_id
    const resultsWithSupervisor = await Promise.all(result.map(async item => {
        const get_infosupervisor = await get_supervisor(item.evaluator_id);
        return {
            ...item,
            evaluation_created_at_date: moment.utc(item.evaluation_created_at).tz('Asia/Bangkok').format('YYYY-MM-DD'),
            evaluation_created_at: moment.utc(item.evaluation_created_at).tz('Asia/Bangkok').format('DD/MM/YYYY HH:mm:ss'),
            employee_nameen: get_infosupervisor[0]?.employee_nameen || '', // ป้องกันกรณี supervisor ว่าง
            employee_position: get_infosupervisor[0]?.employee_position || ''
        };
    }));
    return resultsWithSupervisor;
}

// ดึงข้อมูลการประเมินของครั้งนั้นขึ้นมา
const get_supervisor = async (id) => {
    const sql = 'select * from employees where employee_id = ?';
    const [result] = await db.connectdatabase.query(sql, [id]);
    return result;
}

// ดึงข้อมูลการประเมินสำหรับหัวข้อใหญ่
export const get_result_evaluation_group = async (eval_id) => {
    const sql = 'select * from evaluation_groups where evaluation_id = ?';
    const [result] = await db.connectdatabase_crew.query(sql, [eval_id]);
    const formattedResult = result.reduce((acc, row) => {
        acc[row.evaluation_question_id] = {
            weight: row.evaluation_group_weight,
            score: row.evaluation_group_score,
            comment: row.evaluation_group_comment
        };
        return acc;
    }, {});
    return formattedResult;
}

// ดึงข้อมูลการประเมินสำหรับหัวข้อย่อย
export const get_result_evaluation_item = async (eval_id) => {
    const sql = 'select * from evaluation_items where evaluation_id = ?';
    const [result] = await db.connectdatabase_crew.query(sql, [eval_id]);
    const formattedResult = result.reduce((acc, row) => {
        acc[row.evaluation_question_id] = {
            check: row.evaluation_item_check
        };
        return acc;
    }, {});
    return formattedResult;
}