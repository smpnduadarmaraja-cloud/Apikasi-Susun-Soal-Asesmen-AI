import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  COGNITIVE_LEVELS,
  DIFFICULTY_LEVELS,
  QUESTION_TYPE_META,
  QUESTION_TYPE_ORDER,
  SCHOOL_CREST_URL,
  SCHOOL_OFFICIAL,
} from '../constants';
import { Assessment, Question, SchoolSettings } from '../types';
import {
  downloadBlob,
  formatAnswerKeyText,
  formatIndonesianDate,
  formatScoringGuideText,
  groupNumberedByType,
  NumberedQuestion,
  round1,
  slugifyFilename,
  sortAndNumberQuestions,
} from './helpers';

export type ExportDocType =
  | 'naskah'
  | 'kunci'
  | 'kisikisi'
  | 'kartu'
  | 'penskoran'
  | 'rekap'
  | 'validasi'
  | 'paket_lengkap';

export type ExportFormat = 'docx' | 'pdf' | 'xlsx';

const DOC_TYPE_LABELS: Record<ExportDocType, string> = {
  naskah: 'Naskah Soal',
  kunci: 'Kunci Jawaban',
  kisikisi: 'Kisi-Kisi Soal',
  kartu: 'Kartu Soal',
  penskoran: 'Pedoman Penskoran',
  rekap: 'Rekapitulasi Komposisi Soal',
  validasi: 'Laporan Validasi Soal',
  paket_lengkap: 'Paket Lengkap Perangkat Asesmen',
};

const mmToTwip = (mm: number) => Math.round(mm * 56.6929);

async function fetchCrestBytes(): Promise<Uint8Array | null> {
  try {
    const resp = await fetch(SCHOOL_CREST_URL);
    if (!resp.ok) return null;
    const buf = await resp.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function fetchCrestDataUrl(): Promise<string | null> {
  try {
    const resp = await fetch(SCHOOL_CREST_URL);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function getKopStrings(settings: SchoolSettings) {
  return {
    gov: settings.governmentHeader || SCHOOL_OFFICIAL.governmentHeader,
    dept: settings.departmentHeader || SCHOOL_OFFICIAL.departmentHeader,
    school: settings.schoolName || SCHOOL_OFFICIAL.schoolName,
    address: settings.schoolAddress || SCHOOL_OFFICIAL.schoolAddress,
  };
}

function buildFileName(assessment: Assessment, docType: ExportDocType, ext: ExportFormat): string {
  const mapel = slugifyFilename(assessment.identity.subject || 'mapel');
  const kelas = assessment.identity.grade || 'VIII';
  const sem = slugifyFilename(assessment.identity.semester || 'ganjil');
  return `${docType}_${mapel}_kls${kelas}_${sem}_smpn2darmaraja.${ext}`;
}

// ============================================================================
// 1. MICROSOFT WORD (.DOCX) EXPORTER
// ============================================================================
const THIN_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: '334155',
};

const CELL_BORDERS = {
  top: THIN_BORDER,
  bottom: THIN_BORDER,
  left: THIN_BORDER,
  right: THIN_BORDER,
};

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function makeCell(
  text: string | Paragraph[],
  opts: {
    bold?: boolean;
    size?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    shading?: string;
    widthPct?: number;
    font?: string;
    borders?: typeof CELL_BORDERS | typeof NO_BORDERS;
    columnSpan?: number;
  } = {}
): TableCell {
  const font = opts.font || 'Times New Roman';
  const size = (opts.size || 10) * 2; // half-points
  const children =
    typeof text === 'string'
      ? text.split('\n').map(
          (line) =>
            new Paragraph({
              alignment: opts.align || AlignmentType.LEFT,
              spacing: { before: 20, after: 20 },
              children: [new TextRun({ text: line, bold: opts.bold, size, font })],
            })
        )
      : text;

  return new TableCell({
    borders: opts.borders || CELL_BORDERS,
    verticalAlign: VerticalAlign.CENTER,
    shading: opts.shading ? { fill: opts.shading } : undefined,
    width: opts.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    columnSpan: opts.columnSpan,
    margins: { top: 60, bottom: 60, left: 90, right: 90 },
    children,
  });
}

function buildDocxKop(
  assessment: Assessment,
  settings: SchoolSettings,
  subtitle: string,
  font: string,
  crestBytes: Uint8Array | null
): (Paragraph | Table)[] {
  const kop = getKopStrings(settings);
  const title = assessment.identity.fullDocumentTitle || 'ASESMEN SUMATIF AKHIR';
  const headerParagraphs = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 10 },
      children: [new TextRun({ text: kop.gov, bold: true, size: 22, font })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 10 },
      children: [new TextRun({ text: kop.dept, bold: true, size: 22, font })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [new TextRun({ text: kop.school, bold: true, size: 28, font, color: '0B1F3A' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [new TextRun({ text: kop.address, italics: true, size: 17, font })],
    }),
  ];

  const blocks: (Paragraph | Table)[] = [];

  if (crestBytes && assessment.exportPrefs.includeLogo) {
    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                borders: {
                  ...NO_BORDERS,
                  bottom: { style: BorderStyle.DOUBLE, size: 12, color: '0B1F3A' },
                },
                width: { size: 15, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new ImageRun({
                        data: crestBytes,
                        transformation: { width: 56, height: 66 },
                        type: 'png',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                borders: {
                  ...NO_BORDERS,
                  bottom: { style: BorderStyle.DOUBLE, size: 12, color: '0B1F3A' },
                },
                width: { size: 85, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                children: headerParagraphs,
              }),
            ],
          }),
        ],
      })
    );
  } else {
    blocks.push(
      ...headerParagraphs.slice(0, 3),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        border: {
          bottom: { style: BorderStyle.DOUBLE, size: 12, color: '0B1F3A' },
        },
        spacing: { after: 120 },
        children: [new TextRun({ text: kop.address, italics: true, size: 17, font })],
      })
    );
  }

  blocks.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 40 },
      children: [new TextRun({ text: title.toUpperCase(), bold: true, size: 24, font })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 140 },
      children: [
        new TextRun({
          text: subtitle.toUpperCase(),
          bold: true,
          size: 21,
          font,
          color: '1E40AF',
        }),
      ],
    })
  );
  return blocks;
}

function buildDocxIdentityTable(assessment: Assessment, font: string): Table {
  const id = assessment.identity;
  const rows: [string, string, string, string][] = [
    ['Mata Pelajaran', `: ${id.subject}`, 'Hari / Tanggal', `: ${formatIndonesianDate(id.examDate)}`],
    ['Kelas / Semester', `: ${id.grade} / ${id.semester}`, 'Alokasi Waktu', `: ${id.timeAllocation}`],
    ['Tahun Ajaran', `: ${id.academicYear}`, 'Kurikulum', `: ${id.curriculum}`],
    ['Penyusun', `: ${id.authorName || '-'}`, 'Jumlah Soal', `: ${assessment.questionCount || id.targetQuestionCount} butir`],
  ];
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(
      ([l1, v1, l2, v2]) =>
        new TableRow({
          children: [
            makeCell(l1, { bold: true, size: 10, widthPct: 18, font, borders: NO_BORDERS }),
            makeCell(v1, { size: 10, widthPct: 34, font, borders: NO_BORDERS }),
            makeCell(l2, { bold: true, size: 10, widthPct: 16, font, borders: NO_BORDERS }),
            makeCell(v2, { size: 10, widthPct: 32, font, borders: NO_BORDERS }),
          ],
        })
    ),
  });
}

function buildDocxSignature(assessment: Assessment, settings: SchoolSettings, font: string): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          makeCell(
            [
              new Paragraph({ spacing: { before: 280 }, children: [new TextRun({ text: 'Mengetahui,', size: 20, font })] }),
              new Paragraph({ children: [new TextRun({ text: 'Kepala SMP Negeri 2 Darmaraja', size: 20, font })] }),
              new Paragraph({ spacing: { before: 700 }, children: [new TextRun({ text: settings.principalName || '.........................', bold: true, underline: {}, size: 20, font })] }),
              new Paragraph({ children: [new TextRun({ text: `NIP. ${settings.principalNip || '-'}`, size: 19, font })] }),
            ],
            { widthPct: 50, font, borders: NO_BORDERS }
          ),
          makeCell(
            [
              new Paragraph({
                spacing: { before: 280 },
                children: [new TextRun({ text: `Darmaraja, ${formatIndonesianDate(assessment.identity.examDate)}`, size: 20, font })],
              }),
              new Paragraph({ children: [new TextRun({ text: 'Guru Mata Pelajaran,', size: 20, font })] }),
              new Paragraph({
                spacing: { before: 700 },
                children: [new TextRun({ text: assessment.identity.authorName || '.........................', bold: true, underline: {}, size: 20, font })],
              }),
              new Paragraph({ children: [new TextRun({ text: `NIP. ${assessment.identity.authorNip || '-'}`, size: 19, font })] }),
            ],
            { widthPct: 50, font, borders: NO_BORDERS }
          ),
        ],
      }),
    ],
  });
}

