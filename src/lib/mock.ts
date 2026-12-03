export type NavIconKey =
  | "dashboard"
  | "subjects"
  | "upload"
  | "schedule"
  | "tasks"
  | "analytics"
  | "rewards"
  | "history";

export type BadgeTone =
  | "neutral"
  | "dark"
  | "sage"
  | "amber"
  | "crimson"
  | "outline";

export interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: NavIconKey;
  badge?: string;
  badgeTone?: BadgeTone;
}

export interface NotificationItem {
  id: string;
  title: string;
  time: string;
  unread: boolean;
}

export interface AppShellData {
  brandName: string;
  brandSubtitle: string;
  semesterLabel: string;
  syncLabel: string;
  searchPlaceholder: string;
  academicSectionLabel: string;
  user: {
    name: string;
    subtitle: string;
    initials: string;
    streakDays: number;
  };
  navItems: NavItem[];
  notifications: NotificationItem[];
}

export interface KpiMetric {
  id: string;
  label: string;
  value: string;
  unit?: string;
  helper?: string;
  helperRight?: string;
  progressPercent?: number;
  progressSegments?: {
    donePercent: number;
    pendingPercent: number;
    missedPercent: number;
  };
  sparkline?: number[];
  pillText?: string;
  pillTone?: BadgeTone;
  icon: "clock" | "book" | "check" | "list" | "award" | "flame" | "zap" | "brain";
}

export interface PriorityTask {
  id: string;
  title: string;
  subject: string;
  timeRange: string;
  priority: "High Priority" | "Medium Priority" | "Low Priority";
  completedSteps: number;
  totalSteps: number;
  subnote: string;
  dayGroup: "today" | "tomorrow";
  done: boolean;
}

export interface CompletedTaskItem {
  id: string;
  title: string;
  completedText: string;
  xp: number;
}

export interface WeeklyBarDay {
  day: string;
  fullDay: string;
  hours: number;
  isPeak?: boolean;
  isProjected?: boolean;
}

export interface DashboardData {
  hero: {
    tag: string;
    greeting: string;
    subtitle: string;
    imageLabel: string;
    primaryAction: string;
    secondaryAction: string;
  };
  milestone: {
    eyebrow: string;
    title: string;
    meta: string;
    countdown: {
      days: number;
      hours: number;
      mins: number;
    };
    nextExam: string;
    nextExamIn: string;
  };
  kpis: KpiMetric[];
  priorityTasks: PriorityTask[];
  recentlyCompleted: CompletedTaskItem[];
  remainingTime: {
    leftHours: number;
    completedHours: number;
    targetHours: number;
    segments: {
      label: string;
      detail: string;
      tone: "muted" | "amber";
    }[];
  };
  weeklyBars: WeeklyBarDay[];
  weeklySummary: {
    totalHours: string;
    dailyAvg: string;
    peakDay: string;
  };
  aiSuggestion: {
    badge: string;
    title: string;
    body: string;
  };
}

export interface UploadedDoc {
  id: string;
  name: string;
  size: string;
  kind: "pdf" | "docx" | "xlsx";
}

export interface UploadedSubjectGroup {
  id: string;
  name: string;
  fileCountLabel: string;
  status: string;
  files: UploadedDoc[];
}

export interface PyqPaperItem {
  id: string;
  fileName: string;
  subject: string;
  year: number;
  term: string;
  status: string;
}

export interface RecurringTopicItem {
  id: string;
  title: string;
  priority: "High Priority" | "Medium Priority" | "Low Priority";
  unitTag: string;
  reason: string;
  recurrenceLabel: string;
  percent: number;
}

export interface GeneratedPlanRow {
  id: string;
  type: "session" | "break";
  slot?: string;
  timeWindow?: string;
  duration: string;
  focusTitle: string;
  subject?: string;
  priorityTier?: string;
  priorityTone?: BadgeTone;
}

export interface UploadData {
  eyebrow: string;
  title: string;
  subtitle: string;
  corpusCount: string;
  examAlignment: string;
  subjects: UploadedSubjectGroup[];
  pyqPapers: PyqPaperItem[];
  extractionSummary: {
    identifiedSubjects: string;
    subjectsCaption: string;
    curricularUnits: string;
    extractedTopics: string;
  };
  recurringTopics: RecurringTopicItem[];
  constraints: {
    startDate: string;
    endDate: string;
    examDaysLabel: string;
    subjectDates: { name: string; date: string }[];
    fixedCommitments: { name: string; time: string }[];
    dailyHours: number;
    preferredWindows: string[];
    defaultWindow: string;
    availableDays: { day: string; active: boolean }[];
    breakCadence: string;
    breakStyle: string;
  };
  generatedPlan: GeneratedPlanRow[];
}

export interface WeeklyOverviewCard {
  id: string;
  dayShort: string;
  dateLabel: string;
  tone: "dark" | "light";
  isMemoCard?: boolean;
  memoHeader?: string;
  memoTitle?: string;
  memoSubtitle?: string;
  isFullSpan?: boolean;
  items: {
    code: string;
    title: string;
    room: string;
    time: string;
    kind: string;
    badge?: string;
  }[];
  footerRight?: string;
  footerPill?: string;
}

export interface HorizonDay {
  id: string;
  dayShort: string;
  dateNum: string;
  dateMeta: string;
  tasksLabel: string;
  hoursLabel: string;
  isToday?: boolean;
  isFinal?: boolean;
  finalLabel?: string;
}

export type MatrixCellTone =
  | "vacant"
  | "lecture"
  | "deep"
  | "buffer"
  | "exam"
  | "break"
  | "olive";

export interface MatrixCell {
  title: string;
  subtitle?: string;
  tone: MatrixCellTone;
  colSpan?: number;
}

export interface MatrixRow {
  timeSlot: string;
  isFullBanner?: boolean;
  bannerText?: string;
  cells: MatrixCell[];
}

export interface TopicAllocationItem {
  id: string;
  code: string;
  priority: "High Priority" | "Medium Priority" | "Exam Crunch";
  timeRange: string;
  title: string;
  description: string;
  metaPill: string;
  metaRight: string;
  status: "Completed" | "In Progress" | "Scheduled";
  elapsedPercent?: number;
  elapsedLabel?: string;
  done: boolean;
}

export interface ScheduleData {
  eyebrow: string;
  title: string;
  subtitle: string;
  driftAlert: {
    badge: string;
    loggedAt: string;
    scenario: string;
    recommendation: string;
  };
  weeklyOverviewBadge: string;
  weeklyOverviewCards: WeeklyOverviewCard[];
  targetHorizonRange: string;
  totalLoadLabel: string;
  horizonDays: HorizonDay[];
  enrolledModules: { label: string; tone: BadgeTone }[];
  kpis: KpiMetric[];
  matrixDays: { day: string; badge?: string; badgeTone?: BadgeTone }[];
  matrixRows: MatrixRow[];
  selectedDayTitle: string;
  allocations: TopicAllocationItem[];
  workloadAnalysis: string;
  footerStateTitle: string;
  footerStateSubtitle: string;
}

export interface ChecklistSubtask {
  id: string;
  label: string;
  completed: boolean;
  meta: string;
}

export interface SearchTaskItem {
  id: string;
  priority: "High Priority" | "Medium Priority" | "Low Priority";
  subject: string;
  subjectCode: string;
  topic: string;
  timeRange: string;
  title: string;
  status: "In Progress" | "Pending" | "Completed" | "Upcoming";
  xpAwarded?: number;
  resourceCount: number;
  subtasks: ChecklistSubtask[];
}

export interface TasksData {
  milestoneBanner: {
    title: string;
    xp: string;
    message: string;
  };
  cadence: {
    total: number;
    done: number;
    remaining: number;
  };
  subjects: string[];
  tasks: SearchTaskItem[];
  aiRecommendation: string;
}

export interface AnalyticsDayPoint {
  day: string;
  deepFocus: number;
  reviewDrills: number;
  isToday?: boolean;
}

export interface SubjectReadinessItem {
  id: string;
  code: string;
  name: string;
  readinessLabel: string;
  readinessTone: BadgeTone;
  percent: number;
  examMeta: string;
  focusVector: string;
}

export interface AnalyticsData {
  eyebrow: string;
  weekLabel: string;
  modelVersion: string;
  title: string;
  kpis: KpiMetric[];
  dailyChart: {
    title: string;
    subtitle: string;
    targetHours: number;
    days: AnalyticsDayPoint[];
    projectionTitle: string;
    projectionRecommendation: string;
  };
  consistency: {
    streakDays: number;
    milestoneHint: string;
    circadianScore: string;
    varianceNote: string;
    completedCountLabel: string;
    objectives: { id: string; label: string; progress: string; done: boolean }[];
    updatedLabel: string;
  };
  subjectReadiness: SubjectReadinessItem[];
  cognitiveWindow: {
    totalWeeklyHours: string;
    slices: { label: string; timeRange: string; percent: string; hours: string; tone: "dark" | "sand" | "sage" }[];
    synthesisConfidence: string;
    synthesisText: string;
    optimalSlot: string;
  };
}

export interface RewardBadgeItem {
  id: string;
  title: string;
  tag: string;
  description: string;
  status: "Earned" | "In Progress" | "Locked";
  xpLabel: string;
  dateOrProgressLabel: string;
  progressPercent?: number;
  icon: "brain" | "zap" | "moon" | "book" | "code" | "grid" | "lock";
}

