import React from 'react';
import type { ClassData, Subject, TeacherSubjectGrade, Student, SchoolSettings } from '../../types.ts';

interface TeacherGradeSheetPDFProps {
    students: Student[];
    classData: ClassData;
    subject: Subject;
    teacherName: string;
    settings: SchoolSettings;
    pageNumber: number;
    totalPages: number;
    startingIndex: number;
    isPrimary1_4: boolean;
    isPrimary5_6: boolean;
    rowsPerPage?: number;
}

const DEFAULT_TEACHER_GRADE: TeacherSubjectGrade = {
    firstSemMonth1: null, firstSemMonth2: null, midYear: null, secondSemMonth1: null, secondSemMonth2: null, finalExam: null,
    october: null, november: null, december: null, january: null, february: null, march: null, april: null,
};

const ROW_HEIGHT_PX = 31;
const HEADER_HEIGHT_PX = 132;
const HEADER_ROW1_HEIGHT_PX = 50;
const HEADER_ROW2_HEIGHT_PX = 82;

const isValidGrade = (g: number | null | undefined): g is number => g !== null && g !== undefined && g >= 0;

const calculateGrades = (grade: TeacherSubjectGrade) => {
    const firstSemAvg = (isValidGrade(grade.firstSemMonth1) && isValidGrade(grade.firstSemMonth2))
        ? Math.round((grade.firstSemMonth1 + grade.firstSemMonth2) / 2)
        : null;

    const secondSemAvg = (isValidGrade(grade.secondSemMonth1) && isValidGrade(grade.secondSemMonth2))
        ? Math.round((grade.secondSemMonth1 + grade.secondSemMonth2) / 2)
        : null;

    const annualPursuit = (firstSemAvg !== null && isValidGrade(grade.midYear) && secondSemAvg !== null)
        ? Math.round((firstSemAvg + grade.midYear + secondSemAvg) / 3)
        : null;

    return { firstSemAvg, secondSemAvg, annualPursuit };
};

const calculateGradesForPrimary = (grade: TeacherSubjectGrade) => {
    const { october, november, december, january, february, march, april, midYear } = grade;

    let primaryFirstTerm: number | null = null;
    const firstTermMonths = [october, november, december, january].filter(isValidGrade);
    if (firstTermMonths.length > 0) {
        primaryFirstTerm = Math.round(firstTermMonths.reduce((acc, val) => acc + val, 0) / firstTermMonths.length);
    }

    let primarySecondTerm: number | null = null;
    const secondTermMonths = [february, march, april].filter(isValidGrade);
    if (secondTermMonths.length > 0) {
        primarySecondTerm = Math.round(secondTermMonths.reduce((acc, val) => acc + val, 0) / secondTermMonths.length);
    }

    const annualPursuit = (primaryFirstTerm !== null && isValidGrade(midYear) && primarySecondTerm !== null)
        ? Math.round((primaryFirstTerm + midYear + primarySecondTerm) / 3)
        : null;

    return { primaryFirstTerm, primarySecondTerm, annualPursuit };
};

const VerticalHeader: React.FC<{ children: React.ReactNode; className?: string; height?: number; fontSize?: number }> = ({
    children,
    className = '',
    height = HEADER_HEIGHT_PX,
    fontSize = 12,
}) => (
    <th
        rowSpan={2}
        className={`border border-black p-0 align-middle ${className}`}
        style={{ height: `${height}px`, verticalAlign: 'middle', overflow: 'hidden' }}
    >
        <div
            style={{
                position: 'relative',
                width: '100%',
                height: `${height - 2}px`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
            }}
        >
            <span
                className="font-bold"
                style={{
                    position: 'absolute',
                    whiteSpace: 'nowrap',
                    transform: 'rotate(-90deg)',
                    transformOrigin: 'center center',
                    fontSize: `${fontSize}px`,
                    lineHeight: 1.2,
                }}
            >
                {children}
            </span>
        </div>
    </th>
);

const Cell: React.FC<{ children?: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
    <td
        className={`border border-black text-center font-bold p-0 align-middle ${className}`}
        style={{ height: `${ROW_HEIGHT_PX}px`, lineHeight: 1.15 }}
    >
        {children ?? ''}
    </td>
);