function buildDocxNaskahBlocks(
  assessment: Assessment,
  numbered: NumberedQuestion[],
  settings: SchoolSettings,
  font: string,
  fontSize: number,
  crestBytes: Uint8Array | null
): (Paragraph | Table)[] {
  const halfPt = fontSize * 2;
  const blocks: (Paragraph | Table)[] = [
    ...buildDocxKop(assessment, settings, 'Naskah Soal Asesmen', font, crestBytes),
    buildDocxIdentityTable(assessment, font),
    new Paragraph({
      spacing: { before: 140, after: 40 },
      border: { top: THIN_BORDER },
      children: [new TextRun({ text: 'PETUNJUK UMUM:', bold: true, size: halfPt, font })],
    }),
    ...assessment.identity.generalInstructions.map(
      (line, i) =>
        new Paragraph({
          indent: { left: 320, hanging: 220 },
          spacing: { after: 20 },
          children: [new TextRun({ text: `${i + 1}. ${line}`, size: halfPt - 1, font })],
        })
    ),
    new Paragraph({
      spacing: { after: 120 },
      border: { bottom: THIN_BORDER },
      children: [],
    }),
  ];

  const groups = groupNumberedByType(numbered);
  for (const g of groups) {
    const meta = QUESTION_TYPE_META[g.type];
    const instruction = assessment.identity.sectionInstructions?.[g.type] || meta.defaultInstruction;
    blocks.push(
      new Paragraph({
        spacing: { before: 200, after: 40 },
        heading: HeadingLevel.HEADING_3,
        children: [
          new TextRun({
            text: `${meta.roman}. ${meta.heading}`,
            bold: true,
            size: halfPt + 2,
            font,
            color: '0B1F3A',
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: instruction, italics: true, size: halfPt - 1, font })],
      })
    );

    for (const q of g.items) {
      if (q.stimulus.trim()) {
        blocks.push(
          new Table({
            width: { size: 96, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell(q.stimulus.trim(), {
                    size: fontSize - 0.5,
                    font,
                    shading: 'F8FAFC',
                  }),
                ],
              }),
            ],
          })
        );
      }

      blocks.push(
        new Paragraph({
          indent: { left: 340, hanging: 340 },
          spacing: { before: 80, after: 40 },
          children: [
            new TextRun({ text: `${q.displayNumber}.\t`, bold: true, size: halfPt, font }),
            new TextRun({ text: q.questionText, size: halfPt, font }),
          ],
        })
      );

      if (q.type === 'PG' || q.type === 'PGK') {
        const prefix = q.type === 'PGK' ? '☐ ' : '';
        for (const opt of q.options) {
          blocks.push(
            new Paragraph({
              indent: { left: 620, hanging: 280 },
              spacing: { after: 20 },
              children: [
                new TextRun({ text: `${prefix}${opt.key}. `, bold: true, size: halfPt, font }),
                new TextRun({ text: opt.text, size: halfPt, font }),
              ],
            })
          );
        }
      } else if (q.type === 'BS') {
        blocks.push(
          new Paragraph({
            indent: { left: 360 },
            spacing: { after: 40 },
            children: [
              new TextRun({ text: '[   ] Benar        [   ] Salah', size: halfPt - 1, font }),
            ],
          })
        );
      } else if (q.type === 'MENJODOHKAN') {
        const maxRows = Math.max(q.matchingLeft.length, q.matchingRight.length);
        const matchRows: TableRow[] = [
          new TableRow({
            children: [
              makeCell('No', { bold: true, size: 9.5, widthPct: 8, align: AlignmentType.CENTER, shading: 'E2E8F0', font }),
              makeCell('Kolom A (Pernyataan / Istilah)', { bold: true, size: 9.5, widthPct: 42, shading: 'E2E8F0', font }),
              makeCell('Kode', { bold: true, size: 9.5, widthPct: 8, align: AlignmentType.CENTER, shading: 'E2E8F0', font }),
              makeCell('Kolom B (Pasangan Jawaban)', { bold: true, size: 9.5, widthPct: 42, shading: 'E2E8F0', font }),
            ],
          }),
        ];
        for (let r = 0; r < maxRows; r++) {
          const left = q.matchingLeft[r];
          const right = q.matchingRight[r];
          matchRows.push(
            new TableRow({
              children: [
                makeCell(left ? left.id : '', { size: 9.5, align: AlignmentType.CENTER, font }),
                makeCell(left ? left.text : '', { size: 9.5, font }),
                makeCell(right ? right.id : '', { size: 9.5, align: AlignmentType.CENTER, bold: true, font }),
                makeCell(right ? right.text : '', { size: 9.5, font }),
              ],
            })
          );
        }
        blocks.push(new Table({ width: { size: 96, type: WidthType.PERCENTAGE }, rows: matchRows }));
      } else if (q.type === 'ISIAN') {
        blocks.push(
          new Paragraph({
            indent: { left: 360 },
            spacing: { after: 50 },
            children: [
              new TextRun({
                text: 'Jawaban: ...........................................................',
                size: halfPt - 1,
                font,
              }),
            ],
          })
        );
      } else if (q.type === 'URAIAN') {
        blocks.push(
          new Paragraph({
            indent: { left: 360 },
            spacing: { after: 30 },
            children: [
              new TextRun({ text: `(Bobot maksimal: ${q.weight} poin)`, italics: true, size: halfPt - 2, font }),
            ],
          })
        );
      }
    }
  }
  return blocks;
}

function buildDocxKisiKisiBlocks(
  assessment: Assessment,
  numbered: NumberedQuestion[],
  settings: SchoolSettings,
  font: string,
  crestBytes: Uint8Array | null
): (Paragraph | Table)[] {
  const headers = [
    { t: 'No', w: 5 },
    { t: 'Tujuan Pembelajaran', w: 20 },
    { t: 'Materi', w: 14 },
    { t: 'Indikator Soal', w: 26 },
    { t: 'Level Kognitif', w: 8 },
    { t: 'Bentuk Soal', w: 11 },
    { t: 'No. Soal', w: 7 },
    { t: 'Kesulitan', w: 9 },
  ];
  const tableRows = [
    new TableRow({
      tableHeader: true,
      children: headers.map((h) =>
        makeCell(h.t, {
          bold: true,
          size: 9,
          widthPct: h.w,
          align: AlignmentType.CENTER,
          shading: '0B1F3A',
          font,
        })
      ).map(
        (_, i) =>
          new TableCell({
            borders: CELL_BORDERS,
            shading: { fill: '0B1F3A' },
            verticalAlign: VerticalAlign.CENTER,
            width: { size: headers[i].w, type: WidthType.PERCENTAGE },
            margins: { top: 70, bottom: 70, left: 60, right: 60 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: headers[i].t, bold: true, size: 17, color: 'FFFFFF', font })],
              }),
            ],
          })
      ),
    }),
    ...numbered.map(
      (q, idx) =>
        new TableRow({
          children: [
            makeCell(String(idx + 1), { size: 8.5, align: AlignmentType.CENTER, font }),
            makeCell(q.tujuanPembelajaran || '-', { size: 8.5, font }),
            makeCell(q.materi || '-', { size: 8.5, font }),
            makeCell(q.indikatorSoal || '-', { size: 8.5, font }),
            makeCell(q.cognitiveLevel, { size: 8.5, align: AlignmentType.CENTER, font }),
            makeCell(QUESTION_TYPE_META[q.type].label, { size: 8.5, align: AlignmentType.CENTER, font }),
            makeCell(String(q.displayNumber), { size: 8.5, align: AlignmentType.CENTER, bold: true, font }),
            makeCell(q.difficulty, { size: 8.5, align: AlignmentType.CENTER, font }),
          ],
        })
    ),
  ];

  return [
    ...buildDocxKop(assessment, settings, 'Kisi-Kisi Penulisan Soal', font, crestBytes),
    buildDocxIdentityTable(assessment, font),
    new Paragraph({ spacing: { after: 100 }, children: [] }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: tableRows }),
    buildDocxSignature(assessment, settings, font),
  ];
}