export interface WeeklyChallengeItem {
  id: string;
  title: string;
  description: string;
  rewardPill: string;
  rewardDetail: string;
  progressText: string;
  progressPercent: number;
  done?: boolean;
  icon: "hourglass" | "sliders" | "sun";
}

export interface XpLedgerItem {
  id: string;
  title: string;
  subtitle: string;
  xp: string;
  timestamp: string;
  tone: "check" | "quiz" | "streak" | "cards";
}

export interface RoadmapLevelItem {
  level: string;
  state: "completed" | "active" | "target" | "locked";
  title: string;
  description: string;
  xpFooter: string;
}

export interface RewardsData {
  eyebrow: string;
  title: string;
  subtitle: string;
  summaryPills: {
    xp: string;
    levelLabel: string;
    nextXp: string;
    remainingXp: string;
    streakDays: string;
  };
  heroMilestone: {
    badge: string;
    syncedAgo: string;
    title: string;
    description: string;
    progressLabel: string;
    currentXp: number;
    targetXp: number;
    percent: number;
    nextReward: string;
    remainingLabel: string;
    levelShort: string;
    rankLabel: string;
  };
  kpis: {
    academicCapital: {
      value: string;
      delta: string;
      description: string;
      inflowBars: number[];
    };
    consistencyCadence: {
      value: string;
      tag: string;
      description: string;
      freezeLabel: string;
      freezeStatus: string;
    };
    honorRegistry: {
      value: string;
      total: string;
      completion: string;
      description: string;
      masteryPercent: number;
    };
  };
  badges: RewardBadgeItem[];
  challenges: WeeklyChallengeItem[];
  challengesExpiresIn: string;
  xpLog: XpLedgerItem[];
  roadmapPaceBadge: string;
  roadmap: RoadmapLevelItem[];
}

export type HistoryActivityType =
  | "Checklist"
  | "Session"
  | "Streak"
  | "Flashcards"
  | "Reschedule"
  | "Badge"
  | "Ingestion"
  | "Tier";

export interface HistoryRecord {
  id: string;
  logId: string;
  groupId: "today" | "yesterday" | "earlier";
  subjectCode: string;
  type: HistoryActivityType;
  typeLabel: string;
  time: string;
  completedDateTime: string;
  title: string;
  description: string;
  rightTag: string;
  rightTagTone: BadgeTone;
  unitLabel: string;
  duration: string;
  durationSub: string;
  cognitiveScore: string;
  cognitiveSub: string;
  verification: string;
  verificationSub: string;
  totalYield: string;
  yieldSub: string;
  linkedResource?: {
    name: string;
    subtitle: string;
  };
  aiAuditNote: string;
  verifiedCriteria?: string[];
  attachments?: { name: string; size: string }[];
  footerNote?: string;
  alertNote?: string;
}

export interface HistoryGroup {
  id: "today" | "yesterday" | "earlier";
  label: string;
  dateLabel: string;
  summaryPill: string;
}

export interface HistoryData {
  eyebrow: string;
  title: string;
  subtitle: string;
  semesterOptions: string[];
  kpis: KpiMetric[];
  subjectFilters: string[];
  groups: HistoryGroup[];
  records: HistoryRecord[];
  totalArchiveCount: number;
}

export const appShellData: AppShellData = {
  brandName: "nap39",
  brandSubtitle: "AI PERSONAL STUDY COMPANION",
  semesterLabel: "Fall Semester 2025 · Exam Prep",
  syncLabel: "AI SYNCED",
  searchPlaceholder: "Search syllabi, notes, concepts, or flashcards...",
  academicSectionLabel: "ACADEMIC CORE",
  user: {
    name: "Aria Chen",
    subtitle: "CS · 3rd Year",
    initials: "AC",
    streakDays: 14,
  },
  navItems: [
    {
      href: "/",
      label: "Dashboard",
      shortLabel: "Home",
      icon: "dashboard",
      badge: "Live",
      badgeTone: "sage",
    },
    {
      href: "/subjects",
      label: "Subjects",
      shortLabel: "Subjects",
      icon: "subjects",
    },
    {
      href: "/upload",
      label: "Upload Resources",
      shortLabel: "Upload",
      icon: "upload",
    },
    {
      href: "/schedule",
      label: "Schedule",
      shortLabel: "Schedule",
      icon: "schedule",
    },
    {
      href: "/tasks",
      label: "Search Tasks",
      shortLabel: "Tasks",
      icon: "tasks",
      badge: "8",
      badgeTone: "dark",
    },
    {
      href: "/analytics",
      label: "Analytics",
      shortLabel: "Analytics",
      icon: "analytics",
    },
    {
      href: "/rewards",
      label: "Rewards & Achievements",
      shortLabel: "Rewards",
      icon: "rewards",
    },
    {
      href: "/history",
      label: "History",
      shortLabel: "History",
      icon: "history",
    },
  ],
  notifications: [
    {
      id: "n1",
      title: "CS-402 Self-Attention verification logged (+65 XP)",
      time: "18m ago",
      unread: true,
    },
    {
      id: "n2",
      title: "AI Reschedule proposal ready for Thursday buffer",
      time: "1h ago",
      unread: true,
    },
    {
      id: "n3",
      title: "14-Day consecutive study streak unlocked",
      time: "Today, 09:00 AM",
      unread: false,
    },
  ],
};

export const dashboardData: DashboardData = {
  hero: {
    tag: "Target Pacing: High Efficacy",
    greeting: "Welcome back, Aria!",
    subtitle:
      "You're 78% through this week's target. Consistent focus today brings you one step closer to acing your finals.",
    imageLabel: "Focus Mode",
    primaryAction: "Resume Study Session",
    secondaryAction: "Adjust Goal",
  },
  milestone: {
    eyebrow: "FINAL EXAM MILESTONE",
    title: "Adv. Natural Language Processing",
    meta: "Course Code: CS-402 · Nov 14, 2025 · 09:30 AM",
    countdown: {
      days: 12,
      hours: 18,
      mins: 45,
    },
    nextExam: "Next: Python & Data Structures",
    nextExamIn: "in 19 days",
  },
  kpis: [
    {
      id: "today-study",
      label: "TODAY'S STUDY",
      value: "4.5",
      unit: "hrs goal",
      helper: "3.0 hrs completed",
      helperRight: "66%",
      progressPercent: 66,
      icon: "clock",
    },
    {
      id: "completed-study",
      label: "COMPLETED STUDY",
      value: "32.0",
      unit: "hrs",
      helper: "+12% from last week",
      helperRight: "Total focused hours logged",
      sparkline: [32, 40, 38, 52, 48, 65, 74],
      icon: "book",
    },
    {
      id: "tasks-completed",
      label: "TASKS COMPLETED",
      value: "18",
      unit: "/ 24",
      helper: "Daily completion",
      helperRight: "75%",
      progressPercent: 75,
      icon: "check",
    },
    {
      id: "total-tasks",
      label: "TOTAL TASKS",
      value: "24",
      unit: "items",
      helper: "6 pending for tonight",
      helperRight: "2 urgent review slots",
      icon: "list",
    },
  ],
  priorityTasks: [
    {
      id: "pt-1",
      title: "NLP – Attention Mechanisms & Transformer Arc...",
      subject: "NLP",
      timeRange: "2:00 PM – 3:30 PM (90m)",
      priority: "High Priority",
      completedSteps: 4,
      totalSteps: 5,
      subnote: "Self-attention matrix math pending",
      dayGroup: "today",
      done: false,
    },
    {
      id: "pt-2",
      title: "Python – Asyncio & Concurrency Practice Probl...",
      subject: "Python",
      timeRange: "4:00 PM – 5:15 PM (75m)",
      priority: "High Priority",
      completedSteps: 2,
      totalSteps: 4,
      subnote: "Thread pools vs coroutines",
      dayGroup: "today",
      done: false,
    },
    {
      id: "pt-3",
      title: "Mathematics – Eigenvalues & Matrix Decom...",
      subject: "Linear Algebra",
      timeRange: "6:30 PM – 7:30 PM (60m)",
      priority: "Medium Priority",
      completedSteps: 1,
      totalSteps: 4,
      subnote: "SVD proof step 2",
      dayGroup: "today",
      done: false,
    },
    {
      id: "pt-4",
      title: "Previous-Year Paper Review: 2023 Dec Midter...",
      subject: "NLP",
      timeRange: "8:00 PM – 9:00 PM (60m)",
      priority: "Low Priority",
      completedSteps: 0,
      totalSteps: 5,
      subnote: "Scheduled tonight",
      dayGroup: "today",
      done: false,
    },
    {
      id: "pt-5",
      title: "NLP – Positional Encoding & BERT Fine-Tuning",
      subject: "NLP",
      timeRange: "2:30 PM – 4:00 PM (90m)",
      priority: "High Priority",
      completedSteps: 0,
      totalSteps: 4,
      subnote: "Peak circadian slot",
      dayGroup: "tomorrow",
      done: false,
    },
    {
      id: "pt-6",
      title: "Python – Coroutine Catchup & Exception Flows",
      subject: "Python",
      timeRange: "5:00 PM – 5:45 PM (45m)",
      priority: "Medium Priority",
      completedSteps: 0,
      totalSteps: 3,
      subnote: "AI rescheduled buffer",
      dayGroup: "tomorrow",
      done: false,
    },
    {
      id: "pt-7",
      title: "Linear Algebra – Gram-Schmidt Orthogonalization",
      subject: "Linear Algebra",
      timeRange: "7:00 PM – 8:00 PM (60m)",
      priority: "Medium Priority",
      completedSteps: 1,
      totalSteps: 3,
      subnote: "Chapter 6 problem set",
      dayGroup: "tomorrow",
      done: false,
    },
  ],
  recentlyCompleted: [
    {
      id: "rc-1",
      title: "NLP – Word Embeddings (Word2Vec, GloVe)",
      completedText: "Completed at 11:45 AM · 5/5 sub-items",
      xp: 50,
    },
    {
      id: "rc-2",
      title: "Python – Decorators & Generators Quiz",
      completedText: "Completed at 01:15 PM · 4/4 questions correct",
      xp: 40,
    },
  ],
  remainingTime: {
    leftHours: 1.5,
    completedHours: 3.0,
    targetHours: 4.5,
    segments: [
      { label: "Morning", detail: "2.0h done", tone: "muted" },
      { label: "Afternoon", detail: "1.0h done", tone: "muted" },
      { label: "Evening", detail: "1.5h left", tone: "amber" },
    ],
  },
  weeklyBars: [
    { day: "M", fullDay: "Monday", hours: 3.8 },
    { day: "T", fullDay: "Tuesday", hours: 4.4 },
    { day: "W", fullDay: "Wednesday", hours: 4.1 },
    { day: "T", fullDay: "Thursday", hours: 6.0, isPeak: true },
    { day: "F", fullDay: "Friday", hours: 4.7 },
    { day: "S", fullDay: "Saturday", hours: 4.3 },
    { day: "S", fullDay: "Sunday", hours: 3.2, isProjected: true },
  ],
  weeklySummary: {
    totalHours: "Total: 30.5 hrs",
    dailyAvg: "Daily Average: 4.3 hrs/day",
    peakDay: "Peak Productivity: Thursday",
  },
  aiSuggestion: {
    badge: "Active",
    title: "AI COGNITIVE SUGGESTION",
    body: "Based on your 2:00 PM attention drop patterns, schedule a 10-minute active recall stroll after completing the Transformer Architecture task.",
  },
};

