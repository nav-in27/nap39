export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type TopicStatus = "pending" | "in_progress" | "done" | "revised";

export type StudySessionStatus =
  | "planned"
  | "done"
  | "missed"
  | "rescheduled";

export type ProfileRow = {
  id: string;
  name: string | null;
  xp: number;
  streak: number;
  last_active_date: string | null;
  created_at: string;
};

export type ProfileInsert = {
  id: string;
  name?: string | null;
  xp?: number;
  streak?: number;
  last_active_date?: string | null;
  created_at?: string;
};

export type ProfileUpdate = {
  id?: string;
  name?: string | null;
  xp?: number;
  streak?: number;
  last_active_date?: string | null;
  created_at?: string;
};

export type SubjectRow = {
  id: string;
  user_id: string;
  name: string;
  exam_date: string | null;
  syllabus_hash: string | null;
  status: string;
  created_at: string;
};

export type SubjectInsert = {
  id?: string;
  user_id: string;
  name: string;
  exam_date?: string | null;
  syllabus_hash?: string | null;
  status?: string;
  created_at?: string;
};

export type SubjectUpdate = {
  id?: string;
  user_id?: string;
  name?: string;
  exam_date?: string | null;
  syllabus_hash?: string | null;
  status?: string;
  created_at?: string;
};

export type UnitRow = {
  id: string;
  subject_id: string;
  name: string;
  order_index: number;
  created_at: string;
};

export type UnitInsert = {
  id?: string;
  subject_id: string;
  name: string;
  order_index?: number;
  created_at?: string;
};

export type UnitUpdate = {
  id?: string;
  subject_id?: string;
  name?: string;
  order_index?: number;
  created_at?: string;
};

export type TopicRow = {
  id: string;
  unit_id: string | null;
  subject_id: string;
  user_id: string;
  name: string;
  difficulty: number;
  importance: number;
  confidence: number;
  status: TopicStatus;
  estimated_minutes: number;
  created_at: string;
};

export type TopicInsert = {
  id?: string;
  unit_id?: string | null;
  subject_id: string;
  user_id: string;
  name: string;
  difficulty?: number;
  importance?: number;
  confidence?: number;
  status?: TopicStatus;
  estimated_minutes?: number;
  created_at?: string;
};

export type TopicUpdate = {
  id?: string;
  unit_id?: string | null;
  subject_id?: string;
  user_id?: string;
  name?: string;
  difficulty?: number;
  importance?: number;
  confidence?: number;
  status?: TopicStatus;
  estimated_minutes?: number;
  created_at?: string;
};

export type StudySessionRow = {
  id: string;
  user_id: string;
  topic_id: string;
  planned_date: string;
  planned_minutes: number;
  status: StudySessionStatus;
  created_at: string;
};

export type StudySessionInsert = {
  id?: string;
  user_id: string;
  topic_id: string;
  planned_date: string;
  planned_minutes: number;
  status?: StudySessionStatus;
  created_at?: string;
};

export type StudySessionUpdate = {
  id?: string;
  user_id?: string;
  topic_id?: string;
  planned_date?: string;
  planned_minutes?: number;
  status?: StudySessionStatus;
  created_at?: string;
};

export type RevisionRow = {
  id: string;
  topic_id: string;
  user_id: string;
  due_date: string;
  interval_days: number;
  stage: number;
  done: boolean;
  created_at: string;
};

export type RevisionInsert = {
  id?: string;
  topic_id: string;
  user_id: string;
  due_date: string;
  interval_days: number;
  stage?: number;
  done?: boolean;
  created_at?: string;
};

export type RevisionUpdate = {
  id?: string;
  topic_id?: string;
  user_id?: string;
  due_date?: string;
  interval_days?: number;
  stage?: number;
  done?: boolean;
  created_at?: string;
};

export type FlashcardRow = {
  id: string;
  topic_id: string;
  question: string;
  answer: string;
  next_review_date: string;
  created_at: string;
};

export type FlashcardInsert = {
  id?: string;
  topic_id: string;
  question: string;
  answer: string;
  next_review_date?: string;
  created_at?: string;
};

export type FlashcardUpdate = {
  id?: string;
  topic_id?: string;
  question?: string;
  answer?: string;
  next_review_date?: string;
  created_at?: string;
};

export type QuizRow = {
  id: string;
  topic_id: string;
  user_id: string;
  created_at: string;
};

