
import React, { useState, useMemo, useCallback, useEffect } from 'react';
import type { ClassData, Teacher, TeacherSubjectGrade, TeacherCalculatedGrade, TeacherSubmission, SchoolSettings, Student } from '../../types.ts';
import { Download, Send, Lock, FileSpreadsheet, FileText } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import * as ReactDOM from 'react-dom/client';
import TeacherGradeSheetPDF from './TeacherGradeSheetPDF.tsx';
import { db } from '../../lib/firebase.ts';

declare const jspdf: any;
declare const html2canvas: any;
declare const XLSX: any;
declare const ExcelJS: any;

interface TeacherGradeSheetProps {
    classData: ClassData;
    teacher: Teacher;
    settings: SchoolSettings;
    isReadOnly?: boolean;
    subjectId?: string; // Passed in read-only mode
}

const DEFAULT_TEACHER_GRADE: TeacherSubjectGrade = {
    firstSemMonth1: null, firstSemMonth2: null, midYear: null, secondSemMonth1: null, secondSemMonth2: null, finalExam: null,
    october: null, november: null, december: null, january: null, february: null, march: null, april: null,
};

const GradeInput: React.FC<{
    value: number | null;
    onChange: (value: number | null) => void;
    onEnterPress: (e: React.KeyboardEvent<HTMLInputElement>) => void;
    isReadOnly?: boolean;
    onAutoAdvance: (input: HTMLInputElement | null) => void;
    studentId: string;
    field: keyof TeacherSubjectGrade;
    schoolGender?: string;
    max: number;
}> = ({ value, onChange, onEnterPress, isReadOnly = false, onAutoAdvance, studentId, field, schoolGender, max }) => {
    
    const valueToString = useCallback((val: number | null): string => {
        if (val === null) return '';
        if (val === -1) return schoolGender === 'بنات' ? 'غائبة' : 'غائب';
        if (val === -2) return schoolGender === 'بنات' ? 'مجازة' : 'مجاز';
        return String(val);
    }, [schoolGender]);

    const [localValue, setLocalValue] = useState(valueToString(value));

    React.useEffect(() => {
        setLocalValue(valueToString(value));
    }, [value, valueToString]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        const inputElement = e.currentTarget;
        setLocalValue(val);

        if (isReadOnly) return;
        
        const numericValue = parseInt(val, 10);
        if (isNaN(numericValue)) {
            return;
        }

        if (numericValue >= 0 && numericValue <= max) {
            const shouldAdvance = String(numericValue).length >= String(max).length && (max < 10 || val !== String(Math.floor(max/10)));

            if (shouldAdvance) {
                onChange(numericValue);
                setTimeout(() => onAutoAdvance(inputElement), 0);
            }
        }
    };
    
    const handleBlur = () => {
        if (isReadOnly) return;
        const trimmedVal = localValue.trim();
        if (trimmedVal === '') {
            onChange(null);
            return;
        }
        if (trimmedVal === 'غ' || trimmedVal === 'غائب' || trimmedVal === 'غائبة') {
            onChange(-1);
            return;
        }
        if (trimmedVal === 'م' || trimmedVal === 'مجاز' || trimmedVal === 'مجازة') {
            onChange(-2);
            return;
        }

        let numericValue = parseInt(trimmedVal, 10);
        if (!isNaN(numericValue)) {
            if (numericValue > max) numericValue = max;
            if (numericValue < 0) numericValue = 0;
            onChange(numericValue);
        } else {
            setLocalValue(valueToString(value));
        }
    };
    
    return (
        <input
            type="text" 
            value={localValue}
            onChange={handleChange}
            onBlur={handleBlur}
            onKeyDown={onEnterPress}
            data-student-id={studentId}
            data-field={field}
            className="w-full h-full text-center bg-transparent border-0 focus:ring-1 focus:ring-inset focus:ring-cyan-500 p-1 outline-none disabled:bg-gray-100"
            disabled={isReadOnly}
        />
    );
};