export const uploadData: UploadData = {
  eyebrow: "ACADEMIC INGESTION HUB · Curriculum Synthesis v2.4",
  title: "Upload & Index Academic Resources",
  subtitle:
    "Ingest course syllabi, lecture transcripts, and previous examination papers. Our neural parsing engine correlates recurring questions against syllabus units to synthesize an optimized cognitive study schedule.",
  corpusCount: "10 Documents",
  examAlignment: "94.8%",
  subjects: [
    {
      id: "sub-nlp",
      name: "Natural Language Processing...",
      fileCountLabel: "3 Course Documents · 5.45 MB total",
      status: "Uploaded & Ready",
      files: [
        { id: "f1", name: "NLP_Syllabus_2025.pdf", size: "1.4 MB", kind: "pdf" },
        {
          id: "f2",
          name: "Unit2_Attention_Transformers.docx",
          size: "3.2 MB",
          kind: "docx",
        },
        {
          id: "f3",
          name: "LectureNotes_WordEmbeddings.pdf",
          size: "850 KB",
          kind: "pdf",
        },
      ],
    },
    {
      id: "sub-py",
      name: "Python & Advanced Algorith...",
      fileCountLabel: "2 Course Documents · 3.9 MB total",
      status: "Uploaded & Ready",
      files: [
        {
          id: "f4",
          name: "Python_Advanced_Syllabus.pdf",
          size: "2.1 MB",
          kind: "pdf",
        },
        {
          id: "f5",
          name: "Concurrency_Asyncio_Notes.pdf",
          size: "1.8 MB",
          kind: "pdf",
        },
      ],
    },
    {
      id: "sub-la",
      name: "Linear Algebra & Optimization",
      fileCountLabel: "1 Course Document · 980 KB total",
      status: "Uploaded & Ready",
      files: [
        {
          id: "f6",
          name: "Math_Unit1_Matrices.pdf",
          size: "980 KB",
          kind: "pdf",
        },
      ],
    },
  ],
  pyqPapers: [
    {
      id: "pyq-1",
      fileName: "CS402_NLP_Midterm_2023.pdf",
      subject: "NLP",
      year: 2023,
      term: "Fall Midterm",
      status: "Indexed",
    },
    {
      id: "pyq-2",
      fileName: "CS402_NLP_Final_2022.pdf",
      subject: "NLP",
      year: 2022,
      term: "Fall Final",
      status: "Indexed",
    },
    {
      id: "pyq-3",
      fileName: "CS301_Python_EndSem_2023.pdf",
      subject: "Python",
      year: 2023,
      term: "Spring End-Semester",
      status: "Indexed",
    },
    {
      id: "pyq-4",
      fileName: "CS301_Python_Midterm_2024.pdf",
      subject: "Python",
      year: 2024,
      term: "Spring Midterm",
      status: "Indexed",
    },
  ],
  extractionSummary: {
    identifiedSubjects: "03",
    subjectsCaption: "NLP, Python, LinAlg",
    curricularUnits: "14",
    extractedTopics: "42",
  },
  recurringTopics: [
    {
      id: "rt-1",
      title: "Self-Attention Mechanism & Multi-Head Attention",
      priority: "High Priority",
      unitTag: "CS-402 · Unit 2",
      reason:
        "Repeated across 2022, 2023 & 2024 papers in Section C (15 marks). Key derivation of scaled dot-product and query-key-value transformations.",
      recurrenceLabel: "4 / 4 Papers (100%)",
      percent: 100,
    },
    {
      id: "rt-2",
      title: "Python Asyncio Event Loop & Coroutines",
      priority: "High Priority",
      unitTag: "CS-301 · Unit 3",
      reason:
        "High occurrence in coding questions & debugging sections. Yield vs async/await syntax differentiation repeatedly tested.",
      recurrenceLabel: "3 / 4 Papers (75%)",
      percent: 75,
    },
    {
      id: "rt-3",
      title: "Word2Vec (Skip-Gram vs CBOW)",
      priority: "Medium Priority",
      unitTag: "CS-402 · Unit 1",
      reason:
        "Found in Section B conceptual questions (5–8 marks). Focus on negative sampling calculations.",
      recurrenceLabel: "2 / 4 Papers (50%)",
      percent: 50,
    },
    {
      id: "rt-4",
      title: "Matrix Rank & Gaussian Elimination",
      priority: "Low Priority",
      unitTag: "MATH-201 · Unit 1",
      reason:
        "Basic prerequisite foundation. Only appears in 2-mark diagnostic questions or assumed baseline.",
      recurrenceLabel: "1 / 4 Papers (25%)",
      percent: 25,
    },
  ],
  constraints: {
    startDate: "Nov 14, 2025",
    endDate: "Dec 02, 2025",
    examDaysLabel: "18 Examination Days",
    subjectDates: [
      { name: "Natural Language Processing", date: "Nov 14, 2025" },
      { name: "Python & Advanced Algorithms", date: "Nov 20, 2025" },
      { name: "Linear Algebra & Optimization", date: "Nov 28, 2025" },
    ],
    fixedCommitments: [
      { name: "College classes (Mon–Fri)", time: "9:00 AM – 3:00 PM" },
      { name: "Gym & Fitness Workout", time: "5:00 PM – 6:00 PM" },
    ],
    dailyHours: 4.5,
    preferredWindows: [
      "Morning",
      "Afternoon",
      "Evening (4–10PM)",
      "Night (10PM+)",
    ],
    defaultWindow: "Evening (4–10PM)",
    availableDays: [
      { day: "Mon", active: true },
      { day: "Tue", active: true },
      { day: "Wed", active: true },
      { day: "Thu", active: true },
      { day: "Fri", active: true },
      { day: "Sat", active: false },
      { day: "Sun", active: false },
    ],
    breakCadence: "15 min break every 50 min session",
    breakStyle: "Classic Pomodoro",
  },
  generatedPlan: [
    {
      id: "gp-1",
      type: "session",
      slot: "Session 01",
      timeWindow: "06:00 PM – 06:50 PM",
      duration: "50 mins",
      focusTitle: "Self-Attention Calculation & Multi-Head Projections",
      subject: "CS-402 NLP",
      priorityTier: "High Priority (100% Exam)",
      priorityTone: "sage",
    },
    {
      id: "gp-b1",
      type: "break",
      duration: "15 mins",
      focusTitle: "Screen-free pause · Hydration & Neuro-reset",
    },
    {
      id: "gp-2",
      type: "session",
      slot: "Session 02",
      timeWindow: "07:05 PM – 07:55 PM",
      duration: "50 mins",
      focusTitle: "Python Asyncio Event Loop, Coroutines & Tasks",
      subject: "CS-301 Python",
      priorityTier: "High Priority (75% Exam)",
      priorityTone: "sage",
    },
    {
      id: "gp-b2",
      type: "break",
      duration: "15 mins",
      focusTitle: "Light stretch & revision review",
    },
    {
      id: "gp-3",
      type: "session",
      slot: "Session 03",
      timeWindow: "08:10 PM – 09:00 PM",
      duration: "50 mins",
      focusTitle: "Word2Vec Vector Math: Skip-Gram vs Continuous Bag of Words",
      subject: "CS-402 NLP",
      priorityTier: "Medium Priority (50% Exam)",
      priorityTone: "amber",
    },
    {
      id: "gp-b3",
      type: "break",
      duration: "10 mins",
      focusTitle: "Quick review of active recall flashcards",
    },
    {
      id: "gp-4",
      type: "session",
      slot: "Session 04",
      timeWindow: "09:10 PM – 09:50 PM",
      duration: "40 mins",
      focusTitle: "Gaussian Elimination Practice Drills & Matrix Subspaces",
      subject: "MATH-201 LinAlg",
      priorityTier: "Foundation Baseline",
      priorityTone: "neutral",
    },
  ],
};

