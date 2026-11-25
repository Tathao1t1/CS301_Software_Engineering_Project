import type {
  CommunityPoolEntry,
  Course,
  LectureTopic,
  PublicSet,
  QuestionItem,
} from '../types/revision';
import { addDaysVN, getTodayVN } from '../utils/vietnamDate';

export const KNOWN_UNIVERSITIES: Record<string, string> = {
  FUV: 'Fulbright University Vietnam',
};

export function createInitialCourses(): Course[] {
  return [
    {
      id: 'cs203',
      universityCode: 'FUV',
      courseCode: 'CS203',
      title: 'Computer Organization',
      instructor: 'Dr. Nguyen Minh Duc',
      term: 'Fall 2026',
      joined: true,
      studentId: '230184',
      sharedToPool: false,
    },
    {
      id: 'ai301',
      universityCode: 'FUV',
      courseCode: 'AI301',
      title: 'Advanced Deep Learning',
      instructor: 'Prof. Tran Hai Anh',
      term: 'Fall 2026',
      joined: true,
      studentId: '230184',
      sharedToPool: true,
    },
    {
      id: 'econ102',
      universityCode: 'FUV',
      courseCode: 'ECON102',
      title: 'Principles of Macroeconomics',
      instructor: 'Dr. Le Quang Vinh',
      term: 'Fall 2026',
      joined: false,
      sharedToPool: false,
    },
  ];
}

export function createInitialTopics(): LectureTopic[] {
  return [
    {
      id: 'cs203-l4',
      courseId: 'cs203',
      lectureNumber: 4,
      title: 'Lecture 4: Pipelining & Hazards',
      summary: 'Data hazards, forwarding paths, control stalls, and pipeline CPI.',
      started: true,
      writeFirstCompleted: true,
    },
    {
      id: 'cs203-l5',
      courseId: 'cs203',
      lectureNumber: 5,
      title: 'Lecture 5: Cache Memory',
      summary: 'Direct-mapped vs. set-associative caches, write policies, and AMAT.',
      started: true,
      writeFirstCompleted: true,
    },
    {
      id: 'cs203-l7',
      courseId: 'cs203',
      lectureNumber: 7,
      title: 'Lecture 7: Virtual Memory & TLBs',
      summary: 'Page tables, translation lookaside buffers, and page fault handling.',
      started: false,
      writeFirstCompleted: false,
    },
    {
      id: 'ai301-l3',
      courseId: 'ai301',
      lectureNumber: 3,
      title: 'Lecture 3: Attention & Transformers',
      summary: 'Scaled dot-product attention, multi-head projections, and positional encoding.',
      started: true,
      writeFirstCompleted: true,
    },
    {
      id: 'ai301-l6',
      courseId: 'ai301',
      lectureNumber: 6,
      title: 'Lecture 6: Normalization & Residual Flow',
      summary: 'Pre-LN vs. Post-LN stability, LayerNorm vs. RMSNorm, gradient flow.',
      started: false,
      writeFirstCompleted: false,
    },
    {
      id: 'econ102-l2',
      courseId: 'econ102',
      lectureNumber: 2,
      title: 'Lecture 2: GDP & National Accounting',
      summary: 'Expenditure approach, nominal vs. real GDP, and GDP deflator.',
      started: false,
      writeFirstCompleted: false,
    },
  ];
}

export function createInitialPublicSets(): PublicSet[] {
  return [
    {
      id: 'ielts-vocab',
      title: 'IELTS Academic Vocabulary',
      subtitle: 'Public set · No university details needed',
      description: 'High-utility academic collocations and precision verbs for IELTS Writing & Reading.',
      started: true,
    },
  ];
}