export default function TeacherGradeSheetPDF({
    students,
    classData,
    subject,
    teacherName,
    settings,
    pageNumber,
    totalPages,
    startingIndex,
    isPrimary1_4,
    isPrimary5_6,
    rowsPerPage = 22,
}: TeacherGradeSheetPDFProps) {
    const teacherLabel = settings.schoolLevel === 'ابتدائية' ? 'المعلم' : 'المدرس';
    const studentLabel = settings.schoolLevel === 'ابتدائية' ? 'التلميذ' : 'الطالب';
    const emptyRowsCount = Math.max(0, rowsPerPage - students.length);

    const formatGradeForPdf = (gradeValue: number | null | undefined, schoolGender: string | undefined): string | number => {
        if (gradeValue === null || gradeValue === undefined) return '';
        if (gradeValue === -1) return schoolGender === 'بنات' ? 'غائبة' : 'غائب';
        if (gradeValue === -2) return schoolGender === 'بنات' ? 'مجازة' : 'مجاز';
        return gradeValue;
    };

    const getRowBg = (index: number, hasStudent: boolean) =>
        hasStudent ? ['#ffffff', '#f0f9ff', '#fff0f5', '#f0fff0', '#f5f0ff'][index % 5] : '#ffffff';

    return (
        <div
            className="w-[794px] h-[1123px] p-6 bg-white flex flex-col font-['Cairo'] overflow-hidden box-border"
            dir="rtl"
            style={{ width: '794px', height: '1123px', padding: '24px' }}
        >
            <header className="mb-3 flex-shrink-0">
                <div className="flex justify-between items-center gap-4 text-[15px] font-bold">
                    <span className="text-right whitespace-nowrap">
                        المادة: {subject.name} | {teacherLabel}: {teacherName}
                    </span>
                    <span className="text-left whitespace-nowrap">
                        العام الدراسي: {settings.academicYear}
                    </span>
                </div>
                <h2 className="text-center text-[22px] font-bold mt-2 leading-tight">
                    سجل درجات: {classData.stage} - {classData.section}
                </h2>
            </header>

            <main className="flex-grow overflow-hidden">
                {isPrimary1_4 ? (
                    <table className="w-full table-fixed border-collapse border border-black text-[13px]" style={{ width: '746px' }}>
                        <colgroup>
                            <col style={{ width: '40px' }} />
                            <col style={{ width: '346px' }} />
                            <col style={{ width: '115px' }} />
                            <col style={{ width: '115px' }} />
                            <col style={{ width: '130px' }} />
                        </colgroup>
                        <thead className="bg-yellow-200 text-black font-bold">
                            <tr style={{ height: '46px' }}>
                                <th className="border border-black p-1">ت</th>
                                <th className="border border-black p-1">اسم {studentLabel}</th>
                                <th className="border border-black p-1">درجة نصف السنة</th>
                                <th className="border border-black p-1">درجة نهاية السنة</th>
                                <th className="border border-black p-1">الملاحظات</th>
                            </tr>
                        </thead>
                        <tbody>
                            {students.map((student, index) => {
                                const grade = { ...DEFAULT_TEACHER_GRADE, ...(student.teacherGrades?.[subject.name] || {}) };
                                return (
                                    <tr key={student.id} style={{ backgroundColor: getRowBg(index, true), height: `${ROW_HEIGHT_PX}px` }}>
                                        <td className="border border-black text-center font-semibold p-0" style={{ height: `${ROW_HEIGHT_PX}px` }}>
                                            {startingIndex + index + 1}
                                        </td>
                                        <td
                                            className="border border-black px-2 py-0 font-semibold whitespace-nowrap overflow-hidden"
                                            style={{ height: `${ROW_HEIGHT_PX}px`, textOverflow: 'ellipsis' }}
                                        >
                                            {student.name}
                                        </td>
                                        <Cell>{formatGradeForPdf(grade.midYear, settings.schoolGender)}</Cell>
                                        <Cell>{formatGradeForPdf(grade.finalExam, settings.schoolGender)}</Cell>
                                        <td className="border border-black p-0" style={{ height: `${ROW_HEIGHT_PX}px` }}></td>
                                    </tr>
                                );
                            })}
                            {Array.from({ length: emptyRowsCount }).map((_, index) => (
                                <tr key={`empty-${index}`} style={{ height: `${ROW_HEIGHT_PX}px` }}>
                                    <td className="border border-black text-center p-0" style={{ height: `${ROW_HEIGHT_PX}px` }}>
                                        {startingIndex + students.length + index + 1}
                                    </td>
                                    {Array.from({ length: 4 }).map((_, i) => (
                                        <td key={i} className="border border-black p-0" style={{ height: `${ROW_HEIGHT_PX}px` }}></td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : isPrimary5_6 ? (
                    <table className="w-full table-fixed border-collapse border border-black text-[12px]" style={{ width: '746px' }}>
                        <colgroup>
                            <col style={{ width: '30px' }} />
                            <col style={{ width: '243px' }} />
                            <col style={{ width: '43px' }} />
                            <col style={{ width: '43px' }} />
                            <col style={{ width: '43px' }} />
                            <col style={{ width: '43px' }} />
                            <col style={{ width: '43px' }} />
                            <col style={{ width: '43px' }} />
                            <col style={{ width: '43px' }} />
                            <col style={{ width: '43px' }} />
                            <col style={{ width: '43px' }} />
                            <col style={{ width: '43px' }} />
                            <col style={{ width: '43px' }} />
                        </colgroup>
                        <thead className="text-black font-bold">
                            <tr className="bg-yellow-200" style={{ height: `${HEADER_ROW1_HEIGHT_PX}px` }}>
                                <th rowSpan={2} className="border border-black p-1 align-middle" style={{ height: `${HEADER_HEIGHT_PX}px` }}>ت</th>
                                <th rowSpan={2} className="border border-black p-1 align-middle" style={{ height: `${HEADER_HEIGHT_PX}px` }}>اسم {studentLabel}</th>
                                <th colSpan={4} className="border border-black p-1 text-[12px]" style={{ backgroundColor: '#a5f3fc', height: `${HEADER_ROW1_HEIGHT_PX}px` }}>
                                    الفصل الأول
                                </th>
                                <VerticalHeader className="bg-orange-200" fontSize={11}>معدل الفصل الأول</VerticalHeader>
                                <VerticalHeader className="bg-pink-200" fontSize={11}>نصف السنة</VerticalHeader>
                                <th colSpan={3} className="border border-black p-1 text-[12px]" style={{ backgroundColor: '#a7f3d0', height: `${HEADER_ROW1_HEIGHT_PX}px` }}>
                                    الفصل الثاني
                                </th>
                                <VerticalHeader className="bg-orange-200" fontSize={11}>معدل الفصل الثاني</VerticalHeader>
                                <VerticalHeader className="bg-red-300" fontSize={11}>السعي السنوي</VerticalHeader>
                            </tr>
                            <tr className="bg-yellow-200" style={{ height: `${HEADER_ROW2_HEIGHT_PX}px` }}>
                                <th className="border border-black px-0.5 py-1 text-[10px] leading-tight" style={{ backgroundColor: '#a5f3fc' }}>تشرين الأول</th>
                                <th className="border border-black px-0.5 py-1 text-[10px] leading-tight" style={{ backgroundColor: '#a5f3fc' }}>تشرين الثاني</th>
                                <th className="border border-black px-0.5 py-1 text-[10px] leading-tight" style={{ backgroundColor: '#a5f3fc' }}>كانون الأول</th>
                                <th className="border border-black px-0.5 py-1 text-[10px] leading-tight" style={{ backgroundColor: '#a5f3fc' }}>كانون الثاني</th>
                                <th className="border border-black px-0.5 py-1 text-[10px] leading-tight" style={{ backgroundColor: '#a7f3d0' }}>شباط</th>
                                <th className="border border-black px-0.5 py-1 text-[10px] leading-tight" style={{ backgroundColor: '#a7f3d0' }}>آذار</th>
                                <th className="border border-black px-0.5 py-1 text-[10px] leading-tight" style={{ backgroundColor: '#a7f3d0' }}>نيسان</th>
                            </tr>
                        </thead>
                        <tbody>
                            {students.map((student, index) => {
                                const grade = { ...DEFAULT_TEACHER_GRADE, ...(student.teacherGrades?.[subject.name] || {}) };
                                const calculated = calculateGradesForPrimary(grade);
                                return (
                                    <tr key={student.id} style={{ backgroundColor: getRowBg(index, true), height: `${ROW_HEIGHT_PX}px` }}>
                                        <td className="border border-black text-center font-semibold p-0" style={{ height: `${ROW_HEIGHT_PX}px` }}>
                                            {startingIndex + index + 1}
                                        </td>
                                        <td
                                            className="border border-black px-2 py-0 font-semibold whitespace-nowrap overflow-hidden"
                                            style={{ height: `${ROW_HEIGHT_PX}px`, textOverflow: 'ellipsis', fontSize: '12px' }}
                                        >
                                            {student.name}
                                        </td>
                                        <Cell>{formatGradeForPdf(grade.october, settings.schoolGender)}</Cell>
                                        <Cell>{formatGradeForPdf(grade.november, settings.schoolGender)}</Cell>
                                        <Cell>{formatGradeForPdf(grade.december, settings.schoolGender)}</Cell>
                                        <Cell>{formatGradeForPdf(grade.january, settings.schoolGender)}</Cell>
                                        <Cell className="bg-yellow-100">{calculated.primaryFirstTerm}</Cell>
                                        <Cell>{formatGradeForPdf(grade.midYear, settings.schoolGender)}</Cell>
                                        <Cell>{formatGradeForPdf(grade.february, settings.schoolGender)}</Cell>
                                        <Cell>{formatGradeForPdf(grade.march, settings.schoolGender)}</Cell>
                                        <Cell>{formatGradeForPdf(grade.april, settings.schoolGender)}</Cell>
                                        <Cell className="bg-yellow-100">{calculated.primarySecondTerm}</Cell>
                                        <Cell className="bg-orange-200 text-red-600 text-[13px]">{calculated.annualPursuit}</Cell>
                                    </tr>
                                );
                            })}
                            {Array.from({ length: emptyRowsCount }).map((_, index) => (
                                <tr key={`empty-${index}`} style={{ height: `${ROW_HEIGHT_PX}px` }}>
                                    <td className="border border-black text-center p-0" style={{ height: `${ROW_HEIGHT_PX}px` }}>
                                        {startingIndex + students.length + index + 1}
                                    </td>
                                    {Array.from({ length: 12 }).map((_, i) => (
                                        <td key={i} className="border border-black p-0" style={{ height: `${ROW_HEIGHT_PX}px` }}></td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <table className="w-full table-fixed border-collapse border border-black text-[13px]" style={{ width: '746px' }}>
                        <colgroup>
                            <col style={{ width: '34px' }} />
                            <col style={{ width: '292px' }} />
                            <col style={{ width: '52px' }} />
                            <col style={{ width: '52px' }} />
                            <col style={{ width: '54px' }} />
                            <col style={{ width: '52px' }} />
                            <col style={{ width: '52px' }} />
                            <col style={{ width: '52px' }} />
                            <col style={{ width: '54px' }} />
                            <col style={{ width: '52px' }} />
                        </colgroup>
                        <thead className="bg-yellow-200 text-black font-bold">
                            <tr style={{ height: `${HEADER_ROW1_HEIGHT_PX}px` }}>
                                <th rowSpan={2} className="border border-black p-1 align-middle" style={{ height: `${HEADER_HEIGHT_PX}px` }}>ت</th>
                                <th rowSpan={2} className="border border-black p-1 align-middle text-[14px]" style={{ height: `${HEADER_HEIGHT_PX}px` }}>اسم {studentLabel}</th>
                                <th colSpan={2} className="border border-black p-1 bg-sky-200 text-[13px]" style={{ height: `${HEADER_ROW1_HEIGHT_PX}px` }}>
                                    الفصل الاول
                                </th>
                                <VerticalHeader className="bg-orange-300" fontSize={12}>معدل الفصل الاول</VerticalHeader>
                                <VerticalHeader className="bg-orange-300" fontSize={12}>نصف السنة</VerticalHeader>
                                <th colSpan={2} className="border border-black p-1 bg-green-200 text-[13px]" style={{ height: `${HEADER_ROW1_HEIGHT_PX}px` }}>
                                    الفصل الثاني
                                </th>
                                <VerticalHeader className="bg-orange-300" fontSize={12}>معدل الفصل الثاني</VerticalHeader>
                                <VerticalHeader className="bg-orange-300" fontSize={12}>السعي السنوي</VerticalHeader>
                            </tr>
                            <tr style={{ height: `${HEADER_ROW2_HEIGHT_PX}px` }}>
                                <th className="border border-black px-0.5 py-1 bg-sky-200 text-[12px] leading-tight">الشهر الاول</th>
                                <th className="border border-black px-0.5 py-1 bg-sky-200 text-[12px] leading-tight">الشهر الثاني</th>
                                <th className="border border-black px-0.5 py-1 bg-green-200 text-[12px] leading-tight">الشهر الاول</th>
                                <th className="border border-black px-0.5 py-1 bg-green-200 text-[12px] leading-tight">الشهر الثاني</th>
                            </tr>
                        </thead>
                        <tbody>
                            {students.map((student, index) => {
                                const grade = { ...DEFAULT_TEACHER_GRADE, ...(student.teacherGrades?.[subject.name] || {}) };
                                const calculated = calculateGrades(grade);
                                return (
                                    <tr key={student.id} style={{ backgroundColor: getRowBg(index, true), height: `${ROW_HEIGHT_PX}px` }}>
                                        <td className="border border-black text-center font-semibold p-0" style={{ height: `${ROW_HEIGHT_PX}px` }}>
                                            {startingIndex + index + 1}
                                        </td>
                                        <td
                                            className="border border-black px-2 py-0 font-semibold whitespace-nowrap overflow-hidden"
                                            style={{ height: `${ROW_HEIGHT_PX}px`, textOverflow: 'ellipsis', fontSize: '13px' }}
                                        >
                                            {student.name}
                                        </td>
                                        <Cell>{formatGradeForPdf(grade.firstSemMonth1, settings.schoolGender)}</Cell>
                                        <Cell>{formatGradeForPdf(grade.firstSemMonth2, settings.schoolGender)}</Cell>
                                        <Cell className="bg-yellow-100">{calculated.firstSemAvg}</Cell>
                                        <Cell>{formatGradeForPdf(grade.midYear, settings.schoolGender)}</Cell>
                                        <Cell>{formatGradeForPdf(grade.secondSemMonth1, settings.schoolGender)}</Cell>
                                        <Cell>{formatGradeForPdf(grade.secondSemMonth2, settings.schoolGender)}</Cell>
                                        <Cell className="bg-yellow-100">{calculated.secondSemAvg}</Cell>
                                        <Cell className="bg-orange-200 text-red-600 text-[14px]">{calculated.annualPursuit}</Cell>
                                    </tr>
                                );
                            })}
                            {Array.from({ length: emptyRowsCount }).map((_, index) => (
                                <tr key={`empty-${index}`} style={{ height: `${ROW_HEIGHT_PX}px` }}>
                                    <td className="border border-black text-center p-0" style={{ height: `${ROW_HEIGHT_PX}px` }}>
                                        {startingIndex + students.length + index + 1}
                                    </td>
                                    {Array.from({ length: 9 }).map((_, i) => (
                                        <td key={i} className="border border-black p-0" style={{ height: `${ROW_HEIGHT_PX}px` }}></td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </main>

            <footer className="mt-auto pt-3 flex-shrink-0">
                <div className="flex justify-between font-bold text-[15px]">
                    <span>توقيع {teacherLabel} المادة / ..............................</span>
                    <span>توقيع مدير المدرسة / ..............................</span>
                </div>
                <div className="text-center text-xs mt-1.5 font-semibold">
                    صفحة {pageNumber} من {totalPages}
                </div>
            </footer>
        </div>
    );
}
