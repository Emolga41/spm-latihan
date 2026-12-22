// The single source of truth for SPM (KSSM) subjects, chapters and paper formats.

const ch = (id, bm, en) => {
  const [, form, no] = id.match(/^F(\d)-(\d+)$/);
  return { id, form: +form, no: +no, bm, en };
};

const ALL = { bm: "Jawab semua soalan.", en: "Answer all questions." };

export const SUBJECTS = [
  {
    id: "addmath",
    letter: "A",
    code: "3472",
    bm: "Matematik Tambahan",
    en: "Additional Mathematics",
    difficulty: { R: 5, S: 3, T: 2 },
    refPages: 3,
    // Order matters: the paper code stores chapters by position. Only ever append.
    chapters: [
      ch("F4-1", "Fungsi", "Functions"),
      ch("F4-2", "Fungsi Kuadratik", "Quadratic Functions"),
      ch("F4-3", "Sistem Persamaan", "Systems of Equations"),
      ch("F4-4", "Indeks, Surd dan Logaritma", "Indices, Surds and Logarithms"),
      ch("F4-5", "Janjang", "Progressions"),
      ch("F4-6", "Hukum Linear", "Linear Law"),
      ch("F4-7", "Geometri Koordinat", "Coordinate Geometry"),
      ch("F4-8", "Vektor", "Vectors"),
      ch("F4-9", "Penyelesaian Segi Tiga", "Solution of Triangles"),
      ch("F4-10", "Nombor Indeks", "Index Numbers"),
      ch("F5-1", "Sukatan Membulat", "Circular Measure"),
      ch("F5-2", "Pembezaan", "Differentiation"),
      ch("F5-3", "Pengamiran", "Integration"),
      ch("F5-4", "Pilih Atur dan Gabungan", "Permutation and Combination"),
      ch("F5-5", "Taburan Kebarangkalian", "Probability Distribution"),
      ch("F5-6", "Fungsi Trigonometri", "Trigonometric Functions"),
      ch("F5-7", "Pengaturcaraan Linear", "Linear Programming"),
      ch("F5-8", "Kinematik Gerakan Linear", "Kinematics of Linear Motion"),
    ],
    papers: {
      // Format Instrumen Peperiksaan SPM mulai 2021 (3472)
      1: {
        total: 80,
        time: { bm: "2 jam", en: "2 hours", words: "Dua jam" },
        sections: [
          { id: "A", count: 12, answer: 12, marks: 64, instr: ALL },
          { id: "B", count: 3, answer: 2, marks: 16, each: 8,
            instr: { bm: "Jawab mana-mana dua soalan daripada bahagian ini.", en: "Answer any two questions from this section." } },
        ],
      },
      2: {
        total: 100,
        time: { bm: "2 jam 30 minit", en: "2 hours 30 minutes", words: "Dua jam tiga puluh minit" },
        sections: [
          { id: "A", count: 7, answer: 7, marks: 50, instr: ALL },
          { id: "B", count: 4, answer: 3, marks: 30, each: 10,
            instr: { bm: "Jawab mana-mana tiga soalan daripada bahagian ini.", en: "Answer any three questions from this section." } },
          { id: "C", count: 4, answer: 2, marks: 20, each: 10,
            instr: { bm: "Jawab mana-mana dua soalan daripada bahagian ini.", en: "Answer any two questions from this section." } },
        ],
      },
    },
  },
  {
    id: "math",
    letter: "M",
    code: "1449",
    bm: "Matematik",
    en: "Mathematics",
    refPages: 3,
    chapters: [
      ch("F1-4", "Nisbah, Kadar dan Kadaran", "Ratios, Rates and Proportions"),
      ch("F1-6", "Persamaan Linear", "Linear Equations"),
      ch("F1-13", "Teorem Pythagoras", "The Pythagoras Theorem"),
      ch("F2-1", "Pola dan Jujukan", "Patterns and Sequences"),
      ch("F2-3", "Rumus Algebra", "Algebraic Formulae"),
      ch("F2-4", "Poligon", "Polygons"),
      ch("F2-5", "Bulatan", "Circles"),
      ch("F2-6", "Bentuk Geometri Tiga Dimensi", "Three-Dimensional Shapes"),
      ch("F2-7", "Koordinat dan Kecerunan", "Coordinates and Gradient"),
      ch("F2-8", "Graf Fungsi", "Graphs of Functions"),
      ch("F3-1", "Indeks", "Indices"),
      ch("F3-2", "Bentuk Piawai", "Standard Form"),
      ch("F3-3", "Simpanan dan Pelaburan", "Savings and Investments"),
      ch("F3-7", "Pelan dan Dongakan", "Plans and Elevations"),
      ch("F3-9", "Garis Lurus", "Straight Lines"),
      ch("F4-1", "Fungsi dan Persamaan Kuadratik", "Quadratic Functions and Equations"),
      ch("F4-2", "Asas Nombor", "Number Bases"),
      ch("F4-3", "Penaakulan Logik", "Logical Reasoning"),
      ch("F4-4", "Operasi Set", "Operations on Sets"),
      ch("F4-5", "Rangkaian dalam Teori Graf", "Network in Graph Theory"),
      ch("F4-6", "Ketaksamaan Linear", "Linear Inequalities"),
      ch("F4-7", "Graf Gerakan", "Graphs of Motion"),
      ch("F4-8", "Sukatan Serakan Data Tak Terkumpul", "Dispersion, Ungrouped Data"),
      ch("F4-9", "Kebarangkalian Peristiwa Bergabung", "Probability of Combined Events"),
      ch("F4-10", "Pengurusan Kewangan", "Financial Management"),
      ch("F5-1", "Ubahan", "Variation"),
      ch("F5-2", "Matriks", "Matrices"),
      ch("F5-3", "Insurans", "Insurance"),
      ch("F5-4", "Percukaian", "Taxation"),
      ch("F5-5", "Kekongruenan dan Transformasi", "Congruency and Transformations"),
      ch("F5-6", "Nisbah dan Graf Trigonometri", "Trigonometric Ratios and Graphs"),
      ch("F5-7", "Sukatan Serakan Data Terkumpul", "Dispersion, Grouped Data"),
      ch("F5-8", "Pemodelan Matematik", "Mathematical Modelling"),
    ],
    papers: {
      1: {
        total: 40,
        soon: true, // no source questions yet
        time: { bm: "1 jam 30 minit", en: "1 hour 30 minutes", words: "Satu jam tiga puluh minit" },
        sections: [{ id: "A", count: 40, answer: 40, marks: 40, instr: ALL }],
      },
      2: {
        total: 100,
        time: { bm: "2 jam 30 minit", en: "2 hours 30 minutes", words: "Dua jam tiga puluh minit" },
        sections: [
          { id: "A", count: 10, answer: 10, marks: 40, instr: ALL },
          { id: "B", count: 5, answer: 5, marks: 45, instr: ALL },
          // Bahagian C questions are made of parts (a), (b), (c)... worth 15 marks together.
          { id: "C", count: 2, answer: 1, marks: 15, each: 15, composite: true,
            instr: { bm: "Jawab mana-mana satu soalan daripada bahagian ini.", en: "Answer any one question from this section." } },
        ],
      },
    },
  },
];

export const SOON_SUBJECTS = [
  { bm: "Fizik", en: "Physics" },
  { bm: "Kimia", en: "Chemistry" },
  { bm: "Biologi", en: "Biology" },
  { bm: "Sejarah", en: "History" },
  { bm: "Bahasa Melayu", en: "Malay Language" },
  { bm: "Bahasa Inggeris", en: "English" },
  { bm: "Prinsip Perakaunan", en: "Principles of Accounting" },
  { bm: "Ekonomi", en: "Economics" },
];

export const INSTRUCTIONS = [
  ["Tulis nama dan tingkatan anda pada ruang yang disediakan.", "Write your name and form in the space provided."],
  ["Jawab dalam ruang yang disediakan selepas setiap soalan.", "Answer in the space provided after each question."],
  ["Tunjukkan langkah-langkah penting dalam kerja mengira anda. Ini boleh membantu anda mendapatkan markah.", "Show your working. It may help you to get marks."],
  ["Rajah yang mengiringi soalan tidak dilukis mengikut skala kecuali dinyatakan.", "Diagrams are not drawn to scale unless stated."],
  ["Anda dibenarkan menggunakan kalkulator saintifik yang tidak boleh diprogram.", "You may use a non-programmable scientific calculator."],
];