export function createInitialQuestions(today: string = getTodayVN()): QuestionItem[] {
  return [
    // CS203 - Lecture 5: Cache Memory (Due today, oldest first)
    {
      id: 'q-cs203-l5-1',
      question:
        'In a cache using write-back instead of write-through, what extra bit must each cache block store to avoid unnecessary memory writes on eviction?',
      answer: 'A dirty bit (modified bit) indicating whether the block has been written to since being loaded into cache.',
      sourceType: 'slide',
      courseId: 'cs203',
      topicId: 'cs203-l5',
      topicTitle: 'Lecture 5: Cache Memory',
      citation: 'From Lecture 5, slide 12',
      slideQuote:
        'Write-back caches track modified blocks with a single dirty bit; only dirty blocks are written back to main memory upon replacement.',
      dueDate: addDaysVN(today, -2),
      intervalDays: 2,
      reviewCount: 1,
      editable: false,
    },
    {
      id: 'q-cs203-l5-2',
      question:
        'Given average memory access time $$T_{\\text{avg}} = T_{\\text{hit}} + m \\cdot T_{\\text{miss}}$$ why does increasing associativity reduce the miss rate $m$?',
      answer: 'Higher associativity reduces conflict misses because a block has more ways it can be placed in a set.',
      sourceType: 'slide',
      courseId: 'cs203',
      topicId: 'cs203-l5',
      topicTitle: 'Lecture 5: Cache Memory',
      citation: 'From Lecture 5, slide 18',
      slideQuote:
        'Set-associative placement lowers conflict misses by allowing each memory block to map to any of k ways within its indexed set.',
      dueDate: addDaysVN(today, -1),
      intervalDays: 3,
      reviewCount: 2,
      editable: false,
    },
    {
      id: 'q-cs203-l5-3',
      question:
        'Which type of cache miss still occurs even in an infinitely large cache on the very first access to a block?',
      answer: 'A compulsory miss (or cold miss).',
      sourceType: 'slide',
      courseId: 'cs203',
      topicId: 'cs203-l5',
      topicTitle: 'Lecture 5: Cache Memory',
      citation: 'From Lecture 5, slide 7',
      slideQuote:
        'The 3 Cs of cache misses: Compulsory misses happen on the first reference to a block regardless of cache size or associativity.',
      dueDate: today,
      intervalDays: 0,
      reviewCount: 0,
      editable: false,
    },
    // CS203 - Lecture 4: Pipelining
    {
      id: 'q-cs203-l4-1',
      question:
        'When a load-use data hazard occurs in a 5-stage MIPS pipeline, why can forwarding alone not eliminate the one-cycle stall?',
      answer: 'Because the loaded value from memory is only available at the end of the MEM stage, after the next instruction needs it at EX.',
      sourceType: 'slide',
      courseId: 'cs203',
      topicId: 'cs203-l4',
      topicTitle: 'Lecture 4: Pipelining & Hazards',
      citation: 'From Lecture 4, slide 14',
      slideQuote:
        'Data from a lw instruction is produced at the end of MEM, forcing a one-cycle bubble before a dependent ALU instruction enters EX.',
      dueDate: today,
      intervalDays: 1,
      reviewCount: 1,
      editable: false,
    },
    {
      id: 'q-cs203-l4-2',
      question:
        'For an ideal pipeline without stalls, what is the theoretical steady-state $CPI$?',
      answer: 'One cycle per instruction (or one).',
      sourceType: 'slide',
      courseId: 'cs203',
      topicId: 'cs203-l4',
      topicTitle: 'Lecture 4: Pipelining & Hazards',
      citation: 'From Lecture 4, slide 5',
      slideQuote: 'An ideal k-stage pipeline completes one instruction every clock cycle in steady state, giving CPI = 1.',
      dueDate: addDaysVN(today, 22),
      intervalDays: 24,
      reviewCount: 5,
      editable: false,
    },
    // CS203 - Lecture 7 (Unstarted topic — dueDate null until started)
    {
      id: 'q-cs203-l7-1',
      question: 'What hardware structure caches recent virtual-to-physical page number translations to avoid a memory page-table walk on every load?',
      answer: 'The Translation Lookaside Buffer (TLB).',
      sourceType: 'slide',
      courseId: 'cs203',
      topicId: 'cs203-l7',
      topicTitle: 'Lecture 7: Virtual Memory & TLBs',
      citation: 'From Lecture 7, slide 11',
      slideQuote: 'The TLB acts as a fast hardware cache for page table entries so most address translations complete in one cycle.',
      dueDate: null,
      intervalDays: 0,
      reviewCount: 0,
      editable: false,
    },
    {
      id: 'q-cs203-l7-2',
      question: 'Who handles a page fault when a requested page is not resident in physical RAM?',
      answer: 'The operating system kernel (via a trap or exception handler).',
      sourceType: 'slide',
      courseId: 'cs203',
      topicId: 'cs203-l7',
      topicTitle: 'Lecture 7: Virtual Memory & TLBs',
      citation: 'From Lecture 7, slide 19',
      slideQuote: 'Unlike TLB misses often handled quickly, page faults take millions of cycles and are serviced by the OS reading from disk.',
      dueDate: null,
      intervalDays: 0,
      reviewCount: 0,
      editable: false,
    },
    // AI301 - Lecture 3: Attention & Transformers
    {
      id: 'q-ai301-l3-1',
      question:
        'In scaled dot-product attention $$\\text{Attention}(Q, K, V) = \\text{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V$$ why do we divide the dot products by $\\sqrt{d_k}$?',
      answer: 'To prevent large dot-product magnitudes from pushing softmax into regions with tiny gradients.',
      sourceType: 'slide',
      courseId: 'ai301',
      topicId: 'ai301-l3',
      topicTitle: 'Lecture 3: Attention & Transformers',
      citation: 'From Lecture 3, slide 9',
      slideQuote:
        'Without 1/sqrt(d_k) scaling, the variance of q·k grows linearly with d_k, saturating softmax and causing vanishing gradients.',
      dueDate: today,
      intervalDays: 2,
      reviewCount: 2,
      editable: false,
    },
    {
      id: 'q-ai301-l3-2',
      question: 'Why does a decoder-only language model apply a causal mask before the softmax in self-attention?',
      answer: 'To prevent each token position from attending to future tokens during training and generation.',
      sourceType: 'slide',
      courseId: 'ai301',
      topicId: 'ai301-l3',
      topicTitle: 'Lecture 3: Attention & Transformers',
      citation: 'From Lecture 3, slide 21',
      slideQuote:
        'Setting upper-triangular attention logits to negative infinity guarantees autoregressive causality.',
      dueDate: addDaysVN(today, 4),
      intervalDays: 5,
      reviewCount: 3,
      editable: false,
    },
    // AI301 - Lecture 6 (Unstarted)
    {
      id: 'q-ai301-l6-1',
      question: 'How does Pre-LN Transformer block ordering differ from Post-LN in terms of gradient flow during early training?',
      answer: 'Pre-LN keeps an unnormalized residual highway straight from output to input, stabilizing gradients without warmup.',
      sourceType: 'slide',
      courseId: 'ai301',
      topicId: 'ai301-l6',
      topicTitle: 'Lecture 6: Normalization & Residual Flow',
      citation: 'From Lecture 6, slide 8',
      slideQuote: 'Pre-LN places LayerNorm inside the residual branch so the identity path carries clean gradients.',
      dueDate: null,
      intervalDays: 0,
      reviewCount: 0,
      editable: false,
    },
    // ECON102 - Lecture 2 (Unjoined course)
    {
      id: 'q-econ102-l2-1',
      question: 'In the expenditure identity $Y = C + I + G + NX$, why are intermediate goods excluded from GDP?',
      answer: 'To avoid double-counting value that is already included in the price of final goods.',
      sourceType: 'slide',
      courseId: 'econ102',
      topicId: 'econ102-l2',
      topicTitle: 'Lecture 2: GDP & National Accounting',
      citation: 'From Lecture 2, slide 6',
      slideQuote: 'GDP counts only final goods and services produced within a period to prevent double-counting intermediate inputs.',
      dueDate: null,
      intervalDays: 0,
      reviewCount: 0,
      editable: false,
    },
    // Personal questions (default group: Personal set)
    {
      id: 'q-personal-1',
      question: 'What is the worst-case time complexity of looking up a key in a balanced binary search tree with $n$ nodes?',
      answer: 'Logarithmic time in the number of nodes (O of log n).',
      sourceType: 'personal',
      topicId: 'personal-default',
      topicTitle: 'Personal set',
      dueDate: today,
      intervalDays: 0,
      reviewCount: 0,
      editable: true,
    },
    {
      id: 'q-personal-2',
      question: 'In active recall research, what is the "testing effect"?',
      answer: 'Retrieving information from memory strengthens long-term retention more effectively than passive re-reading.',
      sourceType: 'personal',
      topicId: 'personal-default',
      topicTitle: 'Personal set',
      dueDate: addDaysVN(today, 25),
      intervalDays: 25,
      reviewCount: 4,
      editable: true,
    },
    // Public set: IELTS Academic Vocabulary
    {
      id: 'q-ielts-1',
      question: 'In IELTS academic writing, what does the verb "mitigate" mean?',
      answer: 'To make something harmful, unpleasant, or bad less severe or intense.',
      sourceType: 'public',
      topicId: 'ielts-vocab',
      topicTitle: 'IELTS Academic Vocabulary',
      dueDate: today,
      intervalDays: 1,
      reviewCount: 1,
      editable: false,
    },
    {
      id: 'q-ielts-2',
      question: 'What is a concise academic synonym for "ubiquitous" when describing smartphones in modern life?',
      answer: 'Present everywhere (or pervasive / omnipresent).',
      sourceType: 'public',
      topicId: 'ielts-vocab',
      topicTitle: 'IELTS Academic Vocabulary',
      dueDate: addDaysVN(today, 3),
      intervalDays: 4,
      reviewCount: 2,
      editable: false,
    },
  ];
}