function buildDocxKunciBlocks(
  assessment: Assessment,
  numbered: NumberedQuestion[],
  settings: SchoolSettings,
  font: string,
  crestBytes: Uint8Array | null,
  includeFullRubric = true
): (Paragraph | Table)[] {
  const totalScore = round1(numbered.reduce((a, q) => a + (Number(q.weight) || 0), 0));
  const title = includeFullRubric
    ? 'Kunci Jawaban dan Pedoman Penskoran'
    : 'Pedoman Penskoran dan Rubrik Penilaian';

  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: ['No. Soal', 'Bentuk', 'Kunci Jawaban / Jawaban Ideal', 'Skor Maks.', 'Pedoman Penskoran'].map(
        (label, i) =>
          new TableCell({
            borders: CELL_BORDERS,
            shading: { fill: '0B1F3A' },
            verticalAlign: VerticalAlign.CENTER,
            width: { size: [8, 14, 34, 9, 35][i], type: WidthType.PERCENTAGE },
            margins: { top: 70, bottom: 70, left: 70, right: 70 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: label, bold: true, size: 17, color: 'FFFFFF', font })],
              }),
            ],
          })
      ),
    }),
    ...numbered.map(
      (q) =>
        new TableRow({
          children: [
            makeCell(String(q.displayNumber), { size: 9, align: AlignmentType.CENTER, bold: true, font }),
            makeCell(QUESTION_TYPE_META[q.type].shortLabel, { size: 9, align: AlignmentType.CENTER, font }),
            makeCell(formatAnswerKeyText(q), { size: 9, font }),
            makeCell(String(q.weight), { size: 9, align: AlignmentType.CENTER, bold: true, font }),
            makeCell(formatScoringGuideText(q), { size: 8.5, font }),
          ],
        })
    ),
    new TableRow({
      children: [
        makeCell('TOTAL SKOR MAKSIMAL', {
          bold: true,
          size: 9.5,
          align: AlignmentType.RIGHT,
          shading: 'F1F5F9',
          font,
          columnSpan: 3,
        }),
        makeCell(String(totalScore), {
          bold: true,
          size: 9.5,
          align: AlignmentType.CENTER,
          shading: 'F1F5F9',
          font,
        }),
        makeCell(`Nilai Akhir = (Skor Perolehan / ${totalScore || 100}) × 100`, {
          bold: true,
          size: 8.5,
          shading: 'F1F5F9',
          font,
        }),
      ],
    }),
  ];

  const blocks: (Paragraph | Table)[] = [
    ...buildDocxKop(assessment, settings, title, font, crestBytes),
    buildDocxIdentityTable(assessment, font),
    new Paragraph({ spacing: { after: 100 }, children: [] }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }),
  ];

  const essays = numbered.filter((q) => q.type === 'URAIAN');
  if (essays.length > 0) {
    blocks.push(
      new Paragraph({
        spacing: { before: 220, after: 80 },
        children: [
          new TextRun({
            text: 'RUBRIK PENILAIAN SOAL URAIAN',
            bold: true,
            size: 21,
            font,
            color: '0B1F3A',
          }),
        ],
      })
    );
    for (const eq of essays) {
      blocks.push(
        new Paragraph({
          spacing: { before: 100, after: 40 },
          children: [
            new TextRun({
              text: `Soal Nomor ${eq.displayNumber} (Skor Maksimal: ${eq.weight})`,
              bold: true,
              size: 19,
              font,
            }),
          ],
        })
      );
      const rRows: TableRow[] = [
        new TableRow({
          children: [
            makeCell('Kriteria / Unsur Jawaban', { bold: true, size: 9, widthPct: 30, shading: 'E2E8F0', font }),
            makeCell('Deskriptor Penilaian', { bold: true, size: 9, widthPct: 55, shading: 'E2E8F0', font }),
            makeCell('Skor Maks.', { bold: true, size: 9, widthPct: 15, align: AlignmentType.CENTER, shading: 'E2E8F0', font }),
          ],
        }),
        ...(eq.essayRubric.length > 0
          ? eq.essayRubric
          : [{ kriteria: 'Ketepatan & kelengkapan jawaban', skorMaksimal: eq.weight, deskriptor: eq.essayIdealAnswer || '-' }]
        ).map(
          (r) =>
            new TableRow({
              children: [
                makeCell(r.kriteria, { size: 9, font }),
                makeCell(r.deskriptor, { size: 9, font }),
                makeCell(String(r.skorMaksimal), { size: 9, align: AlignmentType.CENTER, bold: true, font }),
              ],
            })
        ),
      ];
      blocks.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: rRows }));
    }
  }

  blocks.push(buildDocxSignature(assessment, settings, font));
  return blocks;
}