export const scheduleData: ScheduleData = {
  eyebrow: "TEMPORAL ARCHITECTURE · SEMESTER 5 · WEEK 11",
  title: "Study Schedule & Planners",
  subtitle:
    "Optimized cognitive flow combining academic deep work with bio-rhythmic intervals and daily commitments.",
  driftAlert: {
    badge: "AUTONOMOUS ADAPTATION · 1 PACING DRIFT DETECTED",
    loggedAt: "Logged Yesterday 17:45",
    scenario:
      "Yesterday's 16:00–17:15 Python Coroutines deep work was truncated by 45 mins due to extended college lab work.",
    recommendation:
      "Intelligently rescheduled 45 mins into Thursday's vacant buffer block (17:00–17:45) without encroaching on dinner or sleep hygiene. 100% Friday NLP Final Exam preparation fidelity maintained.",
  },
  weeklyOverviewBadge: "BSCS 3-3 · Fall 2025",
  weeklyOverviewCards: [
    {
      id: "woc-mon",
      dayShort: "MON",
      dateLabel: "Nov 10",
      tone: "dark",
      items: [
        {
          code: "WS101",
          title: "Web Systems & Technologies",
          room: "H206",
          time: "07:00 AM – 10:00 AM",
          kind: "Lecture & Lab",
        },
        {
          code: "SAD",
          title: "Systems Analysis & Design",
          room: "H202",
          time: "02:00 PM – 05:00 PM",
          kind: "Architecture Studio",
        },
      ],
    },
    {
      id: "woc-tue",
      dayShort: "TUES",
      dateLabel: "Nov 11",
      tone: "dark",
      items: [
        {
          code: "SIA101",
          title: "Systems Integration & Arch",
          room: "H402",
          time: "01:00 PM – 04:00 PM",
          kind: "Enterprise Core",
        },
        {
          code: "NET101",
          title: "Networking 1 & Protocols",
          room: "H102",
          time: "05:00 PM – 08:00 PM",
          kind: "Packet Simulation",
        },
      ],
    },
    {
      id: "woc-wed",
      dayShort: "WED",
      dateLabel: "Nov 12",
      tone: "dark",
      items: [
        {
          code: "CS-402",
          title: "NLP Transformers Attention",
          room: "",
          time: "08:00 AM – 10:00 AM",
          kind: "Deep Study Block",
          badge: "TODAY'S FOCUS",
        },
        {
          code: "CS-301",
          title: "Python Coroutines & Asyncio",
          room: "H202",
          time: "10:00 AM – 12:00 PM",
          kind: "Live Coding Workshop",
        },
      ],
    },
    {
      id: "woc-thu",
      dayShort: "THU",
      dateLabel: "Nov 13",
      tone: "dark",
      items: [
        {
          code: "SAD",
          title: "Systems Analysis & Design",
          room: "H202",
          time: "02:00 PM – 04:00 PM",
          kind: "Sprint Presentation",
        },
        {
          code: "MC",
          title: "Mobile Computing Architecture",
          room: "H202",
          time: "05:00 PM – 07:00 PM",
          kind: "AI Reschedule Target",
        },
      ],
    },
    {
      id: "woc-fri",
      dayShort: "FRI",
      dateLabel: "Nov 14",
      tone: "dark",
      isMemoCard: true,
      memoHeader: "CAMPUS MEMO · EXAM PREP",
      memoTitle: "NO FORMAL CLASSES",
      memoSubtitle:
        "Dedicated for NLP Final Exam (Hall B · 09:00 AM) & Deep Consolidation",
      items: [],
    },
    {
      id: "woc-sat",
      dayShort: "SAT",
      dateLabel: "Nov 15",
      tone: "dark",
      items: [
        {
          code: "WS101",
          title: "Web Systems Workshop",
          room: "H205",
          time: "07:00 AM – 12:00 PM",
          kind: "Capstone Lab Build",
        },
        {
          code: "IM101",
          title: "Adv. Database Systems",
          room: "LAB 4",
          time: "01:00 PM – 04:00 PM",
          kind: "PostgreSQL Sharding",
        },
      ],
    },
    {
      id: "woc-sun",
      dayShort: "SUN",
      dateLabel: "Nov 16",
      tone: "light",
      isFullSpan: true,
      items: [
        {
          code: "Review",
          title: "Weekly Retrospective & Cognitive Recharge",
          room: "",
          time: "10:30 AM – 12:00 PM",
          kind: "nap39 Adaptive Schedule Review for Week 12",
        },
      ],
      footerRight: "2.5h Buffer & Rest",
      footerPill: "Ready for Week 12",
    },
  ],
  targetHorizonRange: "November 10 – November 16, 2025",
  totalLoadLabel: "Total Load: 26.5 hrs Academic Deep Work",
  horizonDays: [
    {
      id: "mon",
      dayShort: "MON",
      dateNum: "10",
      dateMeta: "Nov 10",
      tasksLabel: "4 tasks",
      hoursLabel: "4.0h",
    },
    {
      id: "tue",
      dayShort: "TUE",
      dateNum: "11",
      dateMeta: "Nov 11",
      tasksLabel: "5 tasks",
      hoursLabel: "5.5h",
    },
    {
      id: "wed",
      dayShort: "WED",
      dateNum: "12",
      dateMeta: "Nov 12",
      tasksLabel: "4 tasks",
      hoursLabel: "4.5h",
      isToday: true,
    },
    {
      id: "thu",
      dayShort: "THU",
      dateNum: "13",
      dateMeta: "Nov 13",
      tasksLabel: "6 tasks",
      hoursLabel: "6.0h",
    },
    {
      id: "fri",
      dayShort: "FRI",
      dateNum: "14",
      dateMeta: "Nov 14",
      tasksLabel: "NLP Final Exam",
      hoursLabel: "",
      isFinal: true,
      finalLabel: "FINAL",
    },
    {
      id: "sat",
      dayShort: "SAT",
      dateNum: "15",
      dateMeta: "Nov 15",
      tasksLabel: "3 tasks",
      hoursLabel: "4.0h",
    },
    {
      id: "sun",
      dayShort: "SUN",
      dateNum: "16",
      dateMeta: "Nov 16",
      tasksLabel: "Review",
      hoursLabel: "2.5h",
    },
  ],
  enrolledModules: [
    { label: "NLP (CS-402)", tone: "sage" },
    { label: "Python (CS-301)", tone: "neutral" },
    { label: "Linear Algebra", tone: "amber" },
  ],
  kpis: [
    {
      id: "avail",
      label: "PLANNED AVAILABILITY",
      value: "4.5",
      unit: "hrs / day",
      helper: "1.5h completed · 3.0h remaining",
      icon: "clock",
    },
    {
      id: "vel",
      label: "COGNITIVE VELOCITY",
      value: "Peak Prime",
      helper: "Post-lunch circadian window",
      icon: "zap",
    },
    {
      id: "stakes",
      label: "HIGH STAKES HORIZON",
      value: "2 Days",
      unit: "to NLP Final",
      helper: "85% syllabus completed",
      progressPercent: 85,
      icon: "brain",
    },
    {
      id: "ratio",
      label: "DAILY COMMITMENT RATIO",
      value: "4.5h",
      unit: "Study",
      helper: "6.5h College · 2.0h Rest · 8.0h Sleep",
      progressSegments: {
        donePercent: 34,
        pendingPercent: 32,
        missedPercent: 14,
      },
      icon: "list",
    },
  ],
  matrixDays: [
    { day: "MON" },
    { day: "TUE" },
    { day: "WED", badge: "TODAY", badgeTone: "dark" },
    { day: "THU" },
    { day: "FRI", badge: "FINAL", badgeTone: "crimson" },
    { day: "SAT" },
    { day: "SUN" },
  ],
  matrixRows: [
    {
      timeSlot: "07:30 – 09:00",
      cells: [
        { title: "VACANT", tone: "vacant" },
        { title: "SYSTEMS ARCH", subtitle: "ST 298", tone: "lecture" },
        { title: "VACANT BUFFER", tone: "vacant" },
        { title: "SYSTEMS ARCH", subtitle: "ST 298", tone: "lecture" },
        { title: "NLP PREP DRILL", subtitle: "ST 413", tone: "lecture" },
        { title: "CAPSTONE PREP", subtitle: "ST 413", tone: "lecture" },
        { title: "SLEEP / REST", tone: "vacant" },
      ],
    },
    {
      timeSlot: "09:00 – 10:30",
      cells: [
        { title: "SYSTEMS ARCH", subtitle: "ST 298", tone: "lecture" },
        { title: "VACANT", tone: "vacant" },
        { title: "SYSTEMS ARCH", subtitle: "ST 298", tone: "lecture" },
        { title: "VACANT", tone: "vacant" },
        {
          title: "NLP FINAL EXAM",
          subtitle: "HALL B · 09:00–11:30",
          tone: "exam",
        },
        { title: "PROJECT WORKSHOP", subtitle: "LAB 4", tone: "lecture" },
        { title: "VACANT", tone: "vacant" },
      ],
    },
    {
      timeSlot: "10:30 – 12:00",
      cells: [
        { title: "ALGORITHMS LAB", subtitle: "ST 411", tone: "lecture" },
        { title: "ALGORITHMS LAB", subtitle: "ST 411", tone: "lecture" },
        { title: "ALGORITHMS LAB", subtitle: "ST 411", tone: "lecture" },
        { title: "ALGORITHMS LAB", subtitle: "ST 411", tone: "lecture" },
        { title: "ALGORITHMS LAB", subtitle: "ST 411", tone: "lecture" },
        { title: "WEB SYSTEMS", subtitle: "ST 413", tone: "lecture" },
        { title: "WEB SYSTEMS", subtitle: "ST 413", tone: "lecture" },
      ],
    },
    {
      timeSlot: "12:00 – 01:00",
      isFullBanner: true,
      bannerText: "LUNCH BREAK & COGNITIVE DECOMPRESSION",
      cells: [],
    },
    {
      timeSlot: "01:00 – 04:00",
      cells: [
        { title: "VACANT BUFFER", tone: "vacant" },
        { title: "METHODS & PROJ MGT", subtitle: "ST 111 (13:00–15:00)", tone: "lecture" },
        {
          title: "CS-402 · NLP",
          subtitle: "Transformer Attention (90m)",
          tone: "deep",
        },
        { title: "METHODS & PROJ MGT", subtitle: "ST 111", tone: "lecture" },
        { title: "VACANT POST-EXAM", tone: "vacant" },
        { title: "VACANT", tone: "vacant" },
        { title: "VACANT", tone: "vacant" },
      ],
    },
    {
      timeSlot: "04:00 – 06:00",
      cells: [
        { title: "VACANT BUFFER", tone: "vacant" },
        { title: "CS PROJECT 1", subtitle: "ST 413", tone: "lecture" },
        {
          title: "CS-301 · Python",
          subtitle: "Asyncio Event Loops (75m)",
          tone: "deep",
        },
        {
          title: "AI TARGET BUFFER",
          subtitle: "Python Catchup (45m) · 17:00–17:45",
          tone: "buffer",
        },
        { title: "VACANT", tone: "vacant" },
        { title: "VACANT", tone: "vacant" },
        { title: "VACANT", tone: "vacant" },
      ],
    },
    {
      timeSlot: "06:30 – 08:00",
      cells: [
        { title: "TECH WRITING", subtitle: "ENG & COMM", tone: "lecture" },
        { title: "VACANT", tone: "vacant" },
        {
          title: "MATH-202 · LinAlg",
          subtitle: "Orthogonal Projections (60m)",
          tone: "vacant",
        },
        { title: "VACANT", tone: "vacant" },
        { title: "COMM CELEBRATION", tone: "lecture" },
        { title: "VACANT", tone: "vacant" },
        { title: "PLANNING", tone: "vacant" },
      ],
    },
    {
      timeSlot: "08:00 – 09:30",
      cells: [
        { title: "REVISION", tone: "vacant" },
        { title: "CS-402 RECALL", tone: "olive" },
        {
          title: "CS-402 PYQ",
          subtitle: "Speed Drill & Flashcards (60m)",
          tone: "deep",
        },
        { title: "PRE-EXAM REVIEW", tone: "olive" },
        { title: "REST", tone: "vacant" },
        { title: "READING", tone: "vacant" },
        { title: "WIND DOWN", tone: "vacant" },
      ],
    },
  ],
  selectedDayTitle: "Topic-Wise Allocation · Wednesday Nov 12",
  allocations: [
    {
      id: "al-1",
      code: "CS-402 · NLP",
      priority: "High Priority",
      timeRange: "14:00 – 15:30 (90m)",
      title: "Transformer Multi-Head Attention Mechanisms",
      description:
        "Self-attention matrices (Q, K, V), scaled dot-product derivation, softmax distribution.",
      metaPill: "5/5 Derivation MCQs verified",
      metaRight: "Retention estimate: 92%",
      status: "Completed",
      done: true,
    },
    {
      id: "al-2",
      code: "CS-301 · Python",
      priority: "High Priority",
      timeRange: "16:00 – 17:15 (75m)",
      title: "Asyncio Event Loops & Coroutines",
      description:
        "Concurrency patterns, gathering async tasks with asyncio.gather and exception handling in coroutines.",
      metaPill: "2 Practice Scripts",
      metaRight: "Elapsed: 40m / 75m",
      status: "In Progress",
      elapsedPercent: 53,
      elapsedLabel: "Elapsed: 40m / 75m",
      done: false,
    },
    {
      id: "al-3",
      code: "MATH-202 · Linear Algebra",
      priority: "Medium Priority",
      timeRange: "18:30 – 19:30 (60m)",
      title: "Orthogonal Projections & Gram-Schmidt",
      description:
        "Subspace decompositions, projection matrix calculation formulas, solving least squares problems.",
      metaPill: "4 Textbook Proofs (Ch 6.3)",
      metaRight: "Upcoming in 1 hr 15 min",
      status: "Scheduled",
      done: false,
    },
    {
      id: "al-4",
      code: "CS-402 · NLP",
      priority: "Exam Crunch",
      timeRange: "20:00 – 21:00 (60m)",
      title: "2023 PYQ Speed Drill & Flashcards",
      description:
        "Speed-drill 15 long answer problems from the 2023 Autumn exam archive. Flashcard blitz on positional embeddings and self-attention heads.",
      metaPill: "Past Year Exam Paper 2023",
      metaRight: "Final review before Friday",
      status: "Scheduled",
      done: false,
    },
  ],
  workloadAnalysis:
    "Wednesday is weighted 65% toward conceptual reasoning and 35% practice problem sets. Evening recall session is scheduled during optimal memory consolidation time.",
  footerStateTitle: "Schedule State: Active & Autonomous",
  footerStateSubtitle:
    "Real-time sync engaged with Search Tasks, Syllabus Progress, and Analytics Engine.",
};