export type QuizInsert = {
  id?: string;
  topic_id: string;
  user_id: string;
  created_at?: string;
};

export type QuizUpdate = {
  id?: string;
  topic_id?: string;
  user_id?: string;
  created_at?: string;
};

export type QuizQuestionRow = {
  id: string;
  quiz_id: string;
  question: string;
  options: Json;
  correct_index: number;
  explanation: string;
  created_at: string;
};

export type QuizQuestionInsert = {
  id?: string;
  quiz_id: string;
  question: string;
  options: Json;
  correct_index: number;
  explanation?: string;
  created_at?: string;
};

export type QuizQuestionUpdate = {
  id?: string;
  quiz_id?: string;
  question?: string;
  options?: Json;
  correct_index?: number;
  explanation?: string;
  created_at?: string;
};

export type QuizAttemptRow = {
  id: string;
  user_id: string;
  quiz_id: string;
  score: number;
  total: number;
  created_at: string;
};

export type QuizAttemptInsert = {
  id?: string;
  user_id: string;
  quiz_id: string;
  score: number;
  total: number;
  created_at?: string;
};

export type QuizAttemptUpdate = {
  id?: string;
  user_id?: string;
  quiz_id?: string;
  score?: number;
  total?: number;
  created_at?: string;
};

export type PyqPaperRow = {
  id: string;
  user_id: string;
  subject_id: string;
  file_path: string;
  year: number | null;
  created_at: string;
};

export type PyqPaperInsert = {
  id?: string;
  user_id: string;
  subject_id: string;
  file_path: string;
  year?: number | null;
  created_at?: string;
};

export type PyqPaperUpdate = {
  id?: string;
  user_id?: string;
  subject_id?: string;
  file_path?: string;
  year?: number | null;
  created_at?: string;
};

export type PyqQuestionRow = {
  id: string;
  paper_id: string;
  subject_id: string;
  text: string;
  normalized_hash: string;
  topic_id: string | null;
  marks: number | null;
  created_at: string;
};

export type PyqQuestionInsert = {
  id?: string;
  paper_id: string;
  subject_id: string;
  text: string;
  normalized_hash: string;
  topic_id?: string | null;
  marks?: number | null;
  created_at?: string;
};

export type PyqQuestionUpdate = {
  id?: string;
  paper_id?: string;
  subject_id?: string;
  text?: string;
  normalized_hash?: string;
  topic_id?: string | null;
  marks?: number | null;
  created_at?: string;
};

export type LlmCacheRow = {
  id: string;
  key: string;
  response: Json;
  created_at: string;
};

export type LlmCacheInsert = {
  id?: string;
  key: string;
  response: Json;
  created_at?: string;
};

export type LlmCacheUpdate = {
  id?: string;
  key?: string;
  response?: Json;
  created_at?: string;
};

export type AchievementRow = {
  id: string;
  user_id: string;
  code: string;
  unlocked_at: string;
  created_at: string;
};

export type AchievementInsert = {
  id?: string;
  user_id: string;
  code: string;
  unlocked_at?: string;
  created_at?: string;
};

export type AchievementUpdate = {
  id?: string;
  user_id?: string;
  code?: string;
  unlocked_at?: string;
  created_at?: string;
};

export type StudyPlanShareRow = {
  id: string;
  user_id: string;
  token: string;
  title: string;
  revoked_at: string | null;
  created_at: string;
};

export type StudyPlanShareInsert = {
  id?: string;
  user_id: string;
  token: string;
  title?: string;
  revoked_at?: string | null;
  created_at?: string;
};

export type StudyPlanShareUpdate = {
  id?: string;
  user_id?: string;
  token?: string;
  title?: string;
  revoked_at?: string | null;
  created_at?: string;
};

export type LlmUsageLogRow = {
  id: string;
  user_id: string;
  task: string;
  provider: string;
  cache_hit: boolean;
  latency_ms: number;
  success: boolean;
  usage_date: string;
  created_at: string;
};

export type LlmUsageLogInsert = {
  id?: string;
  user_id: string;
  task: string;
  provider: string;
  cache_hit?: boolean;
  latency_ms?: number;
  success?: boolean;
  usage_date?: string;
  created_at?: string;
};

