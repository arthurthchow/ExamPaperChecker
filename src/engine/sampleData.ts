import type { EmbeddedImageAsset, ExamPaperRecord } from '../types';
import { buildExamPaperRecordFromBlocks } from './questionParser';

// Generate crisp SVG data URLs for realistic physics/geometry diagram comparison demo
function makeGeometryDiagramSvgDataUrl(labelA: string, labelB: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="140" viewBox="0 0 220 140">
    <rect width="220" height="140" fill="#ffffff"/>
    <polygon points="30,115 185,115 140,30" fill="#f0fdfa" stroke="#0f766e" stroke-width="2.5"/>
    <path d="M 48,115 A 18,18 0 0 0 43,99" fill="none" stroke="#ea580c" stroke-width="2"/>
    <circle cx="140" cy="30" r="3" fill="#0f172a"/>
    <circle cx="30" cy="115" r="3" fill="#0f172a"/>
    <circle cx="185" cy="115" r="3" fill="#0f172a"/>
    <text x="18" y="125" font-size="13" font-family="sans-serif" fill="#0f172a">${labelA}</text>
    <text x="190" y="125" font-size="13" font-family="sans-serif" fill="#0f172a">${labelB}</text>
    <text x="136" y="22" font-size="13" font-family="sans-serif" fill="#0f172a">C</text>
    <text x="54" y="109" font-size="12" font-family="sans-serif" fill="#ea580c">θ</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const SHARED_TRIANGLE_ASSET_OLD: EmbeddedImageAsset = {
  id: 'demo_img_tri_2025',
  name: '斜面與三角形力學圖_Fig2.png',
  sha256: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
  dHash: '3c7e66c38199ff18',
  width: 220,
  height: 140,
  thumbnailDataUrl: makeGeometryDiagramSvgDataUrl('A', 'B'),
};

const SHARED_TRIANGLE_ASSET_NEW: EmbeddedImageAsset = {
  id: 'demo_img_tri_2026',
  name: '幾何示意圖_Q4.png',
  // Slightly re-saved image (1-bit dHash difference -> ~98% perceptual similarity!)
  sha256: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
  dHash: '3c7e66c38199ff19',
  width: 220,
  height: 140,
  thumbnailDataUrl: makeGeometryDiagramSvgDataUrl('A', 'B'),
};

export function createSampleSchoolDataset(): ExamPaperRecord[] {
  // 1. Over-3-years old paper (2022-2023) -> demonstrates 1-click "篩除超過三年舊卷"
  const old2223 = buildExamPaperRecordFromBlocks(
    'sample_bank_2223_s5',
    '2022-2023_中五數學_下學期考試_卷一.docx',
    'sample',
    {
      allImages: [],
      warnings: [],
      blocks: [
        {
          kind: 'paragraph',
          text: '1. 求等差數列 4, 9, 14, 19, ... 的第 25 項及首 25 項之和。 (4 分)',
          formulas: [],
          images: [],
        },
      ],
    },
    {
      role: 'bank',
      defaultAcademicYear: '2022-2023',
      defaultSubject: '數學',
    }
  );

  // 2. 2023-2024 S4 Final Exam (Bilingual Math + MC)
  const bank2324 = buildExamPaperRecordFromBlocks(
    'sample_bank_2324_s4',
    '2023-2024_中四綜合數理及人文_下學期期考_卷二.docx',
    'sample',
    {
      allImages: [],
      warnings: [],
      blocks: [
        {
          kind: 'paragraph',
          text: '甲部：多項選擇題 Section A: Multiple Choice',
          formulas: [],
          images: [],
        },
        {
          kind: 'paragraph',
          text: '1. 下列哪項關於香港紅樹林生態系統的描述是正確的？\nA. 紅樹林主要分佈於香港東面高浪岸線\nB. 招潮蟹與彈塗魚能適應潮間帶鹽度變化\nC. 紅樹林根部不具備排鹽或泌鹽構造\nD. 紅樹林只生長於淡水河口上游',
          formulas: [],
          images: [],
        },
        {
          kind: 'paragraph',
          text: '2. 小明將 $12,000 存入銀行，年利率為 4%，每半年複利計算一次。求 3 年後的本利和，答案準確至最接近的元。 (4 分)\n2. Peter deposits $12,000 in a bank at an interest rate of 4% per annum, compounded half-yearly. Find the amount after 3 years, correct to the nearest dollar. (4 marks)',
          formulas: ['A = P(1 + r/n)^(nt)'],
          images: [],
        },
      ],
    },
    {
      role: 'bank',
      defaultAcademicYear: '2023-2024',
      defaultSubject: '綜合示範題庫',
    }
  );

  // 3. 2025-2026 S6 Mock Exam (Reading Passage + Diagram Question)
  const bank2526Mock = buildExamPaperRecordFromBlocks(
    'sample_bank_2526_s6_mock',
    '2025-2026_中六模擬試_綜合試卷_卷一.pdf',
    'sample',
    {
      allImages: [SHARED_TRIANGLE_ASSET_OLD],
      warnings: [],
      blocks: [
        {
          kind: 'paragraph',
          text: '資料一：香港戰後公共房屋發展史料',
          formulas: [],
          images: [],
        },
        {
          kind: 'paragraph',
          text: '1953年聖誕夜石硤尾木屋區發生大火，令逾五萬名居民無家可歸。港英政府其後興建多層「H型」徙置大廈安置災民，標誌著香港公共房屋政策的起點。早期徙置大廈單位面積狹小，住戶須共用每層中央的公共洗手間及水喉設施，但仍顯著改善了木屋區的火災風險與衛生環境。',
          formulas: [],
          images: [],
        },
        {
          kind: 'paragraph',
          text: '1. 根據資料一，指出 1953 年石硤尾大火對香港早期公共房屋政策帶來的兩項轉變。 (4 分)',
          formulas: [],
          images: [],
        },
        {
          kind: 'paragraph',
          text: '乙部：結構題',
          formulas: [],
          images: [],
        },
        {
          kind: 'paragraph',
          text: '2. 如圖所示，在 △ABC 中，AB = 14 cm，BC = 10 cm，而 ∠BAC = 38°。求 AC 的長度。 (5 分)',
          formulas: [],
          images: [SHARED_TRIANGLE_ASSET_OLD],
        },
      ],
    },
    {
      role: 'bank',
      defaultAcademicYear: '2025-2026',
      defaultSubject: '綜合示範題庫',
    }
  );

  // 4. Current Year 2026-2027 S4 Completed UT1 (Already completed exam in current year!)
  const bank2627Ut1 = buildExamPaperRecordFromBlocks(
    'sample_bank_2627_s4_ut1',
    '2026-2027_中四統測一(已考完)_卷一.docx',
    'sample',
    {
      allImages: [],
      warnings: [],
      blocks: [
        {
          kind: 'paragraph',
          text: '1. 已知二次方程 3x² - 7x + k = 0 有兩個相等實根。\n(a) 求常數 k 的值。 (2 分)\n(b) 由此解該二次方程。 (2 分)',
          formulas: ['3x^(2) - 7x + k = 0'],
          images: [],
        },
      ],
    },
    {
      role: 'bank',
      defaultAcademicYear: '2026-2027',
      defaultSubject: '綜合示範題庫',
    }
  );

  // 5. NEW DRAFT 1: 2026-2027 S5 Final Exam Draft
  const draftS5 = buildExamPaperRecordFromBlocks(
    'sample_draft_2627_s5',
    '2026-2027_中五下學期期考草稿_卷一.docx',
    'sample',
    {
      allImages: [SHARED_TRIANGLE_ASSET_NEW],
      warnings: [],
      blocks: [
        {
          kind: 'paragraph',
          text: '甲部：多項選擇題',
          formulas: [],
          images: [],
        },
        // RED LIGHT 1: Shuffled MC options from 2023-2024 S4 Q1!
        {
          kind: 'paragraph',
          text: '1. 有關香港紅樹林生態系統的特徵，下列哪一項描述正確？\nA. 紅樹林只生長於淡水河口上游\nB. 紅樹林根部不具備排鹽或泌鹽構造\nC. 招潮蟹與彈塗魚能適應潮間帶鹽度變化\nD. 紅樹林主要分佈於香港東面高浪岸線',
          formulas: [],
          images: [],
        },
        // RED LIGHT 2: Sub-question verbatim match against current year 2026-2027 S4 completed UT1 Q1(a) (monolingual matching against subquestion!)
        {
          kind: 'paragraph',
          text: '2. 已知二次方程 3x² - 7x + k = 0 有兩個相等的實根，求常數 k 的值。 (3 分)',
          formulas: ['3x^(2) - 7x + k = 0'],
          images: [],
        },
        // YELLOW LIGHT: Math problem only changed persona name ("小明" -> "允行") and numbers ($12,000 -> $25,000, 4% -> 6%, 3 years -> 5 years) against Bilingual 2023-2024 Q2!
        {
          kind: 'paragraph',
          text: '3. 允行將 $25,000 存入銀行，年利率為 6%，每半年複利計算一次。求 5 年後的本利和，答案準確至最接近的元。 (4 分)',
          formulas: [],
          images: [],
        },
        // BLUE LIGHT 1: Reused exact same triangle diagram from 2025-2026 S6 Mock Q2, but asking a completely different question (area & altitude)!
        {
          kind: 'paragraph',
          text: '4. 參考附圖 △ABC，若三角形面積為 58 cm² 且底邊 AB 固定不變，試求頂點 C 至底邊 AB 的垂直高，並判斷 ∠ACB 是否鈍角。 (5 分)',
          formulas: [],
          images: [SHARED_TRIANGLE_ASSET_NEW],
        },
        // BLUE LIGHT 2: Reused historical passage "資料一" from 2025-2026 S6 Mock, asking a brand-new question!
        {
          kind: 'paragraph',
          text: '資料一',
          formulas: [],
          images: [],
        },
        {
          kind: 'paragraph',
          text: '1953年聖誕夜石硤尾木屋區發生大火，令逾五萬名居民無家可歸。港英政府其後興建多層「H型」徙置大廈安置災民，標誌著香港公共房屋政策的起點。早期徙置大廈單位面積狹小，住戶須共用每層中央的公共洗手間及水喉設施，但仍顯著改善了木屋區的火災風險與衛生環境。',
          formulas: [],
          images: [],
        },
        {
          kind: 'paragraph',
          text: '5. 有人認為「早期徙置大廈雖然居住環境擠迫，卻奠定了戰後香港社會穩定的基礎」。試參考資料一並就你所知，評論此看法。 (6 分)',
          formulas: [],
          images: [],
        },
        // CLEAN / NON-FLAGGED QUESTION: Same topic (quadratic / compound interest / ecology) but genuinely brand-new stem & structure -> MUST NOT FALSE ALARM!
        {
          kind: 'paragraph',
          text: '6. 某沿海自然保護區於過去十年間記錄候鳥品種數量變化，研究團隊以對數模型 N(t) = 45 + 18 ln(t + 1) 估算第 t 年的物種數目。求第五年與第一年物種數目的百分比增幅。 (4 分)',
          formulas: ['N(t) = 45 + 18 ln(t + 1)'],
          images: [],
        },
      ],
    },
    {
      role: 'draft',
      defaultAcademicYear: '2026-2027',
      defaultSubject: '綜合示範題庫',
    }
  );

  // 6. NEW DRAFT 2: 2026-2027 S4 Final Exam Draft (Demonstrates cross-grade PEER DRAFT collision with S5 Draft!)
  const draftS4 = buildExamPaperRecordFromBlocks(
    'sample_draft_2627_s4',
    '2026-2027_中四下學期期考草稿_卷一.docx',
    'sample',
    {
      allImages: [],
      warnings: [],
      blocks: [
        // Collides directly with peer S5 Draft Q6 (cross-grade same-term draft collision!)
        {
          kind: 'paragraph',
          text: '1. 某沿海自然保護區於過去十年間記錄候鳥品種數量變化，研究人員利用對數函數 N(t) = 45 + 18 ln(t + 1) 估算第 t 年的物種數目。試求第五年與第一年物種數目的百分比增幅。 (4 分)',
          formulas: ['N(t) = 45 + 18 ln(t + 1)'],
          images: [],
        },
        // Clean brand-new S4 question
        {
          kind: 'paragraph',
          text: '2. 直線 L 通過點 P(-2, 5) 且與直線 4x - 2y + 9 = 0 互相垂直。求直線 L 的方程，並寫出其 x 截距。 (4 分)',
          formulas: ['4x - 2y + 9 = 0'],
          images: [],
        },
      ],
    },
    {
      role: 'draft',
      defaultAcademicYear: '2026-2027',
      defaultSubject: '綜合示範題庫',
    }
  );

  return [old2223, bank2324, bank2526Mock, bank2627Ut1, draftS5, draftS4];
}