export const tasksData: TasksData = {
  milestoneBanner: {
    title: "Milestone Achieved!",
    xp: "+50 XP Awarded",
    message:
      'Congratulations Aria! You completed "Linear Algebra – Matrix Eigenvalues". Daily study streak locked at 14 days!',
  },
  cadence: {
    total: 6,
    done: 4,
    remaining: 2,
  },
  subjects: [
    "Natural Language Processing (CS-402)",
    "Python & Advanced Algorithms",
    "Linear Algebra & Optimization",
  ],
  tasks: [
    {
      id: "tk-1",
      priority: "High Priority",
      subject: "Natural Language Processing (CS-402)",
      subjectCode: "CS-402",
      topic: "Transformer Architecture",
      timeRange: "Today · 02:00 PM – 03:30 PM (90m allocated)",
      title: "NLP – Transformer Architecture & Self-Attention Derivation",
      status: "In Progress",
      resourceCount: 2,
      subtasks: [
        {
          id: "st-1",
          label: "Read Chapter 12 on Self-Attention Mechanism",
          completed: true,
          meta: "Completed 02:25 PM",
        },
        {
          id: "st-2",
          label: "Understand Scaled Dot-Product mathematical formulation",
          completed: true,
          meta: "Completed 02:45 PM",
        },
        {
          id: "st-3",
          label:
            "Prepare concise flashcard notes on Query, Key, Value vectors",
          completed: true,
          meta: "Completed 03:05 PM",
        },
        {
          id: "st-4",
          label: "Solve 2023 PYQ Question 4b on Multi-Head Attention",
          completed: true,
          meta: "Completed 03:25 PM",
        },
        {
          id: "st-5",
          label: "Revise positional encoding concepts and write summary formula",
          completed: false,
          meta: "Estimated 15m",
        },
      ],
    },
    {
      id: "tk-2",
      priority: "High Priority",
      subject: "Python & Advanced Algorithms",
      subjectCode: "CS-301",
      topic: "Asyncio Event Loop",
      timeRange: "Today · 04:00 PM – 05:15 PM (75m)",
      title: "Python – Asyncio Event Loop & Coroutines Debugging",
      status: "Pending",
      resourceCount: 2,
      subtasks: [
        {
          id: "st-6",
          label: "Compare asyncio.gather vs TaskGroup error propagation",
          completed: true,
          meta: "Completed 04:10 PM",
        },
        {
          id: "st-7",
          label: "Trace blocking I/O bottlenecks in event loop demo",
          completed: true,
          meta: "Completed 04:28 PM",
        },
        {
          id: "st-8",
          label: "Implement bidirectional yield coroutine test harness",
          completed: false,
          meta: "Estimated 20m",
        },
        {
          id: "st-9",
          label: "Run 2024 Midterm Python concurrency drill",
          completed: false,
          meta: "Estimated 25m",
        },
      ],
    },
    {
      id: "tk-3",
      priority: "Medium Priority",
      subject: "Linear Algebra & Optimization",
      subjectCode: "MATH-201",
      topic: "Eigenvalues & Eigenvectors",
      timeRange: "Completed at 11:28 AM · (90 min session)",
      title: "Linear Algebra – Matrix Eigenvalues & Eigenvectors",
      status: "Completed",
      xpAwarded: 50,
      resourceCount: 1,
      subtasks: [
        {
          id: "st-10",
          label: "Derive characteristic polynomial roots for 3x3 symmetric matrix",
          completed: true,
          meta: "Completed 10:15 AM",
        },
        {
          id: "st-11",
          label: "Verify orthogonal diagonalization theorem",
          completed: true,
          meta: "Completed 10:35 AM",
        },
        {
          id: "st-12",
          label: "Solve spectral theorem proof exercises",
          completed: true,
          meta: "Completed 10:55 AM",
        },
        {
          id: "st-13",
          label: "Complete Gram-Schmidt basis normalization check",
          completed: true,
          meta: "Completed 11:12 AM",
        },
        {
          id: "st-14",
          label: "Log 5/5 self-quiz answers",
          completed: true,
          meta: "Completed 11:28 AM",
        },
      ],
    },
    {
      id: "tk-4",
      priority: "High Priority",
      subject: "Natural Language Processing (CS-402)",
      subjectCode: "CS-402",
      topic: "PYQ Revision",
      timeRange: "Tonight · 08:00 PM – 09:00 PM (60 min)",
      title: "Previous-Year Paper Review: 2023 NLP Midterms Q1 to Q5",
      status: "Upcoming",
      resourceCount: 3,
      subtasks: [
        {
          id: "st-15",
          label: "Attempt Q1–Q2 short theory proofs under 15-min timer",
          completed: false,
          meta: "Estimated 15m",
        },
        {
          id: "st-16",
          label: "Solve Q3–Q4 attention & embedding derivations",
          completed: false,
          meta: "Estimated 25m",
        },
        {
          id: "st-17",
          label: "Review rubric grading notes & tag weak concepts",
          completed: false,
          meta: "Estimated 20m",
        },
      ],
    },
  ],
  aiRecommendation:
    "Your retention rate peaks between 02:00 PM and 04:00 PM. We have allocated the complex Self-Attention derivations during this window.",
};