export type LlmUsageLogUpdate = {
  id?: string;
  user_id?: string;
  task?: string;
  provider?: string;
  cache_hit?: boolean;
  latency_ms?: number;
  success?: boolean;
  usage_date?: string;
  created_at?: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: ProfileInsert;
        Update: ProfileUpdate;
        Relationships: [];
      };
      subjects: {
        Row: SubjectRow;
        Insert: SubjectInsert;
        Update: SubjectUpdate;
        Relationships: [];
      };
      units: {
        Row: UnitRow;
        Insert: UnitInsert;
        Update: UnitUpdate;
        Relationships: [
          {
            foreignKeyName: "units_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      topics: {
        Row: TopicRow;
        Insert: TopicInsert;
        Update: TopicUpdate;
        Relationships: [
          {
            foreignKeyName: "topics_unit_id_fkey";
            columns: ["unit_id"];
            isOneToOne: false;
            referencedRelation: "units";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "topics_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      study_sessions: {
        Row: StudySessionRow;
        Insert: StudySessionInsert;
        Update: StudySessionUpdate;
        Relationships: [
          {
            foreignKeyName: "study_sessions_topic_id_fkey";
            columns: ["topic_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["id"];
          },
        ];
      };
      revisions: {
        Row: RevisionRow;
        Insert: RevisionInsert;
        Update: RevisionUpdate;
        Relationships: [
          {
            foreignKeyName: "revisions_topic_id_fkey";
            columns: ["topic_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["id"];
          },
        ];
      };
      flashcards: {
        Row: FlashcardRow;
        Insert: FlashcardInsert;
        Update: FlashcardUpdate;
        Relationships: [
          {
            foreignKeyName: "flashcards_topic_id_fkey";
            columns: ["topic_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["id"];
          },
        ];
      };
      quizzes: {
        Row: QuizRow;
        Insert: QuizInsert;
        Update: QuizUpdate;
        Relationships: [
          {
            foreignKeyName: "quizzes_topic_id_fkey";
            columns: ["topic_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_questions: {
        Row: QuizQuestionRow;
        Insert: QuizQuestionInsert;
        Update: QuizQuestionUpdate;
        Relationships: [
          {
            foreignKeyName: "quiz_questions_quiz_id_fkey";
            columns: ["quiz_id"];
            isOneToOne: false;
            referencedRelation: "quizzes";
            referencedColumns: ["id"];
          },
        ];
      };
      quiz_attempts: {
        Row: QuizAttemptRow;
        Insert: QuizAttemptInsert;
        Update: QuizAttemptUpdate;
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_quiz_id_fkey";
            columns: ["quiz_id"];
            isOneToOne: false;
            referencedRelation: "quizzes";
            referencedColumns: ["id"];
          },
        ];
      };
      pyq_papers: {
        Row: PyqPaperRow;
        Insert: PyqPaperInsert;
        Update: PyqPaperUpdate;
        Relationships: [
          {
            foreignKeyName: "pyq_papers_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
        ];
      };
      pyq_questions: {
        Row: PyqQuestionRow;
        Insert: PyqQuestionInsert;
        Update: PyqQuestionUpdate;
        Relationships: [
          {
            foreignKeyName: "pyq_questions_paper_id_fkey";
            columns: ["paper_id"];
            isOneToOne: false;
            referencedRelation: "pyq_papers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pyq_questions_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pyq_questions_topic_id_fkey";
            columns: ["topic_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["id"];
          },
        ];
      };
      llm_cache: {
        Row: LlmCacheRow;
        Insert: LlmCacheInsert;
        Update: LlmCacheUpdate;
        Relationships: [];
      };
      achievements: {
        Row: AchievementRow;
        Insert: AchievementInsert;
        Update: AchievementUpdate;
        Relationships: [];
      };
      study_plan_shares: {
        Row: StudyPlanShareRow;
        Insert: StudyPlanShareInsert;
        Update: StudyPlanShareUpdate;
        Relationships: [];
      };
      llm_usage_logs: {
        Row: LlmUsageLogRow;
        Insert: LlmUsageLogInsert;
        Update: LlmUsageLogUpdate;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      find_similar_pyq_pairs: {
        Args: {
          p_subject_id: string;
          p_threshold?: number;
        };
        Returns: Array<{
          q1_id: string;
          q2_id: string;
          similarity: number;
        }>;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type PublicSchema = Database["public"];
export type TableName = keyof PublicSchema["Tables"];
export type TableRow<T extends TableName> = PublicSchema["Tables"][T]["Row"];
export type TableInsert<T extends TableName> =
  PublicSchema["Tables"][T]["Insert"];
export type TableUpdate<T extends TableName> =
  PublicSchema["Tables"][T]["Update"];