function buildDocxKartuBlocks(
  assessment: Assessment,
  numbered: NumberedQuestion[],
  settings: SchoolSettings,
  font: string,
  crestBytes: Uint8Array | null
): (Paragraph | Table)[] {
  const kop = getKopStrings(settings);
  const id = assessment.identity;
  const blocks: (Paragraph | Table)[] = [];

  numbered.forEach((q, idx) => {
    if (idx > 0 && idx % 2 === 0) {
      blocks.push(new Paragraph({ children: [new PageBreak()] }));
    }
    if (idx === 0) {
      blocks.push(...buildDocxKop(assessment, settings, 'Kartu Soal Asesmen Sumatif', font, crestBytes));
    }

    const bodyLines: string[] = [];
    if (q.stimulus) bodyLines.push(`[Stimulus] ${q.stimulus}`);
    bodyLines.push(q.questionText);
    if (q.type === 'PG' || q.type === 'PGK') {
      q.options.forEach((o) => bodyLines.push(`${o.key}. ${o.text}`));
    } else if (q.type === 'MENJODOHKAN') {
      bodyLines.push(
        `Kolom A: ${q.matchingLeft.map((m) => `(${m.id}) ${m.text}`).join(' | ')}`,
        `Kolom B: ${q.matchingRight.map((m) => `(${m.id}) ${m.text}`).join(' | ')}`
      );
    }

    blocks.push(
      new Paragraph({ spacing: { before: idx === 0 ? 60 : 180 }, children: [] }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                columnSpan: 4,
                borders: CELL_BORDERS,
                shading: { fill: '0B1F3A' },
                margins: { top: 60, bottom: 60, left: 100, right: 100 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: `KARTU SOAL NOMOR ${q.displayNumber} — ${kop.school}`,
                        bold: true,
                        size: 19,
                        color: 'FFFFFF',
                        font,
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Mata Pelajaran', { bold: true, size: 8.5, widthPct: 18, shading: 'F1F5F9', font }),
              makeCell(id.subject, { size: 8.5, widthPct: 32, font }),
              makeCell('Kelas / Semester', { bold: true, size: 8.5, widthPct: 18, shading: 'F1F5F9', font }),
              makeCell(`${id.grade} / ${id.semester}`, { size: 8.5, widthPct: 32, font }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Tahun Ajaran', { bold: true, size: 8.5, shading: 'F1F5F9', font }),
              makeCell(id.academicYear, { size: 8.5, font }),
              makeCell('Bentuk Soal', { bold: true, size: 8.5, shading: 'F1F5F9', font }),
              makeCell(QUESTION_TYPE_META[q.type].label, { size: 8.5, font }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Level Kognitif', { bold: true, size: 8.5, shading: 'F1F5F9', font }),
              makeCell(q.cognitiveLevel, { size: 8.5, font }),
              makeCell('Tingkat Kesulitan', { bold: true, size: 8.5, shading: 'F1F5F9', font }),
              makeCell(q.difficulty, { size: 8.5, font }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Tujuan Pembelajaran', { bold: true, size: 8.5, shading: 'F1F5F9', font }),
              makeCell(q.tujuanPembelajaran || '-', { size: 8.5, columnSpan: 3, font }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Materi', { bold: true, size: 8.5, shading: 'F1F5F9', font }),
              makeCell(q.materi || '-', { size: 8.5, font }),
              makeCell('Sumber Materi', { bold: true, size: 8.5, shading: 'F1F5F9', font }),
              makeCell(q.sourceReference || '-', { size: 8.5, font }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Indikator Soal', { bold: true, size: 8.5, shading: 'F1F5F9', font }),
              makeCell(q.indikatorSoal || '-', { size: 8.5, columnSpan: 3, font }),
            ],
          }),
          new TableRow({
            children: [
              makeCell(`Rumusan Butir Soal (No. ${q.displayNumber}):\n${bodyLines.join('\n')}`, {
                size: 9,
                columnSpan: 4,
                font,
              }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Kunci Jawaban', { bold: true, size: 8.5, shading: 'F1F5F9', font }),
              makeCell(formatAnswerKeyText(q), { size: 8.5, bold: true, font }),
              makeCell('Pedoman Penskoran', { bold: true, size: 8.5, shading: 'F1F5F9', font }),
              makeCell(formatScoringGuideText(q), { size: 8.5, font }),
            ],
          }),
        ],
      })
    );
  });

  return blocks;
}

function buildDocxRekapBlocks(
  assessment: Assessment,
  numbered: NumberedQuestion[],
  settings: SchoolSettings,
  font: string,
  crestBytes: Uint8Array | null
): (Paragraph | Table)[] {
  const totalQ = numbered.length;
  const totalW = round1(numbered.reduce((a, q) => a + (Number(q.weight) || 0), 0));

  const typeRows = [
    new TableRow({
      children: ['Bentuk Soal', 'Target', 'Aktual', 'Total Bobot', 'Proporsi'].map((h, i) =>
        makeCell(h, {
          bold: true,
          size: 9,
          widthPct: [34, 14, 14, 19, 19][i],
          align: i === 0 ? AlignmentType.LEFT : AlignmentType.CENTER,
          shading: 'E2E8F0',
          font,
        })
      ),
    }),
    ...QUESTION_TYPE_ORDER.map((t) => {
      const items = numbered.filter((q) => q.type === t);
      const w = round1(items.reduce((a, q) => a + (Number(q.weight) || 0), 0));
      const pct = totalQ > 0 ? `${Math.round((items.length / totalQ) * 100)}%` : '0%';
      return new TableRow({
        children: [
          makeCell(QUESTION_TYPE_META[t].label, { size: 9, font }),
          makeCell(String(assessment.composition.rows[t]?.count || 0), { size: 9, align: AlignmentType.CENTER, font }),
          makeCell(String(items.length), { size: 9, align: AlignmentType.CENTER, bold: true, font }),
          makeCell(String(w), { size: 9, align: AlignmentType.CENTER, font }),
          makeCell(pct, { size: 9, align: AlignmentType.CENTER, font }),
        ],
      });
    }),
    new TableRow({
      children: [
        makeCell('TOTAL', { bold: true, size: 9, shading: 'F1F5F9', font }),
        makeCell(
          String(QUESTION_TYPE_ORDER.reduce((a, t) => a + (assessment.composition.rows[t]?.count || 0), 0)),
          { bold: true, size: 9, align: AlignmentType.CENTER, shading: 'F1F5F9', font }
        ),
        makeCell(String(totalQ), { bold: true, size: 9, align: AlignmentType.CENTER, shading: 'F1F5F9', font }),
        makeCell(String(totalW), { bold: true, size: 9, align: AlignmentType.CENTER, shading: 'F1F5F9', font }),
        makeCell('100%', { bold: true, size: 9, align: AlignmentType.CENTER, shading: 'F1F5F9', font }),
      ],
    }),
  ];

  const diffRows = [
    new TableRow({
      children: ['Tingkat Kesulitan', 'Target (%)', 'Aktual (Butir)', 'Aktual (%)'].map((h) =>
        makeCell(h, { bold: true, size: 9, align: AlignmentType.CENTER, shading: 'E2E8F0', font })
      ),
    }),
    ...DIFFICULTY_LEVELS.map((d) => {
      const count = numbered.filter((q) => q.difficulty === d).length;
      return new TableRow({
        children: [
          makeCell(d, { size: 9, font }),
          makeCell(`${assessment.quality.difficultyPercent[d] ?? 0}%`, { size: 9, align: AlignmentType.CENTER, font }),
          makeCell(String(count), { size: 9, align: AlignmentType.CENTER, bold: true, font }),
          makeCell(totalQ > 0 ? `${Math.round((count / totalQ) * 100)}%` : '0%', {
            size: 9,
            align: AlignmentType.CENTER,
            font,
          }),
        ],
      });
    }),
  ];

  const cogRows = [
    new TableRow({
      children: ['Level Kognitif', 'Kategori', 'Target (%)', 'Aktual (Butir)', 'Aktual (%)'].map((h) =>
        makeCell(h, { bold: true, size: 9, align: AlignmentType.CENTER, shading: 'E2E8F0', font })
      ),
    }),
    ...COGNITIVE_LEVELS.map((c) => {
      const count = numbered.filter((q) => q.cognitiveLevel === c.code).length;
      return new TableRow({
        children: [
          makeCell(`${c.code} — ${c.label}`, { size: 9, font }),
          makeCell(c.category, { size: 9, align: AlignmentType.CENTER, font }),
          makeCell(`${assessment.quality.cognitivePercent[c.code] ?? 0}%`, { size: 9, align: AlignmentType.CENTER, font }),
          makeCell(String(count), { size: 9, align: AlignmentType.CENTER, bold: true, font }),
          makeCell(totalQ > 0 ? `${Math.round((count / totalQ) * 100)}%` : '0%', {
            size: 9,
            align: AlignmentType.CENTER,
            font,
          }),
        ],
      });
    }),
  ];

  return [
    ...buildDocxKop(assessment, settings, 'Rekapitulasi Komposisi Soal', font, crestBytes),
    buildDocxIdentityTable(assessment, font),
    new Paragraph({ spacing: { before: 160, after: 60 }, children: [new TextRun({ text: 'A. Distribusi Bentuk Soal', bold: true, size: 20, font })] }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: typeRows }),
    new Paragraph({ spacing: { before: 160, after: 60 }, children: [new TextRun({ text: 'B. Distribusi Tingkat Kesulitan', bold: true, size: 20, font })] }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: diffRows }),
    new Paragraph({ spacing: { before: 160, after: 60 }, children: [new TextRun({ text: 'C. Distribusi Level Kognitif (Taksonomi Bloom Revisi)', bold: true, size: 20, font })] }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: cogRows }),
    buildDocxSignature(assessment, settings, font),
  ];
}

function buildDocxValidasiBlocks(
  assessment: Assessment,
  numbered: NumberedQuestion[],
  settings: SchoolSettings,
  font: string,
  crestBytes: Uint8Array | null
): (Paragraph | Table)[] {
  const s = assessment.validationSummary;
  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: ['No', 'Bentuk', 'Status', 'Catatan Validasi', 'Saran Perbaikan'].map((h, i) =>
        makeCell(h, {
          bold: true,
          size: 8.5,
          widthPct: [7, 13, 16, 34, 30][i],
          align: AlignmentType.CENTER,
          shading: 'E2E8F0',
          font,
        })
      ),
    }),
    ...numbered.map(
      (q) =>
        new TableRow({
          children: [
            makeCell(String(q.displayNumber), { size: 8.5, align: AlignmentType.CENTER, bold: true, font }),
            makeCell(QUESTION_TYPE_META[q.type].shortLabel, { size: 8.5, align: AlignmentType.CENTER, font }),
            makeCell(q.validation?.status || 'Belum divalidasi', { size: 8.5, align: AlignmentType.CENTER, bold: true, font }),
            makeCell(q.validation?.catatan || '-', { size: 8.5, font }),
            makeCell(q.validation?.saranPerbaikan || '-', { size: 8.5, font }),
          ],
        })
    ),
  ];

  return [
    ...buildDocxKop(assessment, settings, 'Laporan Hasil Validasi Soal', font, crestBytes),
    buildDocxIdentityTable(assessment, font),
    new Paragraph({
      spacing: { before: 140, after: 80 },
      children: [
        new TextRun({
          text: s
            ? `Ringkasan: ${s.ringkasan} (Sesuai: ${s.sesuaiCount}, Perlu diperiksa: ${s.perluDiperiksaCount}, Perlu diperbaiki: ${s.perluDiperbaikiCount})`
            : 'Validasi otomatis AI belum dijalankan untuk seluruh soal.',
          size: 19,
          font,
        }),
      ],
    }),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }),
    buildDocxSignature(assessment, settings, font),
  ];
}