export const analyticsData: AnalyticsData = {
  eyebrow: "COGNITIVE SYNTHESIS & METRICS · Semester 5 · Week 11",
  weekLabel: "This Week (Nov 10 – Nov 16)",
  modelVersion: "Live Model v4.8",
  title: "Performance & Study Analytics",
  kpis: [
    {
      id: "total-hours",
      label: "TOTAL STUDY HOURS",
      value: "148.5",
      unit: "hrs",
      helper: "+18.2% vs last month",
      sparkline: [25, 34, 30, 44, 48, 60, 72],
      icon: "clock",
    },
    {
      id: "weekly-commit",
      label: "WEEKLY COMMITMENT",
      value: "32.0",
      unit: "/ 35.0 hrs",
      pillText: "91% reached",
      pillTone: "sage",
      progressPercent: 91,
      icon: "clock",
    },
    {
      id: "daily-rhythm",
      label: "DAILY AVERAGE RHYTHM",
      value: "4.6",
      unit: "hrs / day",
      helper: "Target: 4.5 hrs/day",
      pillText: "Optimal Pacing",
      pillTone: "sage",
      icon: "clock",
    },
    {
      id: "execution-ratio",
      label: "TASK EXECUTION RATIO",
      value: "79.2%",
      unit: "38 of 48 Tasks",
      helper: "38 Done · 7 Pend · 3 Miss",
      progressSegments: {
        donePercent: 79,
        pendingPercent: 15,
        missedPercent: 6,
      },
      icon: "list",
    },
  ],
  dailyChart: {
    title: "Monday–Sunday Study Time & Focus Quality",
    subtitle:
      "Detailed breakdown of deep analytical sessions versus revision checkpoints",
    targetHours: 4.5,
    days: [
      { day: "Mon", deepFocus: 3.1, reviewDrills: 0.9 },
      { day: "Tue", deepFocus: 4.2, reviewDrills: 1.3 },
      { day: "Wed", deepFocus: 3.2, reviewDrills: 1.3, isToday: true },
      { day: "Thu", deepFocus: 4.5, reviewDrills: 1.5 },
      { day: "Fri", deepFocus: 3.7, reviewDrills: 1.3 },
      { day: "Sat", deepFocus: 2.9, reviewDrills: 1.1 },
      { day: "Sun", deepFocus: 1.7, reviewDrills: 0.8 },
    ],
    projectionTitle:
      "Thursday Projection: Peak Productivity Window (2:00 PM – 5:00 PM)",
    projectionRecommendation: "Recommended: Block NLP Transformer derivations",
  },
  consistency: {
    streakDays: 14,
    milestoneHint: "7 days to 21d badge",
    circadianScore: "94.2%",
    varianceNote: "Calculated via daily start timestamp variance (±18m)",
    completedCountLabel: "5 of 6 Completed",
    objectives: [
      {
        id: "obj-1",
        label: "Complete 20 CS practice drills",
        progress: "20/20",
        done: true,
      },
      {
        id: "obj-2",
        label: "Maintain 4+ hrs study for 5 days",
        progress: "5/5",
        done: true,
      },
      {
        id: "obj-3",
        label: "MATH-201 Subspace Matrix Deck",
        progress: "14/20 cards",
        done: false,
      },
    ],
    updatedLabel: "Updated 6 mins ago via Calendar sync",
  },
  subjectReadiness: [
    {
      id: "sr-1",
      code: "CS-402",
      name: "Natural Language Processing",
      readinessLabel: "Readiness: High",
      readinessTone: "sage",
      percent: 78,
      examMeta: "Exam in 12 days (Nov 14) · Est. 8.5 hrs to 100%",
      focusVector:
        "Focus Vector: Positional Encoding & Multihead Attention proofs",
    },
    {
      id: "sr-2",
      code: "CS-301",
      name: "Python & Advanced Algorithms",
      readinessLabel: "Readiness: On Track",
      readinessTone: "neutral",
      percent: 65,
      examMeta: "Exam in 19 days (Nov 20) · Est. 14.0 hrs to 100%",
      focusVector:
        "Focus Vector: Asyncio Event Loop & Coroutine Scheduling",
    },
    {
      id: "sr-3",
      code: "MATH-201",
      name: "Linear Algebra & Optimization",
      readinessLabel: "Needs Attention",
      readinessTone: "crimson",
      percent: 45,
      examMeta: "Exam in 27 days (Nov 28) · Est. 21.0 hrs to 100%",
      focusVector:
        "Flagged: Subspace Decompositions & SVD Calculations",
    },
  ],
  cognitiveWindow: {
    totalWeeklyHours: "32.0",
    slices: [
      {
        label: "Morning (08:00 - 12:00)",
        timeRange: "08:00 - 12:00",
        percent: "25%",
        hours: "(8.0h)",
        tone: "sand",
      },
      {
        label: "Afternoon (13:00 - 17:30)",
        timeRange: "13:00 - 17:30",
        percent: "45%",
        hours: "(14.5h)",
        tone: "dark",
      },
      {
        label: "Evening (18:30 - 22:00)",
        timeRange: "18:30 - 22:00",
        percent: "30%",
        hours: "(9.5h)",
        tone: "sage",
      },
    ],
    synthesisConfidence: "High Confidence",
    synthesisText:
      "Your memory consolidation and retention rate peaks decisively between 02:00 PM and 04:30 PM. Allocating complex algorithmic derivations during this diurnal window yields 22% faster recall during quiz evaluations.",
    optimalSlot: "2:30 PM · NLP Models",
  },
};