export function createInitialPoolEntries(): CommunityPoolEntry[] {
  return [
    {
      id: 'pool-1',
      courseId: 'cs203',
      topicTitle: 'Lecture 5: Cache Memory',
      question:
        'Why does spatial locality favor larger cache block sizes up to a point, and what eventually hurts performance if blocks get too big?',
      answer:
        'Larger blocks prefetch neighboring words, but overly large blocks reduce the number of distinct blocks and increase miss penalty.',
      revisingCount: 19,
      contributorCount: 5,
      groupedVariations: [
        'What is the trade-off when increasing cache block size?',
        'Why does miss rate start rising again if block size becomes too large?',
        'How do larger blocks exploit spatial locality vs. conflict misses?',
      ],
      isMissingFromMySet: true,
      importanceRank: 1,
      votes: 24,
      votedByMe: false,
      copiedToMySet: false,
    },
    {
      id: 'pool-2',
      courseId: 'cs203',
      topicTitle: 'Lecture 4: Pipelining & Hazards',
      question:
        'How does a 2-bit saturating branch predictor avoid mispredicting twice on a standard nested loop?',
      answer:
        'It requires two consecutive wrong predictions before flipping between taken and not-taken states.',
      revisingCount: 14,
      contributorCount: 4,
      groupedVariations: [
        'Why is a 2-bit branch predictor better than 1-bit for loops?',
        'How many mispredictions flip a 2-bit saturating counter?',
      ],
      isMissingFromMySet: true,
      importanceRank: 2,
      votes: 18,
      votedByMe: true,
      copiedToMySet: false,
    },
    {
      id: 'pool-3',
      courseId: 'cs203',
      topicTitle: 'Lecture 7: Virtual Memory & TLBs',
      question:
        'In virtual memory, what happens if a TLB hit occurs vs. a TLB miss where the page is still in RAM?',
      answer:
        'A TLB hit translates the virtual page number immediately without accessing the page table in memory; a TLB miss walks the page table to find the physical frame.',
      revisingCount: 17,
      contributorCount: 3,
      groupedVariations: [
        'Contrast a TLB miss with a page fault in terms of memory access.',
      ],
      isMissingFromMySet: true,
      importanceRank: 3,
      votes: 15,
      votedByMe: false,
      copiedToMySet: false,
    },
    {
      id: 'pool-4',
      courseId: 'cs203',
      topicTitle: 'Lecture 5: Cache Memory',
      question:
        'What is the difference between write-allocate and no-write-allocate on a cache write miss?',
      answer:
        'Write-allocate loads the missed block into cache before writing, whereas no-write-allocate writes directly to lower memory.',
      revisingCount: 11,
      contributorCount: 2,
      groupedVariations: [
        'When does a write miss fetch the block into cache?',
      ],
      isMissingFromMySet: false,
      importanceRank: 4,
      votes: 12,
      votedByMe: false,
      copiedToMySet: false,
    },
    {
      id: 'pool-5',
      courseId: 'ai301',
      topicTitle: 'Lecture 3: Attention & Transformers',
      question:
        'Why does multi-head attention project $Q$, $K$, and $V$ into smaller subspaces instead of running one full-dimension attention head?',
      answer:
        'So the model can jointly attend to different representation subspaces and relationship types at different positions.',
      revisingCount: 16,
      contributorCount: 6,
      groupedVariations: [
        'What is the benefit of multiple attention heads over a single head of dimension $d_{\\text{model}}$?',
        'Why split $d_{\\text{model}}$ across $h$ heads in Transformers?',
      ],
      isMissingFromMySet: true,
      importanceRank: 1,
      votes: 21,
      votedByMe: false,
      copiedToMySet: false,
    },
    {
      id: 'pool-6',
      courseId: 'ai301',
      topicTitle: 'Lecture 6: Normalization & Residual Flow',
      question:
        'Why does RMSNorm drop mean-centering compared to standard LayerNorm in modern LLMs?',
      answer:
        'Re-scaling invariance gives comparable stabilization at lower computational cost without subtracting the mean.',
      revisingCount: 13,
      contributorCount: 3,
      groupedVariations: [
        'What is the mathematical difference between LayerNorm and RMSNorm?',
      ],
      isMissingFromMySet: true,
      importanceRank: 2,
      votes: 16,
      votedByMe: false,
      copiedToMySet: false,
    },
    {
      id: 'pool-7',
      courseId: 'ai301',
      topicTitle: 'Lecture 3: Attention & Transformers',
      question:
        'Why do sinusoidal or rotary positional embeddings remain essential in self-attention layers?',
      answer:
        'Self-attention is permutation-equivariant over token sets, so without positional signals it cannot distinguish word order.',
      revisingCount: 9,
      contributorCount: 2,
      groupedVariations: [],
      isMissingFromMySet: false,
      importanceRank: 3,
      votes: 11,
      votedByMe: false,
      copiedToMySet: false,
    },
    {
      id: 'pool-8',
      courseId: 'econ102',
      topicTitle: 'Lecture 2: GDP & National Accounting',
      question:
        'Why does real GDP hold base-year prices constant instead of using current prices?',
      answer:
        'To isolate changes in physical output from changes in the overall price level (inflation).',
      revisingCount: 10,
      contributorCount: 3,
      groupedVariations: [
        'What distortion does nominal GDP have that real GDP corrects?',
      ],
      isMissingFromMySet: true,
      importanceRank: 1,
      votes: 14,
      votedByMe: false,
      copiedToMySet: false,
    },
  ];
}