export async function exportToDocx(
  assessment: Assessment,
  questions: Question[],
  settings: SchoolSettings,
  docType: ExportDocType
): Promise<void> {
  const numbered = sortAndNumberQuestions(questions);
  const prefs = assessment.exportPrefs;
  const font = prefs.fontFamily || 'Times New Roman';
  const fontSize = prefs.fontSizePt || 11;
  const crestBytes = prefs.includeLogo ? await fetchCrestBytes() : null;

  let children: (Paragraph | Table)[] = [];
  if (docType === 'naskah') {
    children = buildDocxNaskahBlocks(assessment, numbered, settings, font, fontSize, crestBytes);
  } else if (docType === 'kisikisi') {
    children = buildDocxKisiKisiBlocks(assessment, numbered, settings, font, crestBytes);
  } else if (docType === 'kunci') {
    children = buildDocxKunciBlocks(assessment, numbered, settings, font, crestBytes, true);
  } else if (docType === 'penskoran') {
    children = buildDocxKunciBlocks(assessment, numbered, settings, font, crestBytes, false);
  } else if (docType === 'kartu') {
    children = buildDocxKartuBlocks(assessment, numbered, settings, font, crestBytes);
  } else if (docType === 'rekap') {
    children = buildDocxRekapBlocks(assessment, numbered, settings, font, crestBytes);
  } else if (docType === 'validasi') {
    children = buildDocxValidasiBlocks(assessment, numbered, settings, font, crestBytes);
  } else {
    children = [
      ...buildDocxNaskahBlocks(assessment, numbered, settings, font, fontSize, crestBytes),
      new Paragraph({ children: [new PageBreak()] }),
      ...buildDocxKisiKisiBlocks(assessment, numbered, settings, font, crestBytes),
      new Paragraph({ children: [new PageBreak()] }),
      ...buildDocxKunciBlocks(assessment, numbered, settings, font, crestBytes, true),
      new Paragraph({ children: [new PageBreak()] }),
      ...buildDocxRekapBlocks(assessment, numbered, settings, font, crestBytes),
      new Paragraph({ children: [new PageBreak()] }),
      ...buildDocxValidasiBlocks(assessment, numbered, settings, font, crestBytes),
      new Paragraph({ children: [new PageBreak()] }),
      ...buildDocxKartuBlocks(assessment, numbered, settings, font, crestBytes),
    ];
  }

  const doc = new Document({
    creator: assessment.identity.authorName || 'SMP Negeri 2 Darmaraja',
    title: `${DOC_TYPE_LABELS[docType]} - ${assessment.identity.subject}`,
    sections: [
      {
        properties: {
          page: {
            size: {
              width: mmToTwip(210),
              height: mmToTwip(297),
            },
            margin: {
              top: mmToTwip(prefs.marginTopMm || 15),
              bottom: mmToTwip(prefs.marginBottomMm || 15),
              left: mmToTwip(prefs.marginLeftMm || 18),
              right: mmToTwip(prefs.marginRightMm || 15),
            },
          },
        },
        headers: prefs.includeHeaderFooter
          ? {
              default: new Header({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: `${SCHOOL_OFFICIAL.schoolName} · ${assessment.identity.subject} · Kelas ${assessment.identity.grade} (${assessment.identity.academicYear})`,
                        size: 15,
                        color: '64748B',
                        font,
                      }),
                    ],
                  }),
                ],
              }),
            }
          : undefined,
        footers:
          prefs.includeHeaderFooter || prefs.includePageNumbers
            ? {
                default: new Footer({
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [
                        new TextRun({
                          text: `${DOC_TYPE_LABELS[docType]}  |  Halaman `,
                          size: 16,
                          color: '64748B',
                          font,
                        }),
                        new TextRun({
                          children: [PageNumber.CURRENT],
                          size: 16,
                          color: '334155',
                          font,
                        }),
                        new TextRun({
                          text: ' dari ',
                          size: 16,
                          color: '64748B',
                          font,
                        }),
                        new TextRun({
                          children: [PageNumber.TOTAL_PAGES],
                          size: 16,
                          color: '334155',
                          font,
                        }),
                      ],
                    }),
                  ],
                }),
              }
            : undefined,
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, buildFileName(assessment, docType, 'docx'));
}

// ============================================================================
// 2. PDF (.PDF) EXPORTER (jsPDF + autoTable)
// ============================================================================
function pdfFontFor(family: string): 'times' | 'helvetica' {
  if (family === 'Arial' || family === 'Calibri') return 'helvetica';
  return 'times';
}