export const rewardsData: RewardsData = {
  eyebrow: "ACADEMIC MOTIVATION & RECOGNITION ENGINE",
  title: "Rewards & Achievements",
  subtitle:
    "Quantitative rigor meets habit mechanics. Tracking cognitive velocity for Aria Chen.",
  summaryPills: {
    xp: "2,450",
    levelLabel: "Lvl 7 · Cognitive Scholar",
    nextXp: "3,000 XP",
    remainingXp: "550 XP remaining",
    streakDays: "14 Days",
  },
  heroMilestone: {
    badge: "MILESTONE REACHED",
    syncedAgo: "Synchronized 18m ago",
    title: "Level 7 Milestone Unlocked: Derivation Master",
    description:
      "You've solved 25+ algorithmic derivations across Deep Learning and maintained a disciplined 14-day study cadence. +150 XP bonus credited to your academic repertoire.",
    progressLabel: "Progress toward Level 8 (Master Researcher)",
    currentXp: 2450,
    targetXp: 3000,
    percent: 81.6,
    nextReward: "Level 8 Reward: Custom AI Exam Synthesizer",
    remainingLabel: "550 XP to unlock",
    levelShort: "LVL 07",
    rankLabel: "Rank #3 in CS-402",
  },
  kpis: {
    academicCapital: {
      value: "2,450",
      delta: "+320 this week",
      description:
        "Average yield: +50 XP per completed syllabus checklist & quiz verification.",
      inflowBars: [28, 42, 34, 65, 58, 72, 92],
    },
    consistencyCadence: {
      value: "14 Days",
      tag: "Personal Record",
      description:
        "Daily habit active since Nov 1st. Uninterrupted retrieval rhythm.",
      freezeLabel: "Streak Freeze Token · Protects 1 missed session",
      freezeStatus: "1 Ready",
    },
    honorRegistry: {
      value: "12",
      total: "/ 18",
      completion: "66.7% Completion",
      description:
        "6 specialty badges remaining to complete before Fall 2025 Finals.",
      masteryPercent: 78,
    },
  },
  badges: [
    {
      id: "bd-1",
      title: "Transformer Tamer",
      tag: "CS-402",
      description:
        "Solved all multi-head self-attention derivation problems and verified architectural proofs.",
      status: "Earned",
      xpLabel: "+100 XP",
      dateOrProgressLabel: "Earned Nov 11, 2025",
      icon: "brain",
    },
    {
      id: "bd-2",
      title: "Fortnight Focus",
      tag: "Habit",
      description:
        "Maintained a 14-day consecutive active study streak without dropping below 45m daily.",
      status: "Earned",
      xpLabel: "+150 XP",
      dateOrProgressLabel: "Earned Today",
      icon: "zap",
    },
    {
      id: "bd-3",
      title: "Night Owl Architect",
      tag: "Deep Focus",
      description:
        "Completed 10 deep evening study sessions between 8 PM – 12 AM with 90%+ measured focus.",
      status: "Earned",
      xpLabel: "+75 XP",
      dateOrProgressLabel: "Earned Nov 08, 2025",
      icon: "moon",
    },
    {
      id: "bd-4",
      title: "PYQ Cracker",
      tag: "Exams",
      description:
        "Completed 15+ previous years question papers across Operating Systems and NLP archives.",
      status: "Earned",
      xpLabel: "+120 XP",
      dateOrProgressLabel: "Earned Nov 05, 2025",
      icon: "book",
    },
    {
      id: "bd-5",
      title: "Async Virtuoso",
      tag: "CS-308",
      description:
        "Master Python concurrency, event loops, and asyncio coroutines without thread locks.",
      status: "In Progress",
      xpLabel: "+100 XP upon completion",
      dateOrProgressLabel: "4 of 5 modules completed",
      progressPercent: 80,
      icon: "code",
    },
    {
      id: "bd-6",
      title: "Matrix Conqueror",
      tag: "MATH-220",
      description:
        "Complete all Linear Algebra subspace proofs and Gram-Schmidt orthogonalizations.",
      status: "In Progress",
      xpLabel: "+150 XP upon completion",
      dateOrProgressLabel: "2 of 5 proofs solved",
      progressPercent: 40,
      icon: "grid",
    },
    {
      id: "bd-7",
      title: "Finals Centurion",
      tag: "Capstone",
      description:
        "Score in the top 5% on the full-length AI mock test simulation for CS Semester 5.",
      status: "Locked",
      xpLabel: "+250 XP reward",
      dateOrProgressLabel: "Unlocks Dec 01, 2025",
      icon: "lock",
    },
  ],
  challenges: [
    {
      id: "ch-1",
      title: "Weekend Exam Sprint",
      description:
        "Log 8 hours of concentrated revision between Saturday and Sunday.",
      rewardPill: "+200 XP",
      rewardDetail: '"Weekend Warrior" badge',
      progressText: "0 / 8 hrs",
      progressPercent: 0,
      icon: "hourglass",
    },
    {
      id: "ch-2",
      title: "Checklist Perfectionist",
      description:
        "Complete 100% of study checklist tasks for 5 consecutive calendar days.",
      rewardPill: "+ Streak Token",
      rewardDetail: "1 Freeze Granted",
      progressText: "3 / 5 days",
      progressPercent: 60,
      icon: "sliders",
    },
    {
      id: "ch-3",
      title: "Early Bird Recall",
      description:
        "Complete 1 morning spaced-repetition flashcard review before 09:00 AM.",
      rewardPill: "+50 XP",
      rewardDetail: "Claimed 08:42 AM",
      progressText: "1 / 1 Completed",
      progressPercent: 100,
      done: true,
      icon: "sun",
    },
  ],
  challengesExpiresIn: "2 Days Left",
  xpLog: [
    {
      id: "xp-1",
      title: "Checklist: NLP Attention",
      subtitle: "Task checklist 'Transformer Architecture' verified.",
      xp: "+50 XP",
      timestamp: "Today · 03:25 PM",
      tone: "check",
    },
    {
      id: "xp-2",
      title: "Python Generators Quiz",
      subtitle: "10/10 Score on Python yield & generator expressions.",
      xp: "+40 XP",
      timestamp: "Today · 01:15 PM",
      tone: "quiz",
    },
    {
      id: "xp-3",
      title: "14-Day Streak Unlocked",
      subtitle: "Fortnight continuous study habit bonus applied.",
      xp: "+150 XP",
      timestamp: "Today · 09:00 AM",
      tone: "streak",
    },
    {
      id: "xp-4",
      title: "Memory Retention Session",
      subtitle: "Reviewed 48 Leitner flashcards for Linear Algebra.",
      xp: "+35 XP",
      timestamp: "Yesterday · 07:40 PM",
      tone: "cards",
    },
  ],
  roadmapPaceBadge: "Semester Pace: +42% ahead of target",
  roadmap: [
    {
      level: "LEVEL 6",
      state: "completed",
      title: "Active Synthesizer",
      description:
        "Unlocked Automated Flashcard Generation & Syllabus Parsing.",
      xpFooter: "Completed at 1,800 XP",
    },
    {
      level: "LEVEL 7 (ACTIVE)",
      state: "active",
      title: "Cognitive Scholar",
      description:
        "Derivation Master unlocked, 14-day study rhythm established.",
      xpFooter: "2,450 / 3,000 XP",
    },
    {
      level: "LEVEL 8 (TARGET)",
      state: "target",
      title: "Master Researcher",
      description:
        "Unlocks AI Custom Exam Synthesizer & PDF Margin Copilot.",
      xpFooter: "Requires 3,000 XP (+550 XP)",
    },
    {
      level: "LEVEL 9",
      state: "locked",
      title: "Cognitive Fellow",
      description:
        "Unlocks Global AI Research Assistant & Peer Collaboration Hub.",
      xpFooter: "Requires 4,000 XP",
    },
  ],
};