export default function TeacherGradeSheet({ classData, teacher, settings, isReadOnly = false, subjectId: readOnlySubjectId }: TeacherGradeSheetProps) {
    const [submissions, setSubmissions] = useState<TeacherSubmission[]>([]);
    const [localGrades, setLocalGrades] = useState<Record<string, TeacherSubjectGrade>>({});
    const [exportingType, setExportingType] = useState<'pdf' | 'word' | 'excel' | null>(null);
    const isExporting = exportingType !== null;

    const isPrimary = settings.schoolLevel === 'ابتدائية';
    const isPrimary1_4 = isPrimary && ['الاول ابتدائي', 'الثاني ابتدائي', 'الثالث ابتدائي', 'الرابع ابتدائي'].includes(classData.stage);
    const isPrimary5_6 = isPrimary && ['الخامس ابتدائي', 'السادس ابتدائي'].includes(classData.stage);
    const maxGrade = isPrimary1_4 ? 10 : 100;
    const studentLabel = isPrimary ? 'التلميذ' : 'الطالب';
    const teacherLabel = isPrimary ? 'المعلم' : 'المدرس';

    // Locking Logic
    const isSem1Locked = !!settings.lockSem1Grading;
    const isSem2Locked = !!settings.lockSem2Grading;

    useEffect(() => {
        if (isReadOnly) return;
        const submissionsRef = db.ref('teacher_submissions');
        const callback = (snapshot: any) => {
            const data = snapshot.val();
            setSubmissions(data ? Object.values(data) : []);
        };
        submissionsRef.on('value', callback);
        return () => submissionsRef.off('value', callback);
    }, [isReadOnly]);

    const activeSubject = useMemo(() => {
        if (isReadOnly) {
            return (classData.subjects || []).find(s => s.id === readOnlySubjectId);
        }
        const assignment = (teacher.assignments || []).find(a => a.classId === classData.id);
        return assignment ? (classData.subjects || []).find(s => s.id === assignment.subjectId) : undefined;
    }, [classData, teacher, isReadOnly, readOnlySubjectId]);

    useEffect(() => {
        if (activeSubject) {
            const initialGrades: Record<string, TeacherSubjectGrade> = {};
            (classData.students || []).forEach(student => {
                const existingGrades = student.teacherGrades?.[activeSubject.name] || {};
                initialGrades[student.id] = { ...DEFAULT_TEACHER_GRADE, ...existingGrades };
            });
            setLocalGrades(initialGrades);
        }
    }, [classData.students, activeSubject]);
    
    const sortedStudents = useMemo(() => 
        [...(classData.students || [])].sort((a, b) => {
            const aId = a.examId || '';
            const bId = b.examId || '';
            const numA = parseInt(aId, 10);
            const numB = parseInt(bId, 10);
            if (!isNaN(numA) && !isNaN(numB)) {
                return numA - numB;
            }
            return aId.localeCompare(bId, undefined, { numeric: true });
        }), 
    [classData.students]);

    const isValidGrade = (g: number | null | undefined): g is number => g !== null && g !== undefined && g >= 0;

    const calculateGrades = (grade: TeacherSubjectGrade): TeacherCalculatedGrade => {
        const firstSemAvg = (isValidGrade(grade.firstSemMonth1) && isValidGrade(grade.firstSemMonth2))
            ? Math.round((grade.firstSemMonth1 + grade.firstSemMonth2) / 2)
            : null;

    const secondSemAvg = (isValidGrade(grade.secondSemMonth1) && isValidGrade(grade.secondSemMonth2))
        ? Math.round((grade.secondSemMonth1 + grade.secondSemMonth2) / 2)
        : null;
            
        const annualPursuit = (firstSemAvg !== null && isValidGrade(grade.midYear) && secondSemAvg !== null)
            ? Math.round((firstSemAvg + grade.midYear! + secondSemAvg) / 3)
            : null;
        
        return { firstSemAvg, secondSemAvg, annualPursuit };
    };

    const calculateGradesForPrimary = (grade: TeacherSubjectGrade): TeacherCalculatedGrade => {
        const { october, november, december, january, february, march, april, midYear } = grade;

        let primaryFirstTerm: number | null = null;
        const firstTermMonths = [october, november, december, january].filter(g => g !== null);
        if (firstTermMonths.length > 0) {
            primaryFirstTerm = Math.round(firstTermMonths.reduce((acc, val) => acc + (val as number), 0) / firstTermMonths.length);
        }

        let primarySecondTerm: number | null = null;
        const secondTermMonths = [february, march, april].filter(g => g !== null);
        if (secondTermMonths.length > 0) {
            primarySecondTerm = Math.round(secondTermMonths.reduce((acc, val) => acc + (val as number), 0) / secondTermMonths.length);
        }

        const annualPursuit = (primaryFirstTerm !== null && isValidGrade(midYear) && primarySecondTerm !== null)
            ? Math.round((primaryFirstTerm + midYear! + primarySecondTerm) / 3)
            : null;

        return { firstSemAvg: null, secondSemAvg: null, annualPursuit, primaryFirstTerm, primarySecondTerm };
    };


    const results = useMemo(() => {
        const studentResults: Record<string, TeacherCalculatedGrade> = {};
        sortedStudents.forEach(student => {
            const grade = localGrades[student.id];
            if (grade) {
                 studentResults[student.id] = isPrimary5_6 ? calculateGradesForPrimary(grade) : calculateGrades(grade);
            }
        });
        return studentResults;
    }, [sortedStudents, localGrades, isPrimary5_6]);

    const handleGradeChange = useCallback((studentId: string, field: keyof TeacherSubjectGrade, value: number | null) => {
        // Validation for locks
        if (isSem1Locked && (field === 'firstSemMonth1' || field === 'firstSemMonth2' || field === 'october' || field === 'november' || field === 'december' || field === 'january')) return;
        if (isSem2Locked && (field === 'secondSemMonth1' || field === 'secondSemMonth2' || field === 'february' || field === 'march' || field === 'april')) return;

        // Update local state for immediate UI feedback
        setLocalGrades(prev => ({
            ...prev,
            [studentId]: {
                ...(prev[studentId] || DEFAULT_TEACHER_GRADE),
                [field]: value
            }
        }));

        // Persist to Firebase (this is the auto-save)
        if (!isReadOnly && activeSubject) {
            // Find student index in the original unsorted array to get the correct path
            const studentIndex = (classData.students || []).findIndex(s => s.id === studentId);
            if (studentIndex !== -1) {
                const gradePath = `classes/${classData.id}/students/${studentIndex}/teacherGrades/${activeSubject.name}/${field}`;
                db.ref(gradePath).set(value);
            }
        }
    }, [isReadOnly, activeSubject, classData.id, classData.students, isSem1Locked, isSem2Locked]);

    const handleAutoAdvance = useCallback((currentInput: HTMLInputElement | null) => {
        if (!currentInput?.form) return;
        const { studentId, field } = currentInput.dataset;
        if (!studentId || !field) return;

        const currentStudentIndex = sortedStudents.findIndex(s => s.id === studentId);
        if (currentStudentIndex !== -1 && currentStudentIndex < sortedStudents.length - 1) {
            const nextStudentId = sortedStudents[currentStudentIndex + 1].id;
            const nextInput = currentInput.form.querySelector(`input[data-student-id="${nextStudentId}"][data-field="${field}"]`) as HTMLInputElement;
            if (nextInput) { nextInput.focus(); nextInput.select(); }
        }
    }, [sortedStudents]);

    const handleEnterPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleAutoAdvance(e.currentTarget);
        }
    };
    
     const handleSubmit = () => {
        if (!activeSubject || !teacher.principalId) return;
        if (isSem1Locked || isSem2Locked) {
             const confirmLock = window.confirm("تنبيه: بعض فصول الدرجات مقفلة من قبل الإدارة. هل تريد إرسال السجل كما هو؟");
             if (!confirmLock) return;
        }

        if (window.confirm("هل أنت متأكد من إرسال هذا السجل إلى الإدارة؟ لا يمكن التراجع بعد الإرسال.")) {
            const submission: TeacherSubmission = {
                id: uuidv4(),
                teacherId: teacher.id,
                classId: classData.id,
                subjectId: activeSubject.id,
                submittedAt: new Date().toISOString(),
                grades: localGrades
            };
            db.ref(`teacher_submissions/${submission.id}`).set(submission)
                .then(() => alert("تم إرسال السجل بنجاح!"))
                .catch(err => alert("حدث خطأ أثناء الإرسال."));
        }
    };

    const MAX_ROWS_PER_PAGE = 22;

    const sanitizeFileName = (name: string) =>
        name.replace(/[\\/:*?"<>|]/g, '-').trim();

    const escapeHtml = (value: string | number | null | undefined) =>
        String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');

    const formatGradeValue = (gradeValue: number | null | undefined): string | number => {
        if (gradeValue === null || gradeValue === undefined) return '';
        if (gradeValue === -1) return settings.schoolGender === 'بنات' ? 'غائبة' : 'غائب';
        if (gradeValue === -2) return settings.schoolGender === 'بنات' ? 'مجازة' : 'مجاز';
        return gradeValue;
    };

    const getExportStudents = () => {
        if (!activeSubject) return [];
        return sortedStudents.map(s => ({
            ...s,
            teacherGrades: {
                ...s.teacherGrades,
                [activeSubject.name]: localGrades[s.id] || DEFAULT_TEACHER_GRADE,
            }
        }));
    };

    const getExportPrimaryCalc = (grade: TeacherSubjectGrade) => {
        const firstTermMonths = [grade.october, grade.november, grade.december, grade.january].filter(isValidGrade);
        const primaryFirstTerm = firstTermMonths.length > 0
            ? Math.round(firstTermMonths.reduce((acc, val) => acc + val, 0) / firstTermMonths.length)
            : null;

        const secondTermMonths = [grade.february, grade.march, grade.april].filter(isValidGrade);
        const primarySecondTerm = secondTermMonths.length > 0
            ? Math.round(secondTermMonths.reduce((acc, val) => acc + val, 0) / secondTermMonths.length)
            : null;

        const annualPursuit = (primaryFirstTerm !== null && isValidGrade(grade.midYear) && primarySecondTerm !== null)
            ? Math.round((primaryFirstTerm + grade.midYear + primarySecondTerm) / 3)
            : null;

        return { primaryFirstTerm, primarySecondTerm, annualPursuit };
    };

    const buildChunks = <T,>(items: T[]): T[][] => {
        if (items.length === 0) return [[]];
        const chunks: T[][] = [];
        for (let i = 0; i < items.length; i += MAX_ROWS_PER_PAGE) {
            chunks.push(items.slice(i, i + MAX_ROWS_PER_PAGE));
        }
        return chunks;
    };

    const handleExportPdf = async () => {
        if (!activeSubject) return;
        setExportingType('pdf');

        const tempContainer = document.createElement('div');
        Object.assign(tempContainer.style, {
            position: 'fixed',
            left: '-10000px',
            top: '0',
            width: '794px',
            backgroundColor: '#ffffff',
            zIndex: '-1',
        });
        document.body.appendChild(tempContainer);
        const root = ReactDOM.createRoot(tempContainer);

        const renderComponent = (component: React.ReactElement) => new Promise<void>(resolve => {
            root.render(component);
            setTimeout(resolve, 450);
        });

        const studentsWithLocalGrades = getExportStudents();
        const studentChunks = buildChunks(studentsWithLocalGrades);

        try {
            const { jsPDF } = jspdf;
            const pdf = new jsPDF('p', 'mm', 'a4');

            await document.fonts.ready;

            for (let i = 0; i < studentChunks.length; i++) {
                await renderComponent(
                    <TeacherGradeSheetPDF
                        students={studentChunks[i]}
                        classData={classData}
                        subject={activeSubject}
                        teacherName={teacher.name}
                        settings={settings}
                        pageNumber={i + 1}
                        totalPages={studentChunks.length}
                        startingIndex={i * MAX_ROWS_PER_PAGE}
                        isPrimary1_4={isPrimary1_4}
                        isPrimary5_6={isPrimary5_6}
                        rowsPerPage={MAX_ROWS_PER_PAGE}
                    />
                );
                const pageElement = tempContainer.children[0] as HTMLElement;
                const canvas = await html2canvas(pageElement, {
                    scale: 2,
                    useCORS: true,
                    backgroundColor: '#ffffff',
                    width: 794,
                    height: 1123,
                    windowWidth: 794,
                });
                if (i > 0) pdf.addPage();
                pdf.addImage(
                    canvas.toDataURL('image/png'),
                    'PNG',
                    0,
                    0,
                    pdf.internal.pageSize.getWidth(),
                    pdf.internal.pageSize.getHeight()
                );
            }

            const fileName = sanitizeFileName(`سجل-${activeSubject.name}-${classData.stage}-${classData.section}`);
            pdf.save(`${fileName}.pdf`);
        } catch (error) {
            console.error(error);
            alert("فشل تصدير PDF.");
        } finally {
            root.unmount();
            document.body.removeChild(tempContainer);
            setExportingType(null);
        }
    };

    const handleExportWord = () => {
        if (!activeSubject) return;
        setExportingType('word');

        try {
            const studentsWithLocalGrades = getExportStudents();
            const studentChunks = buildChunks(studentsWithLocalGrades);
            const totalPages = studentChunks.length;
            const rowColors = ['#ffffff', '#f0f9ff', '#fff0f5', '#f0fff0', '#f5f0ff'];

            const buildPageTable = (chunk: Student[], startingIndex: number) => {
                const emptyCount = Math.max(0, MAX_ROWS_PER_PAGE - chunk.length);

                if (isPrimary1_4) {
                    const bodyRows = chunk.map((student, idx) => {
                        const grade = { ...DEFAULT_TEACHER_GRADE, ...(student.teacherGrades?.[activeSubject.name] || {}) };
                        const bg = rowColors[idx % 5];
                        return `<tr style="background:${bg};height:24pt;">
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${startingIndex + idx + 1}</td>
                            <td style="border:1pt solid #000;padding:0 6pt;font-weight:bold;white-space:nowrap;text-align:right;">${escapeHtml(student.name)}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.midYear))}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.finalExam))}</td>
                            <td style="border:1pt solid #000;"></td>
                        </tr>`;
                    }).join('');
                    const emptyRows = Array.from({ length: emptyCount }).map((_, idx) =>
                        `<tr style="height:24pt;">
                            <td style="border:1pt solid #000;text-align:center;">${startingIndex + chunk.length + idx + 1}</td>
                            <td style="border:1pt solid #000;"></td>
                            <td style="border:1pt solid #000;"></td>
                            <td style="border:1pt solid #000;"></td>
                            <td style="border:1pt solid #000;"></td>
                        </tr>`
                    ).join('');
                    return `<table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:10.5pt;">
                        <colgroup>
                            <col style="width:6%;" />
                            <col style="width:48%;" />
                            <col style="width:15%;" />
                            <col style="width:15%;" />
                            <col style="width:16%;" />
                        </colgroup>
                        <thead>
                            <tr style="background:#fef08a;height:30pt;">
                                <th style="border:1pt solid #000;">ت</th>
                                <th style="border:1pt solid #000;">اسم ${escapeHtml(studentLabel)}</th>
                                <th style="border:1pt solid #000;">درجة نصف السنة</th>
                                <th style="border:1pt solid #000;">درجة نهاية السنة</th>
                                <th style="border:1pt solid #000;">الملاحظات</th>
                            </tr>
                        </thead>
                        <tbody>${bodyRows}${emptyRows}</tbody>
                    </table>`;
                }

                if (isPrimary5_6) {
                    const bodyRows = chunk.map((student, idx) => {
                        const grade = { ...DEFAULT_TEACHER_GRADE, ...(student.teacherGrades?.[activeSubject.name] || {}) };
                        const calc = getExportPrimaryCalc(grade);
                        const bg = rowColors[idx % 5];
                        return `<tr style="background:${bg};height:22pt;">
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${startingIndex + idx + 1}</td>
                            <td style="border:1pt solid #000;padding:0 5pt;font-weight:bold;white-space:nowrap;text-align:right;font-size:9.5pt;">${escapeHtml(student.name)}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.october))}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.november))}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.december))}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.january))}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;background:#fef9c3;">${escapeHtml(calc.primaryFirstTerm)}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.midYear))}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.february))}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.march))}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.april))}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;background:#fef9c3;">${escapeHtml(calc.primarySecondTerm)}</td>
                            <td style="border:1pt solid #000;text-align:center;font-weight:bold;background:#fed7aa;color:#dc2626;">${escapeHtml(calc.annualPursuit)}</td>
                        </tr>`;
                    }).join('');
                    const emptyRows = Array.from({ length: emptyCount }).map((_, idx) =>
                        `<tr style="height:22pt;">
                            <td style="border:1pt solid #000;text-align:center;">${startingIndex + chunk.length + idx + 1}</td>
                            ${Array.from({ length: 12 }).map(() => `<td style="border:1pt solid #000;"></td>`).join('')}
                        </tr>`
                    ).join('');
                    return `<table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:9pt;">
                        <colgroup>
                            <col style="width:4.5%;" />
                            <col style="width:30%;" />
                            ${Array.from({ length: 11 }).map(() => `<col style="width:5.95%;" />`).join('')}
                        </colgroup>
                        <thead>
                            <tr style="background:#fef08a;height:28pt;">
                                <th rowspan="2" style="border:1pt solid #000;">ت</th>
                                <th rowspan="2" style="border:1pt solid #000;">اسم ${escapeHtml(studentLabel)}</th>
                                <th colspan="4" style="border:1pt solid #000;background:#a5f3fc;">الفصل الأول</th>
                                <th rowspan="2" style="border:1pt solid #000;background:#fed7aa;font-size:8pt;">معدل<br/>الفصل<br/>الأول</th>
                                <th rowspan="2" style="border:1pt solid #000;background:#fbcfe8;font-size:8pt;">نصف<br/>السنة</th>
                                <th colspan="3" style="border:1pt solid #000;background:#a7f3d0;">الفصل الثاني</th>
                                <th rowspan="2" style="border:1pt solid #000;background:#fed7aa;font-size:8pt;">معدل<br/>الفصل<br/>الثاني</th>
                                <th rowspan="2" style="border:1pt solid #000;background:#fca5a5;font-size:8pt;">السعي<br/>السنوي</th>
                            </tr>
                            <tr style="height:34pt;font-size:7.5pt;">
                                <th style="border:1pt solid #000;background:#a5f3fc;">تشرين الأول</th>
                                <th style="border:1pt solid #000;background:#a5f3fc;">تشرين الثاني</th>
                                <th style="border:1pt solid #000;background:#a5f3fc;">كانون الأول</th>
                                <th style="border:1pt solid #000;background:#a5f3fc;">كانون الثاني</th>
                                <th style="border:1pt solid #000;background:#a7f3d0;">شباط</th>
                                <th style="border:1pt solid #000;background:#a7f3d0;">آذار</th>
                                <th style="border:1pt solid #000;background:#a7f3d0;">نيسان</th>
                            </tr>
                        </thead>
                        <tbody>${bodyRows}${emptyRows}</tbody>
                    </table>`;
                }

                // Default (Intermediate / Secondary)
                const bodyRows = chunk.map((student, idx) => {
                    const grade = { ...DEFAULT_TEACHER_GRADE, ...(student.teacherGrades?.[activeSubject.name] || {}) };
                    const calc = calculateGrades(grade);
                    const bg = rowColors[idx % 5];
                    return `<tr style="background:${bg};height:23pt;">
                        <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${startingIndex + idx + 1}</td>
                        <td style="border:1pt solid #000;padding:0 6pt;font-weight:bold;white-space:nowrap;text-align:right;font-size:10pt;">${escapeHtml(student.name)}</td>
                        <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.firstSemMonth1))}</td>
                        <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.firstSemMonth2))}</td>
                        <td style="border:1pt solid #000;text-align:center;font-weight:bold;background:#fef9c3;">${escapeHtml(calc.firstSemAvg)}</td>
                        <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.midYear))}</td>
                        <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.secondSemMonth1))}</td>
                        <td style="border:1pt solid #000;text-align:center;font-weight:bold;">${escapeHtml(formatGradeValue(grade.secondSemMonth2))}</td>
                        <td style="border:1pt solid #000;text-align:center;font-weight:bold;background:#fef9c3;">${escapeHtml(calc.secondSemAvg)}</td>
                        <td style="border:1pt solid #000;text-align:center;font-weight:bold;background:#fed7aa;color:#dc2626;font-size:10.5pt;">${escapeHtml(calc.annualPursuit)}</td>
                    </tr>`;
                }).join('');
                const emptyRows = Array.from({ length: emptyCount }).map((_, idx) =>
                    `<tr style="height:23pt;">
                        <td style="border:1pt solid #000;text-align:center;">${startingIndex + chunk.length + idx + 1}</td>
                        ${Array.from({ length: 9 }).map(() => `<td style="border:1pt solid #000;"></td>`).join('')}
                    </tr>`
                ).join('');
                return `<table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:9.5pt;">
                    <colgroup>
                        <col style="width:4.8%;" />
                        <col style="width:37.2%;" />
                        <col style="width:7.2%;" />
                        <col style="width:7.2%;" />
                        <col style="width:7.5%;" />
                        <col style="width:7.2%;" />
                        <col style="width:7.2%;" />
                        <col style="width:7.2%;" />
                        <col style="width:7.5%;" />
                        <col style="width:7%;" />
                    </colgroup>
                    <thead>
                        <tr style="background:#fef08a;height:26pt;">
                            <th rowspan="2" style="border:1pt solid #000;font-size:10pt;">ت</th>
                            <th rowspan="2" style="border:1pt solid #000;font-size:11pt;">اسم ${escapeHtml(studentLabel)}</th>
                            <th colspan="2" style="border:1pt solid #000;background:#bae6fd;">الفصل الاول</th>
                            <th rowspan="2" style="border:1pt solid #000;background:#fdba74;font-size:8.5pt;">معدل<br/>الفصل<br/>الاول</th>
                            <th rowspan="2" style="border:1pt solid #000;background:#fdba74;font-size:8.5pt;">نصف<br/>السنة</th>
                            <th colspan="2" style="border:1pt solid #000;background:#bbf7d0;">الفصل الثاني</th>
                            <th rowspan="2" style="border:1pt solid #000;background:#fdba74;font-size:8.5pt;">معدل<br/>الفصل<br/>الثاني</th>
                            <th rowspan="2" style="border:1pt solid #000;background:#fdba74;font-size:8.5pt;">السعي<br/>السنوي</th>
                        </tr>
                        <tr style="height:32pt;font-size:8.5pt;">
                            <th style="border:1pt solid #000;background:#bae6fd;">الشهر<br/>الاول</th>
                            <th style="border:1pt solid #000;background:#bae6fd;">الشهر<br/>الثاني</th>
                            <th style="border:1pt solid #000;background:#bbf7d0;">الشهر<br/>الاول</th>
                            <th style="border:1pt solid #000;background:#bbf7d0;">الشهر<br/>الثاني</th>
                        </tr>
                    </thead>
                    <tbody>${bodyRows}${emptyRows}</tbody>
                </table>`;
            };

            const pagesHtml = studentChunks.map((chunk, i) => {
                const isLastPage = i === totalPages - 1;
                return `<div style="${!isLastPage ? 'page-break-after:always;' : ''}margin-bottom:8pt;">
                    <table style="width:100%;border:0;margin-bottom:6pt;">
                        <tr>
                            <td style="text-align:right;font-weight:bold;font-size:11pt;border:0;white-space:nowrap;">
                                المادة: ${escapeHtml(activeSubject.name)} | ${escapeHtml(teacherLabel)}: ${escapeHtml(teacher.name)}
                            </td>
                            <td style="text-align:left;font-weight:bold;font-size:11pt;border:0;white-space:nowrap;">
                                العام الدراسي: ${escapeHtml(settings.academicYear)}
                            </td>
                        </tr>
                    </table>
                    <h2 style="text-align:center;font-size:16pt;font-weight:bold;margin:4pt 0 10pt 0;">
                        سجل درجات: ${escapeHtml(classData.stage)} - ${escapeHtml(classData.section)}
                    </h2>
                    ${buildPageTable(chunk, i * MAX_ROWS_PER_PAGE)}
                    <table style="width:100%;border:0;margin-top:16pt;">
                        <tr>
                            <td style="text-align:right;font-weight:bold;font-size:11pt;border:0;">
                                توقيع ${escapeHtml(teacherLabel)} المادة / ..............................
                            </td>
                            <td style="text-align:left;font-weight:bold;font-size:11pt;border:0;">
                                توقيع مدير المدرسة / ..............................
                            </td>
                        </tr>
                    </table>
                    <p style="text-align:center;font-size:9pt;font-weight:bold;margin:6pt 0 0 0;">
                        صفحة ${i + 1} من ${totalPages}
                    </p>
                </div>`;
            }).join('');

            const wordHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" dir="rtl" lang="ar">
                <head>
                    <meta charset="utf-8" />
                    <title>${escapeHtml(`سجل-${activeSubject.name}-${classData.stage}-${classData.section}`)}</title>
                    <style>
                        @page WordSection1 {
                            size: A4 portrait;
                            margin: 0.9cm 0.8cm 0.9cm 0.8cm;
                            mso-page-orientation: portrait;
                        }
                        div.WordSection1 { page: WordSection1; }
                        body {
                            direction: rtl;
                            font-family: 'Cairo', 'Arial', sans-serif;
                            color: #000000;
                            margin: 0;
                            padding: 0;
                        }
                        table { mso-table-lspace: 0pt; mso-table-rspace: 0pt; direction: rtl; }
                        th, td { font-family: 'Cairo', 'Arial', sans-serif; vertical-align: middle; }
                    </style>
                </head>
                <body>
                    <div class="WordSection1">${pagesHtml}</div>
                </body>
            </html>`;

            const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const fileName = sanitizeFileName(`سجل-${activeSubject.name}-${classData.stage}-${classData.section}`);
            a.href = url;
            a.download = `${fileName}.doc`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (error) {
            console.error(error);
            alert("فشل تصدير ملف Word.");
        } finally {
            setExportingType(null);
        }
    };

    const handleExportExcel = async () => {
        if (!activeSubject) return;
        if (typeof ExcelJS === 'undefined') {
            alert("مكتبة Excel غير محملة حالياً. يرجى تحديث الصفحة والمحاولة مرة أخرى.");
            return;
        }
        setExportingType('excel');

        try {
            const workbook = new ExcelJS.Workbook();
            workbook.creator = teacher.name || 'Teacher';
            const sheetName = sanitizeFileName(`${activeSubject.name}-${classData.section}`).slice(0, 31) || 'سجل الدرجات';
            const ws = workbook.addWorksheet(sheetName, {
                views: [{ rightToLeft: true, showGridLines: true }],
                pageSetup: {
                    paperSize: 9,
                    orientation: 'portrait',
                    fitToPage: true,
                    fitToWidth: 1,
                    fitToHeight: 0,
                    horizontalCentered: true,
                    margins: { left: 0.25, right: 0.25, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 },
                },
            });

            const thinBorder = {
                top: { style: 'thin', color: { argb: 'FF000000' } },
                left: { style: 'thin', color: { argb: 'FF000000' } },
                bottom: { style: 'thin', color: { argb: 'FF000000' } },
                right: { style: 'thin', color: { argb: 'FF000000' } },
            };

            const fill = (argb: string) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
            const rowArgbColors = ['FFFFFFFF', 'FFF0F9FF', 'FFFFF0F5', 'FFF0FFF0', 'FFF5F0FF'];

            const totalCols = isPrimary1_4 ? 5 : isPrimary5_6 ? 13 : 10;
            const splitCol = Math.ceil(totalCols / 2);

            if (isPrimary1_4) {
                ws.columns = [
                    { width: 6 },
                    { width: 42 },
                    { width: 16 },
                    { width: 16 },
                    { width: 18 },
                ];
            } else if (isPrimary5_6) {
                ws.columns = [
                    { width: 5.5 },
                    { width: 34 },
                    ...Array.from({ length: 11 }).map(() => ({ width: 9 })),
                ];
            } else {
                ws.columns = [
                    { width: 5.5 },
                    { width: 38 },
                    { width: 9.5 },
                    { width: 9.5 },
                    { width: 9.5 },
                    { width: 9.5 },
                    { width: 9.5 },
                    { width: 9.5 },
                    { width: 9.5 },
                    { width: 9.5 },
                ];
            }

            // Title Rows
            ws.mergeCells(1, 1, 1, splitCol);
            const metaRight = ws.getCell(1, 1);
            metaRight.value = `المادة: ${activeSubject.name} | ${teacherLabel}: ${teacher.name}`;
            metaRight.font = { name: 'Cairo', size: 11, bold: true };
            metaRight.alignment = { horizontal: 'right', vertical: 'middle' };

            ws.mergeCells(1, splitCol + 1, 1, totalCols);
            const metaLeft = ws.getCell(1, splitCol + 1);
            metaLeft.value = `العام الدراسي: ${settings.academicYear}`;
            metaLeft.font = { name: 'Cairo', size: 11, bold: true };
            metaLeft.alignment = { horizontal: 'left', vertical: 'middle' };
            ws.getRow(1).height = 24;

            ws.mergeCells(2, 1, 2, totalCols);
            const titleCell = ws.getCell(2, 1);
            titleCell.value = `سجل درجات: ${classData.stage} - ${classData.section}`;
            titleCell.font = { name: 'Cairo', size: 15, bold: true };
            titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
            ws.getRow(2).height = 30;
            ws.getRow(3).height = 8;

            const styleHeaderCell = (
                cell: any,
                text: string,
                bgArgb: string,
                opts?: { vertical?: boolean; size?: number }
            ) => {
                cell.value = text;
                cell.fill = fill(bgArgb);
                cell.border = thinBorder;
                cell.font = { name: 'Cairo', size: opts?.size ?? 10.5, bold: true, color: { argb: 'FF000000' } };
                cell.alignment = {
                    horizontal: 'center',
                    vertical: 'middle',
                    wrapText: true,
                    ...(opts?.vertical ? { textRotation: 90 } : {}),
                };
            };

            let dataStartRow = 6;
            if (isPrimary1_4) {
                const headers = ['ت', `اسم ${studentLabel}`, 'درجة نصف السنة', 'درجة نهاية السنة', 'الملاحظات'];
                ws.getRow(4).height = 34;
                headers.forEach((h, i) => styleHeaderCell(ws.getCell(4, i + 1), h, 'FFFEF08A', { size: 11 }));
                dataStartRow = 5;
                ws.pageSetup.printTitlesRow = '4:4';
            } else if (isPrimary5_6) {
                ws.getRow(4).height = 32;
                ws.getRow(5).height = 58;
                ws.mergeCells(4, 1, 5, 1);
                styleHeaderCell(ws.getCell(4, 1), 'ت', 'FFFEF08A');
                ws.mergeCells(4, 2, 5, 2);
                styleHeaderCell(ws.getCell(4, 2), `اسم ${studentLabel}`, 'FFFEF08A', { size: 11.5 });
                ws.mergeCells(4, 3, 4, 6);
                styleHeaderCell(ws.getCell(4, 3), 'الفصل الأول', 'FFA5F3FC');
                ws.mergeCells(4, 7, 5, 7);
                styleHeaderCell(ws.getCell(4, 7), 'معدل الفصل الأول', 'FFFED7AA', { vertical: true, size: 9.5 });
                ws.mergeCells(4, 8, 5, 8);
                styleHeaderCell(ws.getCell(4, 8), 'نصف السنة', 'FFFBCFE8', { vertical: true, size: 9.5 });
                ws.mergeCells(4, 9, 4, 11);
                styleHeaderCell(ws.getCell(4, 9), 'الفصل الثاني', 'FFA7F3D0');
                ws.mergeCells(4, 12, 5, 12);
                styleHeaderCell(ws.getCell(4, 12), 'معدل الفصل الثاني', 'FFFED7AA', { vertical: true, size: 9.5 });
                ws.mergeCells(4, 13, 5, 13);
                styleHeaderCell(ws.getCell(4, 13), 'السعي السنوي', 'FFFCA5A5', { vertical: true, size: 9.5 });

                ['تشرين الأول', 'تشرين الثاني', 'كانون الأول', 'كانون الثاني'].forEach((m, i) =>
                    styleHeaderCell(ws.getCell(5, 3 + i), m, 'FFA5F3FC', { size: 9 })
                );
                ['شباط', 'آذار', 'نيسان'].forEach((m, i) =>
                    styleHeaderCell(ws.getCell(5, 9 + i), m, 'FFA7F3D0', { size: 9 })
                );
                dataStartRow = 6;
                ws.pageSetup.printTitlesRow = '4:5';
            } else {
                ws.getRow(4).height = 34;
                ws.getRow(5).height = 60;
                ws.mergeCells(4, 1, 5, 1);
                styleHeaderCell(ws.getCell(4, 1), 'ت', 'FFFEF08A', { size: 11 });
                ws.mergeCells(4, 2, 5, 2);
                styleHeaderCell(ws.getCell(4, 2), `اسم ${studentLabel}`, 'FFFEF08A', { size: 12 });
                ws.mergeCells(4, 3, 4, 4);
                styleHeaderCell(ws.getCell(4, 3), 'الفصل الاول', 'FFBAE6FD');
                ws.mergeCells(4, 5, 5, 5);
                styleHeaderCell(ws.getCell(4, 5), 'معدل الفصل الاول', 'FFFDBA74', { vertical: true, size: 10 });
                ws.mergeCells(4, 6, 5, 6);
                styleHeaderCell(ws.getCell(4, 6), 'نصف السنة', 'FFFDBA74', { vertical: true, size: 10 });
                ws.mergeCells(4, 7, 4, 8);
                styleHeaderCell(ws.getCell(4, 7), 'الفصل الثاني', 'FFBBF7D0');
                ws.mergeCells(4, 9, 5, 9);
                styleHeaderCell(ws.getCell(4, 9), 'معدل الفصل الثاني', 'FFFDBA74', { vertical: true, size: 10 });
                ws.mergeCells(4, 10, 5, 10);
                styleHeaderCell(ws.getCell(4, 10), 'السعي السنوي', 'FFFDBA74', { vertical: true, size: 10 });

                styleHeaderCell(ws.getCell(5, 3), 'الشهر الاول', 'FFBAE6FD', { size: 9.5 });
                styleHeaderCell(ws.getCell(5, 4), 'الشهر الثاني', 'FFBAE6FD', { size: 9.5 });
                styleHeaderCell(ws.getCell(5, 7), 'الشهر الاول', 'FFBBF7D0', { size: 9.5 });
                styleHeaderCell(ws.getCell(5, 8), 'الشهر الثاني', 'FFBBF7D0', { size: 9.5 });
                dataStartRow = 6;
                ws.pageSetup.printTitlesRow = '4:5';
            }

            // Ensure borders across merged header cells
            for (let r = 4; r < dataStartRow; r++) {
                for (let c = 1; c <= totalCols; c++) {
                    ws.getCell(r, c).border = thinBorder;
                }
            }

            const studentsWithLocalGrades = getExportStudents();
            const totalRowsToRender = Math.max(
                MAX_ROWS_PER_PAGE,
                Math.ceil(studentsWithLocalGrades.length / MAX_ROWS_PER_PAGE) * MAX_ROWS_PER_PAGE
            );

            for (let idx = 0; idx < totalRowsToRender; idx++) {
                const rowNum = dataStartRow + idx;
                const row = ws.getRow(rowNum);
                row.height = 22;
                const student = studentsWithLocalGrades[idx];
                const bg = student ? rowArgbColors[idx % 5] : 'FFFFFFFF';

                let values: (string | number)[] = [];
                if (student) {
                    const grade = { ...DEFAULT_TEACHER_GRADE, ...(student.teacherGrades?.[activeSubject.name] || {}) };
                    if (isPrimary1_4) {
                        values = [idx + 1, student.name, formatGradeValue(grade.midYear), formatGradeValue(grade.finalExam), ''];
                    } else if (isPrimary5_6) {
                        const calc = getExportPrimaryCalc(grade);
                        values = [
                            idx + 1,
                            student.name,
                            formatGradeValue(grade.october),
                            formatGradeValue(grade.november),
                            formatGradeValue(grade.december),
                            formatGradeValue(grade.january),
                            calc.primaryFirstTerm ?? '',
                            formatGradeValue(grade.midYear),
                            formatGradeValue(grade.february),
                            formatGradeValue(grade.march),
                            formatGradeValue(grade.april),
                            calc.primarySecondTerm ?? '',
                            calc.annualPursuit ?? '',
                        ];
                    } else {
                        const calc = calculateGrades(grade);
                        values = [
                            idx + 1,
                            student.name,
                            formatGradeValue(grade.firstSemMonth1),
                            formatGradeValue(grade.firstSemMonth2),
                            calc.firstSemAvg ?? '',
                            formatGradeValue(grade.midYear),
                            formatGradeValue(grade.secondSemMonth1),
                            formatGradeValue(grade.secondSemMonth2),
                            calc.secondSemAvg ?? '',
                            calc.annualPursuit ?? '',
                        ];
                    }
                } else {
                    values = [idx + 1, ...Array.from({ length: totalCols - 1 }).map(() => '')];
                }

                values.forEach((val, colIdx) => {
                    const c = colIdx + 1;
                    const cell = row.getCell(c);
                    cell.value = val;
                    cell.border = thinBorder;
                    cell.fill = fill(bg);

                    const isAvgCol = (!isPrimary1_4 && !isPrimary5_6 && (c === 5 || c === 9)) ||
                        (isPrimary5_6 && (c === 7 || c === 12));
                    const isAnnualCol = (!isPrimary1_4 && !isPrimary5_6 && c === 10) ||
                        (isPrimary5_6 && c === 13);

                    if (student && isAvgCol) cell.fill = fill('FFFEF9C3');
                    if (student && isAnnualCol) cell.fill = fill('FFFED7AA');

                    cell.font = {
                        name: 'Cairo',
                        size: isAnnualCol ? 11.5 : 10.5,
                        bold: c === 1 || c === 2 || isAvgCol || isAnnualCol || typeof val === 'number' || Boolean(val),
                        color: { argb: isAnnualCol ? 'FFDC2626' : 'FF000000' },
                    };
                    cell.alignment = {
                        horizontal: c === 2 ? 'right' : 'center',
                        vertical: 'middle',
                        wrapText: false,
                        ...(c === 2 ? { indent: 1 } : {}),
                    };
                });

                // Clean horizontal page breaks matching PDF pagination
                if ((idx + 1) % MAX_ROWS_PER_PAGE === 0 && idx + 1 < totalRowsToRender) {
                    row.addPageBreak();
                }
            }

            // Footer Signatures
            const footerRow = dataStartRow + totalRowsToRender + 1;
            ws.getRow(footerRow - 1).height = 12;
            ws.mergeCells(footerRow, 1, footerRow, splitCol);
            const sigTeacher = ws.getCell(footerRow, 1);
            sigTeacher.value = `توقيع ${teacherLabel} المادة / ..............................`;
            sigTeacher.font = { name: 'Cairo', size: 11, bold: true };
            sigTeacher.alignment = { horizontal: 'right', vertical: 'middle' };

            ws.mergeCells(footerRow, splitCol + 1, footerRow, totalCols);
            const sigPrincipal = ws.getCell(footerRow, splitCol + 1);
            sigPrincipal.value = 'توقيع مدير المدرسة / ..............................';
            sigPrincipal.font = { name: 'Cairo', size: 11, bold: true };
            sigPrincipal.alignment = { horizontal: 'left', vertical: 'middle' };
            ws.getRow(footerRow).height = 28;

            const buffer = await workbook.xlsx.writeBuffer();
            const blob = new Blob([buffer], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const fileName = sanitizeFileName(`سجل-${activeSubject.name}-${classData.stage}-${classData.section}`);
            a.href = url;
            a.download = `${fileName}.xlsx`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (error) {
            console.error(error);
            alert("فشل تصدير ملف Excel.");
        } finally {
            setExportingType(null);
        }
    };

    if (!activeSubject) {
        return <div className="p-4 text-center">لم يتم تعيين مادة لهذا الصف.</div>;
    }
    
    const lastSubmissionDate = submissions
        .filter(s => s.classId === classData.id && s.subjectId === activeSubject.id)
        .sort((a,b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
        [0]?.submittedAt;
        
    return (
        <div className="bg-white p-4 sm:p-6 rounded-xl shadow-lg">
            {(isSem1Locked || isSem2Locked) && !isReadOnly && (
                <div className="mb-6 p-4 bg-red-100 border-r-4 border-red-500 rounded-md flex items-center gap-3">
                    <Lock className="text-red-600 shrink-0" size={24} />
                    <div>
                        <p className="font-bold text-red-800 text-lg">تنبيه إيقاف تعديل الدرجات</p>
                        <p className="text-red-700">
                            لقد أوقفت الإدارة صلاحية تعديل درجات 
                            {isSem1Locked && isSem2Locked ? " الفصليين الأول والثاني " : (isSem1Locked ? " الفصل الدراسي الأول " : " الفصل الدراسي الثاني ")} 
                            يرجى مراجعة مدير المدرسة في حال وجود خطأ أو حاجة للتعديل.
                        </p>
                    </div>
                </div>
            )}

            <div className="flex flex-col sm:flex-row justify-between items-start mb-4">
                <div>
                    <h2 className="text-2xl sm:text-3xl font-bold text-gray-800">
                        سجل درجات: {classData.stage} - {classData.section}
                    </h2>
                    <p className="text-lg font-semibold text-cyan-700 mt-1">المادة: {activeSubject.name}</p>
                </div>
                <div className="flex flex-wrap gap-2 mt-2 sm:mt-0">
                    <button 
                        onClick={handleExportPdf}
                        disabled={isExporting}
                        className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
                    >
                        <Download size={20} />
                        <span>{exportingType === 'pdf' ? 'جاري التصدير...' : 'تصدير PDF'}</span>
                    </button>
                    <button 
                        onClick={handleExportWord}
                        disabled={isExporting}
                        className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white font-semibold rounded-lg hover:bg-indigo-700 disabled:bg-gray-400"
                    >
                        <FileText size={20} />
                        <span>{exportingType === 'word' ? 'جاري التصدير...' : 'تصدير Word'}</span>
                    </button>
                    <button 
                        onClick={handleExportExcel}
                        disabled={isExporting}
                        className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-700 disabled:bg-gray-400"
                    >
                        <FileSpreadsheet size={20} />
                        <span>{exportingType === 'excel' ? 'جاري التصدير...' : 'تصدير Excel'}</span>
                    </button>
                    {!isReadOnly && (
                        <button 
                            onClick={handleSubmit} 
                            disabled={isSem1Locked && isSem2Locked}
                            className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white font-semibold rounded-lg hover:bg-green-700 disabled:bg-gray-400"
                        >
                            <Send size={20} />
                            <span>إرسال للإدارة</span>
                        </button>
                    )}
                </div>
            </div>
             {lastSubmissionDate && !isReadOnly && (
                <div className="mb-4 p-3 bg-blue-50 border-l-4 border-blue-400 text-blue-800 rounded-md">
                    <p>
                        <b>آخر إرسال:</b> {new Date(lastSubmissionDate).toLocaleString('ar-EG')}
                    </p>
                </div>
            )}
            
            <div className="overflow-x-auto">
                <form>
                    {isPrimary1_4 ? (
                         <table className="min-w-full border-collapse border border-gray-400 text-sm">
                            <thead className="bg-gray-200 text-gray-700 font-bold sticky top-0 z-10">
                                <tr>
                                    <th className="border border-gray-300 p-2 w-12">ت</th>
                                    <th className="border border-gray-300 p-2 min-w-[250px]">اسم {studentLabel}</th>
                                    <th className="border border-gray-300 p-2">نصف السنة</th>
                                    <th className="border border-gray-300 p-2">نهاية السنة</th>
                                </tr>
                            </thead>
                             <tbody>
                                {sortedStudents.map((student, studentIndex) => {
                                    const grade = localGrades[student.id] || DEFAULT_TEACHER_GRADE;
                                    return (
                                        <tr key={student.id} className="hover:bg-cyan-50 h-10">
                                            <td className="border border-gray-300 text-center">{studentIndex + 1}</td>
                                            <td className="border border-gray-300 px-3 py-2 font-semibold whitespace-nowrap">{student.name}</td>
                                            <td className="border border-gray-300 p-0">
                                                <GradeInput value={grade.midYear} onChange={val => handleGradeChange(student.id, 'midYear', val)} onEnterPress={handleEnterPress} isReadOnly={isReadOnly} onAutoAdvance={handleAutoAdvance} studentId={student.id} field='midYear' max={maxGrade} schoolGender={settings.schoolGender}/>
                                            </td>
                                            <td className="border border-gray-300 p-0">
                                                <GradeInput value={grade.finalExam} onChange={val => handleGradeChange(student.id, 'finalExam', val)} onEnterPress={handleEnterPress} isReadOnly={isReadOnly || isSem2Locked} onAutoAdvance={handleAutoAdvance} studentId={student.id} field='finalExam' max={maxGrade} schoolGender={settings.schoolGender}/>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    ) : isPrimary5_6 ? (
                         <table className="min-w-full border-collapse border border-gray-400 text-sm">
                             <thead className="bg-gray-200 text-gray-700 font-bold sticky top-0 z-10">
                                <tr>
                                    <th rowSpan={2} className="border border-gray-300 p-2 w-12">ت</th>
                                    <th rowSpan={2} className="border border-gray-300 p-2 min-w-[180px]">اسم {studentLabel}</th>
                                    <th colSpan={4} className="border-b border-gray-300 p-2">الفصل الأول</th>
                                    <th rowSpan={2} className="border border-gray-300 p-2">معدل الفصل الأول</th>
                                    <th rowSpan={2} className="border border-gray-300 p-2">نصف السنة</th>
                                    <th colSpan={3} className="border-b border-gray-300 p-2">الفصل الثاني</th>
                                    <th rowSpan={2} className="border border-gray-300 p-2">معدل الفصل الثاني</th>
                                    <th rowSpan={2} className="border border-gray-300 p-2 text-red-600">السعي السنوي</th>
                                </tr>
                                <tr>
                                    <th className="border border-gray-300 p-2">تشرين الأول</th>
                                    <th className="border border-gray-300 p-2">تشرين الثاني</th>
                                    <th className="border border-gray-300 p-2">كانون الأول</th>
                                    <th className="border border-gray-300 p-2">كانون الثاني</th>
                                    <th className="border border-gray-300 p-2">شباط</th>
                                    <th className="border border-gray-300 p-2">آذار</th>
                                    <th className="border border-gray-300 p-2">نيسان</th>
                                </tr>
                            </thead>
                             <tbody>
                                {sortedStudents.map((student, studentIndex) => {
                                    const grade = localGrades[student.id] || DEFAULT_TEACHER_GRADE;
                                    const calculated = results[student.id];
                                    return (
                                        <tr key={student.id} className="hover:bg-cyan-50 h-10">
                                            <td className="border border-gray-300 text-center">{studentIndex + 1}</td>
                                            <td className="border border-gray-300 px-3 py-2 font-semibold whitespace-nowrap">{student.name}</td>
                                            {['october', 'november', 'december', 'january'].map(month => (
                                                <td key={month} className="border border-gray-300 p-0">
                                                    <GradeInput value={grade[month as keyof TeacherSubjectGrade] as number | null} onChange={val => handleGradeChange(student.id, month as keyof TeacherSubjectGrade, val)} onEnterPress={handleEnterPress} isReadOnly={isReadOnly || isSem1Locked} onAutoAdvance={handleAutoAdvance} studentId={student.id} field={month as keyof TeacherSubjectGrade} max={maxGrade} schoolGender={settings.schoolGender}/>
                                                </td>
                                            ))}
                                            <td className="border border-gray-300 text-center font-semibold bg-gray-100">{calculated?.primaryFirstTerm ?? ''}</td>
                                            <td className="border border-gray-300 p-0"><GradeInput value={grade.midYear} onChange={val => handleGradeChange(student.id, 'midYear', val)} onEnterPress={handleEnterPress} isReadOnly={isReadOnly} onAutoAdvance={handleAutoAdvance} studentId={student.id} field='midYear' max={maxGrade} schoolGender={settings.schoolGender}/></td>
                                            {['february', 'march', 'april'].map(month => (
                                                <td key={month} className="border border-gray-300 p-0">
                                                    <GradeInput value={grade[month as keyof TeacherSubjectGrade] as number | null} onChange={val => handleGradeChange(student.id, month as keyof TeacherSubjectGrade, val)} onEnterPress={handleEnterPress} isReadOnly={isReadOnly || isSem2Locked} onAutoAdvance={handleAutoAdvance} studentId={student.id} field={month as keyof TeacherSubjectGrade} max={maxGrade} schoolGender={settings.schoolGender}/>
                                                </td>
                                            ))}
                                            <td className="border border-gray-300 text-center font-semibold bg-gray-100">{calculated?.primarySecondTerm ?? ''}</td>
                                            <td className="border border-gray-300 text-center font-bold bg-yellow-100 text-red-600">{calculated?.annualPursuit ?? ''}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                         </table>
                    ) : (
                        <table className="min-w-full border-collapse border border-gray-400 text-sm">
                            <thead className="bg-gray-200 text-gray-700 font-bold sticky top-0 z-10">
                                <tr>
                                    <th rowSpan={2} className="border border-gray-300 p-2 w-12">ت</th>
                                    <th rowSpan={2} className="border border-gray-300 p-2 min-w-[180px]">اسم {studentLabel}</th>
                                    <th colSpan={2} className="border-b border-gray-300 p-2">الفصل الاول</th>
                                    <th rowSpan={2} className="border border-gray-300 p-2">معدل الفصل الاول</th>
                                    <th rowSpan={2} className="border border-gray-300 p-2">نصف السنة</th>
                                    <th colSpan={2} className="border-b border-gray-300 p-2">الفصل الثاني</th>
                                    <th rowSpan={2} className="border border-gray-300 p-2">معدل الفصل الثاني</th>
                                    <th rowSpan={2} className="border border-gray-300 p-2 text-red-600">السعي السنوي</th>
                                </tr>
                                <tr>
                                    <th className="border border-gray-300 p-2">الشهر الاول</th>
                                    <th className="border border-gray-300 p-2">الشهر الثاني</th>
                                    <th className="border border-gray-300 p-2">الشهر الاول</th>
                                    <th className="border border-gray-300 p-2">الشهر الثاني</th>
                                </tr>
                            </thead>
                             <tbody>
                                {sortedStudents.map((student, studentIndex) => {
                                    const grade = localGrades[student.id] || DEFAULT_TEACHER_GRADE;
                                    const calculated = results[student.id];
                                    return (
                                        <tr key={student.id} className="hover:bg-cyan-50 h-10">
                                            <td className="border border-gray-300 text-center">{studentIndex + 1}</td>
                                            <td className="border border-gray-300 px-3 py-2 font-semibold whitespace-nowrap">{student.name}</td>
                                            <td className="border border-gray-300 p-0"><GradeInput value={grade.firstSemMonth1} onChange={val => handleGradeChange(student.id, 'firstSemMonth1', val)} onEnterPress={handleEnterPress} isReadOnly={isReadOnly || isSem1Locked} onAutoAdvance={handleAutoAdvance} studentId={student.id} field='firstSemMonth1' max={maxGrade} schoolGender={settings.schoolGender}/></td>
                                            <td className="border border-gray-300 p-0"><GradeInput value={grade.firstSemMonth2} onChange={val => handleGradeChange(student.id, 'firstSemMonth2', val)} onEnterPress={handleEnterPress} isReadOnly={isReadOnly || isSem1Locked} onAutoAdvance={handleAutoAdvance} studentId={student.id} field='firstSemMonth2' max={maxGrade} schoolGender={settings.schoolGender}/></td>
                                            <td className="border border-gray-300 text-center font-semibold bg-gray-100">{calculated?.firstSemAvg ?? ''}</td>
                                            <td className="border border-gray-300 p-0"><GradeInput value={grade.midYear} onChange={val => handleGradeChange(student.id, 'midYear', val)} onEnterPress={handleEnterPress} isReadOnly={isReadOnly} onAutoAdvance={handleAutoAdvance} studentId={student.id} field='midYear' max={maxGrade} schoolGender={settings.schoolGender}/></td>
                                            <td className="border border-gray-300 p-0"><GradeInput value={grade.secondSemMonth1} onChange={val => handleGradeChange(student.id, 'secondSemMonth1', val)} onEnterPress={handleEnterPress} isReadOnly={isReadOnly || isSem2Locked} onAutoAdvance={handleAutoAdvance} studentId={student.id} field='secondSemMonth1' max={maxGrade} schoolGender={settings.schoolGender}/></td>
                                            <td className="border border-gray-300 p-0"><GradeInput value={grade.secondSemMonth2} onChange={val => handleGradeChange(student.id, 'secondSemMonth2', val)} onEnterPress={handleEnterPress} isReadOnly={isReadOnly || isSem2Locked} onAutoAdvance={handleAutoAdvance} studentId={student.id} field='secondSemMonth2' max={maxGrade} schoolGender={settings.schoolGender}/></td>
                                            <td className="border border-gray-300 text-center font-semibold bg-gray-100">{calculated?.secondSemAvg ?? ''}</td>
                                            <td className="border border-gray-300 text-center font-bold bg-yellow-100 text-red-600">{calculated?.annualPursuit ?? ''}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </form>
            </div>
        </div>
    );
}