function drawPdfKop(
  pdf: jsPDF,
  assessment: Assessment,
  settings: SchoolSettings,
  subtitle: string,
  marginLeft: number,
  marginRight: number,
  startY: number,
  crestDataUrl: string | null
): number {
  const kop = getKopStrings(settings);
  const pageW = pdf.internal.pageSize.getWidth();
  const centerX = crestDataUrl ? (marginLeft + 18 + (pageW - marginRight)) / 2 : pageW / 2;
  const font = pdfFontFor(assessment.exportPrefs.fontFamily);

  if (crestDataUrl && assessment.exportPrefs.includeLogo) {
    try {
      pdf.addImage(crestDataUrl, 'PNG', marginLeft, startY, 15.3, 18);
    } catch {
      // Ignore if unsupported format
    }
  }

  let y = startY + 3.5;
  pdf.setFont(font, 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(10.5);
  pdf.text(kop.gov, centerX, y, { align: 'center' });
  y += 4.3;
  pdf.text(kop.dept, centerX, y, { align: 'center' });
  y += 5.2;
  pdf.setFontSize(13.5);
  pdf.setTextColor(11, 31, 58);
  pdf.text(kop.school, centerX, y, { align: 'center' });
  y += 4.2;
  pdf.setFont(font, 'italic');
  pdf.setFontSize(8.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(kop.address, centerX, y, { align: 'center' });
  y += 2.5;

  pdf.setDrawColor(11, 31, 58);
  pdf.setLineWidth(0.8);
  pdf.line(marginLeft, y, pageW - marginRight, y);
  pdf.setLineWidth(0.25);
  pdf.line(marginLeft, y + 1, pageW - marginRight, y + 1);
  y += 6.5;

  pdf.setFont(font, 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(11.5);
  pdf.text((assessment.identity.fullDocumentTitle || 'ASESMEN SUMATIF AKHIR').toUpperCase(), pageW / 2, y, {
    align: 'center',
  });
  y += 4.8;
  pdf.setFontSize(10);
  pdf.setTextColor(30, 64, 175);
  pdf.text(subtitle.toUpperCase(), pageW / 2, y, { align: 'center' });
  pdf.setTextColor(15, 23, 42);
  y += 5;

  return y;
}

function drawPdfIdentity(
  pdf: jsPDF,
  assessment: Assessment,
  marginLeft: number,
  marginRight: number,
  y: number
): number {
  const id = assessment.identity;
  autoTable(pdf, {
    startY: y,
    margin: { left: marginLeft, right: marginRight },
    theme: 'plain',
    styles: { font: pdfFontFor(assessment.exportPrefs.fontFamily), fontSize: 9.5, cellPadding: 1.2 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 32 },
      1: { cellWidth: 62 },
      2: { fontStyle: 'bold', cellWidth: 28 },
    },
    body: [
      ['Mata Pelajaran', `: ${id.subject}`, 'Hari / Tanggal', `: ${formatIndonesianDate(id.examDate)}`],
      ['Kelas / Semester', `: ${id.grade} / ${id.semester}`, 'Alokasi Waktu', `: ${id.timeAllocation}`],
      ['Tahun Ajaran', `: ${id.academicYear}`, 'Kurikulum', `: ${id.curriculum}`],
      ['Penyusun', `: ${id.authorName || '-'}`, 'Jumlah Soal', `: ${assessment.questionCount || id.targetQuestionCount} butir`],
    ],
  });
  return ((pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 20) + 3;
}

function appendPdfNaskah(
  pdf: jsPDF,
  assessment: Assessment,
  numbered: NumberedQuestion[],
  settings: SchoolSettings,
  crestDataUrl: string | null
) {
  const p = assessment.exportPrefs;
  const ml = p.marginLeftMm || 18;
  const mr = p.marginRightMm || 15;
  const mt = p.marginTopMm || 15;
  const mb = p.marginBottomMm || 15;
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const usableW = pageW - ml - mr;
  const font = pdfFontFor(p.fontFamily);
  const fs = p.fontSizePt || 10.5;

  let y = drawPdfKop(pdf, assessment, settings, 'Naskah Soal Asesmen', ml, mr, mt, crestDataUrl);
  y = drawPdfIdentity(pdf, assessment, ml, mr, y);

  pdf.setDrawColor(148, 163, 184);
  pdf.setLineWidth(0.3);
  pdf.line(ml, y, pageW - mr, y);
  y += 4.5;

  pdf.setFont(font, 'bold');
  pdf.setFontSize(9.5);
  pdf.text('PETUNJUK UMUM:', ml, y);
  y += 4;
  pdf.setFont(font, 'normal');
  for (let i = 0; i < assessment.identity.generalInstructions.length; i++) {
    const lines = pdf.splitTextToSize(`${i + 1}. ${assessment.identity.generalInstructions[i]}`, usableW - 4);
    pdf.text(lines, ml + 2, y);
    y += lines.length * 4;
  }
  pdf.line(ml, y + 1, pageW - mr, y + 1);
  y += 6;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - mb - 6) {
      pdf.addPage();
      y = mt + 4;
    }
  };

  for (const g of groupNumberedByType(numbered)) {
    const meta = QUESTION_TYPE_META[g.type];
    const instr = assessment.identity.sectionInstructions?.[g.type] || meta.defaultInstruction;
    ensureSpace(16);
    pdf.setFont(font, 'bold');
    pdf.setFontSize(fs + 0.5);
    pdf.setTextColor(11, 31, 58);
    pdf.text(`${meta.roman}. ${meta.heading}`, ml, y);
    y += 4.5;
    pdf.setFont(font, 'italic');
    pdf.setFontSize(fs - 1);
    pdf.setTextColor(51, 65, 85);
    const iLines = pdf.splitTextToSize(instr, usableW);
    pdf.text(iLines, ml, y);
    y += iLines.length * 4 + 2;
    pdf.setTextColor(15, 23, 42);

    for (const q of g.items) {
      if (q.stimulus.trim()) {
        const sLines = pdf.splitTextToSize(q.stimulus.trim(), usableW - 6);
        const boxH = sLines.length * 4.1 + 4;
        ensureSpace(boxH + 10);
        pdf.setFillColor(248, 250, 252);
        pdf.setDrawColor(203, 213, 225);
        pdf.rect(ml + 4, y - 2.5, usableW - 4, boxH, 'FD');
        pdf.setFont(font, 'normal');
        pdf.setFontSize(fs - 0.8);
        pdf.text(sLines, ml + 6.5, y + 1);
        y += boxH + 1.5;
      }

      const qLines = pdf.splitTextToSize(q.questionText || '-', usableW - 8);
      ensureSpace(qLines.length * 4.4 + 12);
      pdf.setFont(font, 'bold');
      pdf.setFontSize(fs);
      pdf.text(`${q.displayNumber}.`, ml, y);
      pdf.setFont(font, 'normal');
      pdf.text(qLines, ml + 8, y);
      y += qLines.length * 4.4 + 1;

      if (q.type === 'PG' || q.type === 'PGK') {
        const prefix = q.type === 'PGK' ? '[ ] ' : '';
        for (const opt of q.options) {
          const oLines = pdf.splitTextToSize(`${prefix}${opt.key}. ${opt.text}`, usableW - 12);
          ensureSpace(oLines.length * 4.1 + 1);
          pdf.text(oLines, ml + 10, y);
          y += oLines.length * 4.1 + 0.5;
        }
        y += 2;
      } else if (q.type === 'BS') {
        ensureSpace(6);
        pdf.setFontSize(fs - 0.5);
        pdf.text('[   ] Benar        [   ] Salah', ml + 10, y + 1);
        y += 6.5;
      } else if (q.type === 'MENJODOHKAN') {
        const maxR = Math.max(q.matchingLeft.length, q.matchingRight.length);
        const body = [];
        for (let r = 0; r < maxR; r++) {
          body.push([
            q.matchingLeft[r]?.id || '',
            q.matchingLeft[r]?.text || '',
            q.matchingRight[r]?.id || '',
            q.matchingRight[r]?.text || '',
          ]);
        }
        autoTable(pdf, {
          startY: y,
          margin: { left: ml + 8, right: mr },
          styles: { font, fontSize: 9, cellPadding: 1.8, lineColor: [100, 116, 139], lineWidth: 0.2 },
          headStyles: { fillColor: [226, 232, 240], textColor: [15, 23, 42], fontStyle: 'bold' },
          head: [['No', 'Kolom A (Pernyataan)', 'Kode', 'Kolom B (Pasangan)']],
          body,
        });
        y = ((pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 20) + 4;
      } else if (q.type === 'ISIAN') {
        ensureSpace(7);
        pdf.text('Jawaban: ...................................................................', ml + 10, y + 1.5);
        y += 7;
      } else if (q.type === 'URAIAN') {
        ensureSpace(7);
        pdf.setFont(font, 'italic');
        pdf.setFontSize(fs - 1);
        pdf.text(`(Bobot maksimal: ${q.weight} poin)`, ml + 10, y + 1);
        pdf.setFont(font, 'normal');
        y += 6.5;
      }
    }
  }
}

export async function exportToPdf(
  assessment: Assessment,
  questions: Question[],
  settings: SchoolSettings,
  docType: ExportDocType
): Promise<void> {
  const numbered = sortAndNumberQuestions(questions);
  const p = assessment.exportPrefs;
  const ml = p.marginLeftMm || 18;
  const mr = p.marginRightMm || 15;
  const mt = p.marginTopMm || 15;
  const font = pdfFontFor(p.fontFamily);
  const crestDataUrl = p.includeLogo ? await fetchCrestDataUrl() : null;

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const renderSection = (kind: Exclude<ExportDocType, 'paket_lengkap'>, isFirst: boolean) => {
    if (!isFirst) pdf.addPage();
    if (kind === 'naskah') {
      appendPdfNaskah(pdf, assessment, numbered, settings, crestDataUrl);
      return;
    }
    if (kind === 'kisikisi') {
      let y = drawPdfKop(pdf, assessment, settings, 'Kisi-Kisi Penulisan Soal', ml, mr, mt, crestDataUrl);
      y = drawPdfIdentity(pdf, assessment, ml, mr, y);
      autoTable(pdf, {
        startY: y,
        margin: { left: ml, right: mr },
        styles: { font, fontSize: 8, cellPadding: 1.8, lineColor: [100, 116, 139], lineWidth: 0.2 },
        headStyles: { fillColor: [11, 31, 58], textColor: 255, fontStyle: 'bold', halign: 'center' },
        head: [['No', 'Tujuan Pembelajaran', 'Materi', 'Indikator Soal', 'Level', 'Bentuk', 'No. Soal', 'Kesulitan']],
        body: numbered.map((q, i) => [
          i + 1,
          q.tujuanPembelajaran || '-',
          q.materi || '-',
          q.indikatorSoal || '-',
          q.cognitiveLevel,
          QUESTION_TYPE_META[q.type].shortLabel,
          q.displayNumber,
          q.difficulty,
        ]),
      });
      return;
    }
    if (kind === 'kunci' || kind === 'penskoran') {
      const totalScore = round1(numbered.reduce((a, q) => a + (Number(q.weight) || 0), 0));
      let y = drawPdfKop(
        pdf,
        assessment,
        settings,
        kind === 'kunci' ? 'Kunci Jawaban & Pedoman Penskoran' : 'Pedoman Penskoran & Rubrik Uraian',
        ml,
        mr,
        mt,
        crestDataUrl
      );
      y = drawPdfIdentity(pdf, assessment, ml, mr, y);
      autoTable(pdf, {
        startY: y,
        margin: { left: ml, right: mr },
        styles: { font, fontSize: 8.5, cellPadding: 1.8, lineColor: [100, 116, 139], lineWidth: 0.2 },
        headStyles: { fillColor: [11, 31, 58], textColor: 255, fontStyle: 'bold' },
        head: [['No', 'Bentuk', 'Kunci / Jawaban Ideal', 'Skor', 'Pedoman Penskoran']],
        body: [
          ...numbered.map((q) => [
            q.displayNumber,
            QUESTION_TYPE_META[q.type].shortLabel,
            formatAnswerKeyText(q),
            q.weight,
            formatScoringGuideText(q),
          ]),
          ['', '', 'TOTAL SKOR MAKSIMAL', totalScore, `Nilai = (Skor / ${totalScore || 100}) × 100`],
        ],
      });
      return;
    }
    if (kind === 'kartu') {
      let y = drawPdfKop(pdf, assessment, settings, 'Kartu Soal Asesmen Sumatif', ml, mr, mt, crestDataUrl);
      numbered.forEach((q, idx) => {
        if (idx > 0 && y > 215) {
          pdf.addPage();
          y = mt + 4;
        }
        const rumusan = [
          q.stimulus ? `[Stimulus] ${q.stimulus}` : '',
          q.questionText,
          ...(q.type === 'PG' || q.type === 'PGK' ? q.options.map((o) => `${o.key}. ${o.text}`) : []),
        ]
          .filter(Boolean)
          .join('\n');
        autoTable(pdf, {
          startY: y,
          margin: { left: ml, right: mr },
          styles: { font, fontSize: 8, cellPadding: 1.8, lineColor: [71, 85, 105], lineWidth: 0.2 },
          headStyles: { fillColor: [11, 31, 58], textColor: 255, fontStyle: 'bold', halign: 'center' },
          head: [[{ content: `KARTU SOAL NO. ${q.displayNumber} — ${settings.schoolName || SCHOOL_OFFICIAL.schoolName}`, colSpan: 4 }]],
          body: [
            ['Mata Pelajaran', assessment.identity.subject, 'Kelas / Semester', `${assessment.identity.grade} / ${assessment.identity.semester}`],
            ['Tahun Ajaran', assessment.identity.academicYear, 'Bentuk Soal', QUESTION_TYPE_META[q.type].label],
            ['Level Kognitif', q.cognitiveLevel, 'Kesulitan', q.difficulty],
            ['Tujuan Pemb.', { content: q.tujuanPembelajaran || '-', colSpan: 3 }],
            ['Materi', q.materi || '-', 'Sumber Materi', q.sourceReference || '-'],
            ['Indikator Soal', { content: q.indikatorSoal || '-', colSpan: 3 }],
            [{ content: `Rumusan Soal:\n${rumusan}`, colSpan: 4 }],
            ['Kunci Jawaban', formatAnswerKeyText(q), 'Penskoran', formatScoringGuideText(q)],
          ],
        });
        y = ((pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 60) + 6;
      });
      return;
    }
    if (kind === 'rekap') {
      const totalQ = numbered.length;
      const totalW = round1(numbered.reduce((a, q) => a + (Number(q.weight) || 0), 0));
      let y = drawPdfKop(pdf, assessment, settings, 'Rekapitulasi Komposisi Soal', ml, mr, mt, crestDataUrl);
      y = drawPdfIdentity(pdf, assessment, ml, mr, y);
      autoTable(pdf, {
        startY: y,
        margin: { left: ml, right: mr },
        styles: { font, fontSize: 9, cellPadding: 2 },
        headStyles: { fillColor: [11, 31, 58], textColor: 255 },
        head: [['Bentuk Soal', 'Target', 'Aktual', 'Total Bobot', 'Proporsi']],
        body: [
          ...QUESTION_TYPE_ORDER.map((t) => {
            const list = numbered.filter((q) => q.type === t);
            const w = round1(list.reduce((a, q) => a + (Number(q.weight) || 0), 0));
            return [
              QUESTION_TYPE_META[t].label,
              assessment.composition.rows[t]?.count || 0,
              list.length,
              w,
              totalQ > 0 ? `${Math.round((list.length / totalQ) * 100)}%` : '0%',
            ];
          }),
          ['TOTAL', '', totalQ, totalW, '100%'],
        ],
      });
      y = ((pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 40) + 6;
      autoTable(pdf, {
        startY: y,
        margin: { left: ml, right: mr },
        styles: { font, fontSize: 9, cellPadding: 2 },
        headStyles: { fillColor: [30, 64, 175], textColor: 255 },
        head: [['Tingkat Kesulitan', 'Target (%)', 'Aktual (Butir)', 'Aktual (%)']],
        body: DIFFICULTY_LEVELS.map((d) => {
          const c = numbered.filter((q) => q.difficulty === d).length;
          return [d, `${assessment.quality.difficultyPercent[d] ?? 0}%`, c, totalQ > 0 ? `${Math.round((c / totalQ) * 100)}%` : '0%'];
        }),
      });
      y = ((pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 30) + 6;
      autoTable(pdf, {
        startY: y,
        margin: { left: ml, right: mr },
        styles: { font, fontSize: 9, cellPadding: 2 },
        headStyles: { fillColor: [30, 64, 175], textColor: 255 },
        head: [['Level Kognitif', 'Kategori', 'Target (%)', 'Aktual (Butir)', 'Aktual (%)']],
        body: COGNITIVE_LEVELS.map((l) => {
          const c = numbered.filter((q) => q.cognitiveLevel === l.code).length;
          return [
            `${l.code} — ${l.label}`,
            l.category,
            `${assessment.quality.cognitivePercent[l.code] ?? 0}%`,
            c,
            totalQ > 0 ? `${Math.round((c / totalQ) * 100)}%` : '0%',
          ];
        }),
      });
      return;
    }
    if (kind === 'validasi') {
      let y = drawPdfKop(pdf, assessment, settings, 'Laporan Hasil Validasi Soal', ml, mr, mt, crestDataUrl);
      y = drawPdfIdentity(pdf, assessment, ml, mr, y);
      autoTable(pdf, {
        startY: y,
        margin: { left: ml, right: mr },
        styles: { font, fontSize: 8.2, cellPadding: 1.8 },
        headStyles: { fillColor: [11, 31, 58], textColor: 255 },
        head: [['No', 'Bentuk', 'Status', 'Catatan Validasi', 'Saran Perbaikan']],
        body: numbered.map((q) => [
          q.displayNumber,
          QUESTION_TYPE_META[q.type].shortLabel,
          q.validation?.status || 'Belum divalidasi',
          q.validation?.catatan || '-',
          q.validation?.saranPerbaikan || '-',
        ]),
      });
    }
  };

  if (docType === 'paket_lengkap') {
    const seq: Exclude<ExportDocType, 'paket_lengkap'>[] = [
      'naskah',
      'kisikisi',
      'kunci',
      'rekap',
      'validasi',
      'kartu',
    ];
    seq.forEach((s, i) => renderSection(s, i === 0));
  } else {
    renderSection(docType, true);
  }

  // Page numbers & running footer
  const totalPages = pdf.getNumberOfPages();
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    if (p.includeHeaderFooter) {
      pdf.setFont(font, 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        `${SCHOOL_OFFICIAL.schoolName} · ${assessment.identity.subject} · Kls ${assessment.identity.grade} (${assessment.identity.academicYear})`,
        ml,
        pageH - 7
      );
    }
    if (p.includePageNumbers) {
      pdf.setFont(font, 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(71, 85, 105);
      pdf.text(`Halaman ${i} / ${totalPages}`, pageW - mr, pageH - 7, { align: 'right' });
    }
  }

  pdf.save(buildFileName(assessment, docType, 'pdf'));
}

// ============================================================================
// 3. MICROSOFT EXCEL (.XLSX) EXPORTER (ExcelJS)
// ============================================================================
function styleSheetKop(
  ws: ExcelJS.Worksheet,
  assessment: Assessment,
  settings: SchoolSettings,
  subtitle: string,
  colCount: number
) {
  const kop = getKopStrings(settings);
  const lastCol = ws.getColumn(colCount).letter;
  const lines = [
    kop.gov,
    kop.dept,
    kop.school,
    kop.address,
    `${assessment.identity.fullDocumentTitle} — ${subtitle.toUpperCase()}`,
    `Mapel: ${assessment.identity.subject} | Kelas ${assessment.identity.grade} / Semester ${assessment.identity.semester} | TA ${assessment.identity.academicYear}`,
  ];
  lines.forEach((text, i) => {
    const r = i + 1;
    ws.mergeCells(`A${r}:${lastCol}${r}`);
    const cell = ws.getCell(`A${r}`);
    cell.value = text;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.font = {
      name: 'Calibri',
      size: i === 2 ? 13 : i === 4 ? 11 : i === 3 ? 9 : 10,
      bold: i !== 3 && i !== 5,
      italic: i === 3,
      color: { argb: i === 2 ? 'FF0B1F3A' : i === 4 ? 'FF1E40AF' : 'FF1E293B' },
    };
  });
  ws.addRow([]);
}

function styleTableHeader(row: ExcelJS.Row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1F3A' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF334155' } },
      bottom: { style: 'thin', color: { argb: 'FF334155' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });
}

function styleDataRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10 };
    cell.alignment = { vertical: 'top', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
}

export async function exportToXlsx(
  assessment: Assessment,
  questions: Question[],
  settings: SchoolSettings,
  docType: ExportDocType
): Promise<void> {
  const numbered = sortAndNumberQuestions(questions);
  const wb = new ExcelJS.Workbook();
  wb.creator = assessment.identity.authorName || 'SMP Negeri 2 Darmaraja';
  wb.created = new Date();

  const addKisiKisi = () => {
    const ws = wb.addWorksheet('Kisi-Kisi Soal');
    ws.columns = [
      { width: 6 },
      { width: 30 },
      { width: 20 },
      { width: 38 },
      { width: 10 },
      { width: 18 },
      { width: 10 },
      { width: 13 },
      { width: 22 },
    ];
    styleSheetKop(ws, assessment, settings, 'Kisi-Kisi Soal', 9);
    styleTableHeader(
      ws.addRow([
        'No',
        'Tujuan Pembelajaran',
        'Materi',
        'Indikator Soal',
        'Level',
        'Bentuk Soal',
        'No. Soal',
        'Kesulitan',
        'Sumber Materi',
      ])
    );
    numbered.forEach((q, i) => {
      const r = ws.addRow([
        i + 1,
        q.tujuanPembelajaran || '-',
        q.materi || '-',
        q.indikatorSoal || '-',
        q.cognitiveLevel,
        QUESTION_TYPE_META[q.type].label,
        q.displayNumber,
        q.difficulty,
        q.sourceReference || '-',
      ]);
      styleDataRow(r);
    });
  };

  const addKunci = () => {
    const ws = wb.addWorksheet('Kunci & Penskoran');
    ws.columns = [
      { width: 9 },
      { width: 18 },
      { width: 40 },
      { width: 12 },
      { width: 42 },
      { width: 32 },
    ];
    styleSheetKop(ws, assessment, settings, 'Kunci Jawaban & Pedoman Penskoran', 6);
    styleTableHeader(
      ws.addRow(['No. Soal', 'Bentuk Soal', 'Kunci / Jawaban Ideal', 'Skor Maks.', 'Pedoman Penskoran', 'Pembahasan'])
    );
    numbered.forEach((q) => {
      const r = ws.addRow([
        q.displayNumber,
        QUESTION_TYPE_META[q.type].label,
        formatAnswerKeyText(q),
        Number(q.weight) || 0,
        formatScoringGuideText(q),
        q.explanation || '-',
      ]);
      styleDataRow(r);
    });
    const lastDataRow = 8 + numbered.length;
    const totalRow = ws.addRow([
      '',
      '',
      'TOTAL SKOR MAKSIMAL',
      numbered.length > 0 ? { formula: `SUM(D9:D${lastDataRow})` } : 0,
      'Nilai Akhir = (Skor Perolehan / Total Skor Maksimal) × 100',
      '',
    ]);
    styleDataRow(totalRow);
    totalRow.getCell(3).font = { bold: true };
    totalRow.getCell(4).font = { bold: true };
  };

  const addNaskah = () => {
    const ws = wb.addWorksheet('Bank Naskah Soal');
    ws.columns = [
      { width: 8 },
      { width: 18 },
      { width: 30 },
      { width: 45 },
      { width: 36 },
      { width: 24 },
      { width: 10 },
      { width: 12 },
      { width: 10 },
    ];
    styleSheetKop(ws, assessment, settings, 'Daftar Naskah Soal', 9);
    styleTableHeader(
      ws.addRow(['No', 'Bentuk', 'Stimulus', 'Pertanyaan / Pernyataan', 'Pilihan / Pasangan', 'Kunci Jawaban', 'Level', 'Kesulitan', 'Bobot'])
    );
    numbered.forEach((q) => {
      let opts = '-';
      if (q.type === 'PG' || q.type === 'PGK') {
        opts = q.options.map((o) => `${o.key}. ${o.text}`).join('\n');
      } else if (q.type === 'MENJODOHKAN') {
        opts = `A: ${q.matchingLeft.map((m) => `${m.id}. ${m.text}`).join('; ')}\nB: ${q.matchingRight
          .map((m) => `${m.id}. ${m.text}`)
          .join('; ')}`;
      }
      const r = ws.addRow([
        q.displayNumber,
        QUESTION_TYPE_META[q.type].label,
        q.stimulus || '-',
        q.questionText,
        opts,
        formatAnswerKeyText(q),
        q.cognitiveLevel,
        q.difficulty,
        Number(q.weight) || 0,
      ]);
      styleDataRow(r);
    });
  };

  const addRekap = () => {
    const ws = wb.addWorksheet('Rekap Komposisi');
    ws.columns = [{ width: 28 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }];
    styleSheetKop(ws, assessment, settings, 'Rekapitulasi Komposisi Soal', 5);
    styleTableHeader(ws.addRow(['Bentuk Soal', 'Target', 'Aktual', 'Total Bobot', 'Proporsi (%)']));
    const totalQ = numbered.length;
    QUESTION_TYPE_ORDER.forEach((t) => {
      const list = numbered.filter((q) => q.type === t);
      const w = round1(list.reduce((a, q) => a + (Number(q.weight) || 0), 0));
      styleDataRow(
        ws.addRow([
          QUESTION_TYPE_META[t].label,
          assessment.composition.rows[t]?.count || 0,
          list.length,
          w,
          totalQ > 0 ? Math.round((list.length / totalQ) * 100) : 0,
        ])
      );
    });
    ws.addRow([]);
    styleTableHeader(ws.addRow(['Tingkat Kesulitan', 'Target (%)', 'Aktual', 'Aktual (%)', '']));
    DIFFICULTY_LEVELS.forEach((d) => {
      const c = numbered.filter((q) => q.difficulty === d).length;
      styleDataRow(
        ws.addRow([
          d,
          assessment.quality.difficultyPercent[d] ?? 0,
          c,
          totalQ > 0 ? Math.round((c / totalQ) * 100) : 0,
          '',
        ])
      );
    });
    ws.addRow([]);
    styleTableHeader(ws.addRow(['Level Kognitif', 'Kategori', 'Target (%)', 'Aktual', 'Aktual (%)']));
    COGNITIVE_LEVELS.forEach((l) => {
      const c = numbered.filter((q) => q.cognitiveLevel === l.code).length;
      styleDataRow(
        ws.addRow([
          `${l.code} — ${l.label}`,
          l.category,
          assessment.quality.cognitivePercent[l.code] ?? 0,
          c,
          totalQ > 0 ? Math.round((c / totalQ) * 100) : 0,
        ])
      );
    });
  };

  const addValidasi = () => {
    const ws = wb.addWorksheet('Laporan Validasi');
    ws.columns = [
      { width: 8 },
      { width: 14 },
      { width: 18 },
      { width: 38 },
      { width: 36 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
    ];
    styleSheetKop(ws, assessment, settings, 'Laporan Hasil Validasi Soal', 8);
    styleTableHeader(
      ws.addRow(['No', 'Bentuk', 'Status', 'Catatan', 'Saran Perbaikan', 'ATP/TP', 'Materi', 'Kunci'])
    );
    numbered.forEach((q) => {
      const ch = q.validation?.checks;
      styleDataRow(
        ws.addRow([
          q.displayNumber,
          QUESTION_TYPE_META[q.type].shortLabel,
          q.validation?.status || 'Belum divalidasi',
          q.validation?.catatan || '-',
          q.validation?.saranPerbaikan || '-',
          ch ? (ch.kesesuaianAtp ? 'Ya' : 'Tidak') : '-',
          ch ? (ch.kesesuaianMateri ? 'Ya' : 'Tidak') : '-',
          ch ? (ch.ketepatanKunci ? 'Ya' : 'Tidak') : '-',
        ])
      );
    });
  };

  if (docType === 'kisikisi') addKisiKisi();
  else if (docType === 'kunci' || docType === 'penskoran') addKunci();
  else if (docType === 'rekap') addRekap();
  else if (docType === 'validasi') addValidasi();
  else if (docType === 'naskah' || docType === 'kartu') {
    addNaskah();
    addKisiKisi();
  } else {
    addNaskah();
    addKisiKisi();
    addKunci();
    addRekap();
    addValidasi();
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, buildFileName(assessment, docType, 'xlsx'));
}