export const historyData: HistoryData = {
  eyebrow: "ACADEMIC VAULT > ACTIVITY CHRONOLOGY",
  title: "Academic Activity & History",
  subtitle:
    "Chronological archive of completed study sessions, uploaded syllabus documents, verified checklists, and milestone awards for Aria Chen.",
  semesterOptions: ["Fall Semester 2025", "Spring Semester 2025"],
  kpis: [
    {
      id: "h-cadence",
      label: "STUDY CADENCE",
      value: "42",
      unit: "Sessions",
      helper: "100% semester on-track",
      progressPercent: 100,
      icon: "clock",
    },
    {
      id: "h-tasks",
      label: "CHECKLIST TASKS",
      value: "128",
      unit: "Verified",
      pillText: "100% Fidelity",
      pillTone: "amber",
      helper: "zero bypass",
      progressPercent: 100,
      icon: "check",
    },
    {
      id: "h-xp",
      label: "TOTAL HONOR XP",
      value: "+2,450",
      unit: "XP",
      helper: "+180 XP earned today (Lvl 7)",
      progressPercent: 82,
      icon: "award",
    },
    {
      id: "h-consistency",
      label: "COGNITIVE CONSISTENCY",
      value: "94.2%",
      unit: "Circadian",
      helper: "Prime focus 08:30–11:45",
      progressPercent: 94,
      icon: "brain",
    },
  ],
  subjectFilters: ["CS-402 NLP", "CS-301 Python", "MATH-201 LinAlg"],
  groups: [
    {
      id: "today",
      label: "Today",
      dateLabel: "Wednesday, Nov 12, 2025",
      summaryPill: "4 events logged · +250 XP",
    },
    {
      id: "yesterday",
      label: "Yesterday",
      dateLabel: "Tuesday, Nov 11, 2025",
      summaryPill: "3 events logged · +100 XP",
    },
    {
      id: "earlier",
      label: "Earlier this Week",
      dateLabel: "Monday, Nov 10, 2025",
      summaryPill: "2 events logged · Ingested",
    },
  ],
  records: [
    {
      id: "hr-1",
      logId: "LOG #2625 · CS402 · 882",
      groupId: "today",
      subjectCode: "CS-402 NLP",
      type: "Checklist",
      typeLabel: "Task Checklist Verification",
      time: "03:25 PM",
      completedDateTime: "Completed on Nov 12, 2025 at 03:25 PM · Verified on Aria Chen's primary device.",
      title: "NLP – Multi-Head Attention Derivation",
      description:
        "Rigorous mathematical proof verifying scaled dot-product attention shapes, softmax temperature scaling factor, and projected query-key-value tensor contractions.",
      rightTag: "+50 XP",
      rightTagTone: "amber",
      unitLabel: "Unit 2: Transformer Foundations",
      duration: "90 mins",
      durationSub: "Unbroken block",
      cognitiveScore: "96%",
      cognitiveSub: "Deep focus cadence",
      verification: "5 / 5 Items",
      verificationSub: "100% Verified",
      totalYield: "+65 XP",
      yieldSub: "+50 Base, +15 Multiplier",
      linkedResource: {
        name: "Unit2_Attention_Transformers.docx",
        subtitle: "Class Lecture Notes & Derivations",
      },
      aiAuditNote:
        "Aria Chen proved mathematical convergence for softmax attention invariance under constant key scalar translation. Next suggested task: PyTorch matrix implementation.",
      verifiedCriteria: [
        "Read Jurafsky Ch 12.3",
        "Scaled Dot-Product formula",
        "Flashcard derivation notes",
        "2023 PYQ Question 4b",
        "Positional encoding sinusoids summary",
      ],
    },
    {
      id: "hr-2",
      logId: "LOG #2624 · CS301 · 419",
      groupId: "today",
      subjectCode: "CS-301 Python",
      type: "Session",
      typeLabel: "Completed Study Session",
      time: "01:15 PM",
      completedDateTime: "Completed on Nov 12, 2025 at 01:15 PM · Verified on Aria Chen's primary device.",
      title: "Python Generators & Async Tasks",
      description:
        "Verified asyncio.gather and event loop exception handling pipelines. Implemented bidirectional yield coroutine test harness.",
      rightTag: "1h 15m",
      rightTagTone: "neutral",
      unitLabel: "Unit 3: Concurrency & Coroutines",
      duration: "75 mins",
      durationSub: "Focus: 92%",
      cognitiveScore: "92%",
      cognitiveSub: "Pomodoro Audio Ambient",
      verification: "4 / 4 Items",
      verificationSub: "0 Distraction Flags",
      totalYield: "+40 XP",
      yieldSub: "Session completion yield",
      linkedResource: {
        name: "Concurrency_Asyncio_Notes.pdf",
        subtitle: "Python Concurrency Reference",
      },
      aiAuditNote:
        "Exception shielding inside gather pipelines was validated with clean unit assertions. Ready for 2024 midterm practice drills.",
      footerNote: "Pomodoro Audio Ambient · 0 Distraction Flags",
    },
    {
      id: "hr-3",
      logId: "LOG #2621 · STREAK · 014",
      groupId: "today",
      subjectCode: "CS-402 NLP",
      type: "Streak",
      typeLabel: "Milestone Unlocked",
      time: "09:00 AM",
      completedDateTime: "Awarded on Nov 12, 2025 at 09:00 AM · Habit Engine Sync.",
      title: "14-Day Consecutive Study Streak",
      description:
        "Badge awarded: Fortnight Focus. Circadian lock permanently synced in Honor Registry.",
      rightTag: "+150 XP Bonus",
      rightTagTone: "dark",
      unitLabel: "Consistency Engine",
      duration: "14 Days",
      durationSub: "Continuous streak",
      cognitiveScore: "94%",
      cognitiveSub: "Circadian regularity",
      verification: "14 / 14 Days",
      verificationSub: "Zero missed days",
      totalYield: "+150 XP",
      yieldSub: "Streak milestone bonus",
      aiAuditNote:
        "Two full weeks of disciplined daily recall completed without using a Streak Freeze token.",
    },
    {
      id: "hr-4",
      logId: "LOG #2620 · CARDS · 018",
      groupId: "today",
      subjectCode: "MATH-201 LinAlg",
      type: "Flashcards",
      typeLabel: "Early Bird Spaced Repetition",
      time: "08:42 AM",
      completedDateTime: "Completed on Nov 12, 2025 at 08:42 AM · Leitner Box Sync.",
      title: "18 Flashcards Reviewed (94% Accuracy)",
      description:
        "Morning active-recall pass covering CS-402 & MATH-201 core formulas before campus lectures.",
      rightTag: "+50 XP",
      rightTagTone: "neutral",
      unitLabel: "CS-402 & MATH-201",
      duration: "24 mins",
      durationSub: "Morning recall",
      cognitiveScore: "94%",
      cognitiveSub: "17 of 18 mastered",
      verification: "18 Cards",
      verificationSub: "1 flagged for review",
      totalYield: "+50 XP",
      yieldSub: "Early bird bonus",
      aiAuditNote:
        "Orthogonal Projections card was scheduled for a 24-hour reinforcement loop based on recall latency.",
      alertNote: "17 Mastered · 1 Needs Reinforcement (Orthogonal Projections)",
    },
    {
      id: "hr-5",
      logId: "LOG #2614 · SCHED · 740",
      groupId: "yesterday",
      subjectCode: "CS-301 Python",
      type: "Reschedule",
      typeLabel: "Autonomous AI Reschedule",
      time: "07:40 PM",
      completedDateTime: "Approved on Nov 11, 2025 at 07:40 PM · Adaptive Scheduler.",
      title: "Cadence Balance: Python Coroutines",
      description:
        "Identified 30-minute missed block from afternoon lab delay. Reallocated buffer capacity cleanly to Thursday at 05:00 PM without compromising evening rest threshold.",
      rightTag: "Approved by Aria",
      rightTagTone: "sage",
      unitLabel: "Adaptive Scheduler",
      duration: "30 mins",
      durationSub: "Reallocated block",
      cognitiveScore: "100%",
      cognitiveSub: "Sleep threshold intact",
      verification: "Approved",
      verificationSub: "Zero deadline drift",
      totalYield: "0 XP",
      yieldSub: "Schedule optimization",
      aiAuditNote:
        "Thursday 17:00–17:45 buffer absorbed the truncated Python Coroutines block while preserving Friday NLP Final Exam readiness.",
    },
    {
      id: "hr-6",
      logId: "LOG #2612 · BADGE · 402",
      groupId: "yesterday",
      subjectCode: "CS-402 NLP",
      type: "Badge",
      typeLabel: "Badge Unlocked",
      time: "04:10 PM",
      completedDateTime: "Unlocked on Nov 11, 2025 at 04:10 PM · Honor Registry.",
      title: "Transformer Tamer",
      description:
        "Solved all multi-head self-attention derivations & passed algorithmic query verification.",
      rightTag: "+100 XP",
      rightTagTone: "neutral",
      unitLabel: "Unit 2 Mastery",
      duration: "Milestone",
      durationSub: "CS-402 Honor Badge",
      cognitiveScore: "98%",
      cognitiveSub: "All proofs passed",
      verification: "Verified",
      verificationSub: "Added to registry",
      totalYield: "+100 XP",
      yieldSub: "Badge unlock reward",
      aiAuditNote:
        "Badge added to Honor Registry. Contributes toward Level 8 Master Researcher progression.",
    },
    {
      id: "hr-7",
      logId: "LOG #2610 · MATH201 · 113",
      groupId: "yesterday",
      subjectCode: "MATH-201 LinAlg",
      type: "Session",
      typeLabel: "Completed Study Block",
      time: "11:30 AM",
      completedDateTime: "Completed on Nov 11, 2025 at 11:30 AM.",
      title: "Linear Algebra – Subspace Decompositions",
      description:
        "Completed 4 textbook proofs on null space orthogonal complements & rank-nullity theorem applications.",
      rightTag: "1h 30m",
      rightTagTone: "neutral",
      unitLabel: "Unit 2: Vector Subspaces",
      duration: "90 mins",
      durationSub: "Proof practice",
      cognitiveScore: "90%",
      cognitiveSub: "4 textbook proofs",
      verification: "4 / 4 Proofs",
      verificationSub: "Self-checked",
      totalYield: "+45 XP",
      yieldSub: "Study block completion",
      aiAuditNote:
        "Strong command of rank-nullity proofs; SVD calculation drills remain flagged for next session.",
    },
    {
      id: "hr-8",
      logId: "LOG #2605 · INGEST · 515",
      groupId: "earlier",
      subjectCode: "CS-402 NLP",
      type: "Ingestion",
      typeLabel: "Resource Ingested",
      time: "05:15 PM",
      completedDateTime: "Ingested on Nov 10, 2025 at 05:15 PM · Syllabus Parser.",
      title: "NLP Exam Past Papers & Syllabus Corpus",
      description:
        "Ingested CS402_NLP_Midterm_2023.pdf and NLP_Syllabus_2025.pdf. System mapped 42 recurring exam topics and estimated topic difficulty tiers.",
      rightTag: "14 Curricular Units Mapped",
      rightTagTone: "sage",
      unitLabel: "Corpus Indexing",
      duration: "2 Files",
      durationSub: "4.5 MB parsed",
      cognitiveScore: "94.8%",
      cognitiveSub: "Exam alignment",
      verification: "42 Topics",
      verificationSub: "14 Units mapped",
      totalYield: "Indexed",
      yieldSub: "Corpus baseline ready",
      attachments: [
        { name: "CS402_NLP_Midterm_2023.pdf", size: "3.4 MB" },
        { name: "NLP_Syllabus_2025.pdf", size: "1.1 MB" },
      ],
      aiAuditNote:
        "Cross-referenced 2023 Midterm questions with 2025 syllabus units to prioritize Multi-Head Attention and Word2Vec.",
    },
    {
      id: "hr-9",
      logId: "LOG #2602 · TIER · 007",
      groupId: "earlier",
      subjectCode: "CS-402 NLP",
      type: "Tier",
      typeLabel: "Tier Upgrade",
      time: "02:00 PM",
      completedDateTime: "Upgraded on Nov 10, 2025 at 02:00 PM.",
      title: "Level 7: Cognitive Scholar",
      description:
        "Earned through continuous derivation proofs and adherence to uninterrupted study pacing.",
      rightTag: "2,450 XP Threshold",
      rightTagTone: "amber",
      unitLabel: "Progression Roadmap",
      duration: "Level 7",
      durationSub: "Active Tier",
      cognitiveScore: "Top Tier",
      cognitiveSub: "Class of 2026",
      verification: "Unlocked",
      verificationSub: "550 XP to Level 8",
      totalYield: "+150 XP",
      yieldSub: "Tier advancement bonus",
      aiAuditNote:
        "Level 7 unlocked custom derivation tracking. Reach 3,000 XP to unlock Level 8: Master Researcher.",
    },
  ],
  totalArchiveCount: 42,
};
