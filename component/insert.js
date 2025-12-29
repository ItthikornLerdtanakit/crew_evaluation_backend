import db from './connectdatabase.js';

// ตรวจสอบช่วงเดือนและกำหนดค่าให้ตัวแปร period
const now = new Date();
const get_period = `${now.getMonth() + 1 <= 6 ? 1 : 2}-${now.getFullYear()}`;

// บันทึกข้อมูลการประเมิน
export const save_evaluation = async (data) => {
    const { employee, supervisor, evaluation_group, evaluation_item, total, status } = data;
    const insert_eval = 'insert into evaluations (employee_id, evaluator_id, evaluation_totalscore, evaluation_round, evaluation_status) values (?, ?, ?, ?, ?)';
    const [result_eval] = await db.connectdatabase_crew.query(insert_eval, [employee, supervisor, total, get_period, status]);
    if (result_eval.affectedRows === 1) {
        // หลังจาก insert เสร็จแล้ว
        try {
            // เรียกใช้ insert_eval_group และ insert_eval_item โดยรอทั้งสองให้เสร็จ
            const groupResult = await insert_eval_group(evaluation_group, result_eval);
            const itemResult = await insert_eval_item(evaluation_item, result_eval);
            // ตรวจสอบผลลัพธ์จากการ insert ทั้งสอง
            if (groupResult && itemResult) {
                return 'success';
            } else {
                console.error(error);
            }
        } catch (error) {
            console.error(error); // ถ้ามี error ในการ insert group หรือ item
        }
    }
}

// บันทึกข้อมูลลงไปสำหรับหัวข้อ
const insert_eval_group = async (evaluation_group, result_eval) => {
    let values_sql_group = [];
    let values_group = [];
    evaluation_group.map(data => {
        values_sql_group.push(`(?, ?, ?, ?, ?)`); // สร้าง placeholders
        values_group.push(result_eval.insertId, data.questionid, data.weight, data.weight * data.score, data.comment);
    });
    const query = `insert into evaluation_groups (evaluation_id, evaluation_question_id, evaluation_group_weight, evaluation_group_score, evaluation_group_comment) values ${values_sql_group.join(', ')}`;
    const [result_group] = await db.connectdatabase_crew.query(query, values_group);
    return result_group.affectedRows > 0;
};

// บันทึกข้อมูลลงไปสำหรับหัวข้อย่อย
const insert_eval_item = async (evaluation_item, result_eval) => {
    let values_sql_item = [];
    let values_item = [];
    evaluation_item.map(data => {
        values_sql_item.push(`(?, ?, ?)`); // สร้าง placeholders
        values_item.push(result_eval.insertId, data.evaluation_question_id, data.checked);
    });
    const query = `insert into evaluation_items (evaluation_id, evaluation_question_id, evaluation_item_check) values ${values_sql_item.join(', ')}`;
    const [result_item] = await db.connectdatabase_crew.query(query, values_item);
    return result_item.affectedRows > 0;
};