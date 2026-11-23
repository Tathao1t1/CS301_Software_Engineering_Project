export type ThemeMode = 'light' | 'dark';
export type VisualDirection = 'cobalt' | 'sage';

export type QuestionSourceType = 'slide' | 'personal' | 'public';
export type QuestionStatus = 'Unattempted' | 'Learning' | 'Mastered';
export type RatingChoice = 'Hard' | 'Good' | 'Easy';

export interface QuestionItem {
  id: string;
  question: string;
  answer: string;
  sourceType: QuestionSourceType;
  courseId?: string;
  topicId?: string;
  topicTitle: string;
  /** e.g. "From Lecture 5, slide 12" */
  citation?: string;
  /** Supporting quote from the lecture slide, shown on demand */
  slideQuote?: string;
  /** Calendar day YYYY-MM-DD in Asia/Ho_Chi_Minh timezone, or null if not yet reviewed/scheduled */
  dueDate: string | null;
  /** Last scheduled interval in days (0 = unattempted) */
  intervalDays: number;
  reviewCount: number;
  /** Whether the learner owns/can edit/delete this personal question */
  editable: boolean;
}

export interface LectureTopic {
  id: string;
  courseId: string;
  lectureNumber: number;
  title: string;
  summary: string;
  started: boolean;
  /** Whether learner has completed or skipped "Write first, then compare" */
  writeFirstCompleted: boolean;
}

export interface Course {
  id: string;
  universityCode: string;
  courseCode: string;
  title: string;
  instructor: string;
  term: string;
  joined: boolean;
  studentId?: string;
  sharedToPool: boolean;
}

export interface PublicSet {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  started: boolean;
}

export interface UserAccount {
  name: string;
  email: string;
  avatarInitials: string;
  isUniversityPilot: boolean;
}

export interface CommunityPoolEntry {
  id: string;
  courseId: string;
  topicTitle: string;
  question: string;
  answer: string;
  revisingCount: number;
  contributorCount: number;
  groupedVariations: string[];
  isMissingFromMySet: boolean;
  importanceRank: number;
  votes: number;
  votedByMe: boolean;
  copiedToMySet: boolean;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'neutral' | 'success' | 'warning';
}

export type AppRoute =
  | 'signin'
  | 'home'
  | 'review'
  | 'join'
  | 'course'
  | 'questions'
  | 'community'
  | 'wireframes'
  | 'design-system';
