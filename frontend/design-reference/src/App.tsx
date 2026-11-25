/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { CommunityView } from './components/CommunityView';
import { CourseView } from './components/CourseView';
import { DesignSystemView } from './components/DesignSystemView';
import { HomeView } from './components/HomeView';
import { JoinCourseView } from './components/JoinCourseView';
import { MyQuestionsView } from './components/MyQuestionsView';
import { ReviewSessionView } from './components/ReviewSessionView';
import { Shell } from './components/Shell';
import { SignInView } from './components/SignInView';
import { WireframesView } from './components/WireframesView';
import {
  createInitialCourses,
  createInitialPoolEntries,
  createInitialPublicSets,
  createInitialQuestions,
  createInitialTopics,
} from './data/seedData';
import type {
  AppRoute,
  CommunityPoolEntry,
  Course,
  LectureTopic,
  PublicSet,
  QuestionItem,
  ThemeMode,
  ToastMessage,
  UserAccount,
  VisualDirection,
} from './types/revision';
import { getTodayVN, isDueTodayOrEarlier } from './utils/vietnamDate';

const FUV_USER: UserAccount = {
  name: 'Minh Anh Nguyen',
  email: 'minhanh@student.fulbright.edu.vn',
  avatarInitials: 'MA',
  isUniversityPilot: true,
};

const GENERAL_USER: UserAccount = {
  name: 'Khanh Linh Tran',
  email: 'khanhlinh.study@gmail.com',
  avatarInitials: 'KL',
  isUniversityPilot: false,
};

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [direction, setDirection] = useState<VisualDirection>('cobalt');
  const [simulatedKeyboardOpen, setSimulatedKeyboardOpen] = useState(false);
  const [simulateTimeout, setSimulateTimeout] = useState(false);

  const [signedInUser, setSignedInUser] = useState<UserAccount | null>(FUV_USER);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [route, setRoute] = useState<AppRoute>('home');

  const [courses, setCourses] = useState<Course[]>(() => createInitialCourses());
  const [topics, setTopics] = useState<LectureTopic[]>(() => createInitialTopics());
  const [publicSets, setPublicSets] = useState<PublicSet[]>(() => createInitialPublicSets());
  const [questions, setQuestions] = useState<QuestionItem[]>(() => createInitialQuestions());
  const [poolEntries, setPoolEntries] = useState<CommunityPoolEntry[]>(() =>
    createInitialPoolEntries(),
  );

  const [selectedCourseId, setSelectedCourseId] = useState<string>('cs203');
  const [reviewInitialGroupId, setReviewInitialGroupId] = useState<string | null>(null);
  const [openAddOnQuestions, setOpenAddOnQuestions] = useState(false);
  const [wireframeInitialTab, setWireframeInitialTab] = useState<'write-first' | 'community'>(
    'write-first',
  );
  const [wireframeTopicId, setWireframeTopicId] = useState<string>('cs203-l7');
  const [reviewSessionActive, setReviewSessionActive] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Sync theme and visual direction tokens onto <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (direction === 'sage') {
      root.setAttribute('data-direction', 'sage');
    } else {
      root.removeAttribute('data-direction');
    }
  }, [theme, direction]);

  const showToast = useCallback(
    (message: string, tone: ToastMessage['tone'] = 'neutral') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, message, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3400);
    },
    [],
  );

  const today = getTodayVN();
  const dueTodayCount = useMemo(() => {
    return questions.filter((q) => isDueTodayOrEarlier(q.dueDate, today)).length;
  }, [questions, today]);

  const joinedCourses = useMemo(() => courses.filter((c) => c.joined), [courses]);

  const communityMissingCount = useMemo(() => {
    const unlockedIds = new Set(joinedCourses.filter((c) => c.sharedToPool).map((c) => c.id));
    return poolEntries.filter(
      (e) => unlockedIds.has(e.courseId) && e.isMissingFromMySet && !e.copiedToMySet,
    ).length;
  }, [joinedCourses, poolEntries]);

  const handleSignInGoogle = (mode: 'fuv' | 'first-time') => {
    setSignInError(null);
    if (mode === 'first-time') {
      setSignedInUser(GENERAL_USER);
      setCourses((prev) => prev.map((c) => ({ ...c, joined: false, sharedToPool: false })));
      setTopics((prev) => prev.map((t) => ({ ...t, started: false, writeFirstCompleted: false })));
      setPublicSets((prev) => prev.map((s) => ({ ...s, started: false })));
      setQuestions([]);
      setRoute('home');
      showToast('Signed in with Google');
      return;
    }

    setSignedInUser(FUV_USER);
    setCourses(createInitialCourses());
    setTopics(createInitialTopics());
    setPublicSets(createInitialPublicSets());
    setQuestions(createInitialQuestions());
    setPoolEntries(createInitialPoolEntries());
    setSelectedCourseId('cs203');
    setRoute('home');
    showToast('Signed in as Minh Anh Nguyen');
  };

  const handleSimulateSignInCancel = () => {
    setSignInError(
      'Google sign-in was cancelled or did not complete. Please try again when you are ready.',
    );
  };

  const handleSignOut = () => {
    setSignedInUser(null);
    setSignInError(null);
    setReviewSessionActive(false);
    setRoute('signin');
  };

  const handleNavigate = (nextRoute: AppRoute) => {
    if (nextRoute === 'review') {
      setReviewInitialGroupId(null);
    }
    if (nextRoute === 'course' && joinedCourses.length === 0) {
      setRoute('join');
      return;
    }
    if (nextRoute === 'course' && !joinedCourses.some((c) => c.id === selectedCourseId)) {
      setSelectedCourseId(joinedCourses[0].id);
    }
    setRoute(nextRoute);
  };

  const handleUpdateQuestionSchedule = (
    questionId: string,
    nextIntervalDays: number,
    nextDueDate: string,
  ) => {
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId
          ? {
              ...q,
              intervalDays: nextIntervalDays,
              dueDate: nextDueDate,
              reviewCount: q.reviewCount + 1,
            }
          : q,
      ),
    );
  };

  const handleReportQuestion = (_questionId: string, _note: string) => {
    showToast("Thanks, we'll look into it");
  };

  const handleJoinCourseSuccess = (
    courseId: string,
    studentId: string,
    alreadyJoined: boolean,
  ) => {
    if (!alreadyJoined) {
      setCourses((prev) =>
        prev.map((c) => (c.id === courseId ? { ...c, joined: true, studentId } : c)),
      );
      showToast('Joined course', 'success');
    } else {
      showToast('You are already in this course — opened directly');
    }
    setSelectedCourseId(courseId);
    setRoute('course');
  };

  const handleStartTopic = (topicId: string) => {
    const todayStr = getTodayVN();
    setTopics((prev) =>
      prev.map((t) => (t.id === topicId ? { ...t, started: true } : t)),
    );
    setQuestions((prev) =>
      prev.map((q) =>
        q.topicId === topicId && q.dueDate === null
          ? { ...q, dueDate: todayStr }
          : q,
      ),
    );
    showToast('Topic started — questions added to today’s review', 'success');
  };

  const handleStartPublicSet = (setId: string) => {
    const todayStr = getTodayVN();
    setPublicSets((prev) =>
      prev.map((s) => (s.id === setId ? { ...s, started: true } : s)),
    );
    setQuestions((prev) => {
      const existing = prev.some((q) => q.topicId === setId);
      if (existing) {
        return prev.map((q) =>
          q.topicId === setId && q.dueDate === null ? { ...q, dueDate: todayStr } : q,
        );
      }
      const seededIelts = createInitialQuestions(todayStr).filter(
        (q) => q.topicId === setId,
      );
      return [...prev, ...seededIelts];
    });
    showToast('IELTS Academic Vocabulary added to your review', 'success');
  };

  const handleAddQuestion = (question: string, answer: string, topicTitle: string) => {
    const todayStr = getTodayVN();
    const newItem: QuestionItem = {
      id: `q-personal-${Date.now()}`,
      question,
      answer,
      sourceType: 'personal',
      topicId: 'personal-default',
      topicTitle,
      dueDate: todayStr,
      intervalDays: 0,
      reviewCount: 0,
      editable: true,
    };
    setQuestions((prev) => [newItem, ...prev]);
    showToast('Question added — due today', 'success');
  };

  const handleEditQuestion = (
    id: string,
    question: string,
    answer: string,
    topicTitle: string,
  ) => {
    // Keeps existing review schedule untouched
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, question, answer, topicTitle } : q)),
    );
    showToast('Question updated — review schedule kept', 'success');
  };

  const handleDeleteQuestion = (id: string) => {
    setQuestions((prev) => prev.filter((q) => q.id !== id));
    showToast('Question removed');
  };

  const handleShareCourseToPool = (courseId: string) => {
    setCourses((prev) =>
      prev.map((c) => (c.id === courseId ? { ...c, sharedToPool: true } : c)),
    );
    showToast('Questions shared — community pool unlocked', 'success');
  };

  const handleToggleShareCourse = (courseId: string) => {
    const target = courses.find((c) => c.id === courseId);
    const nextShared = !(target?.sharedToPool ?? false);
    setCourses((prev) =>
      prev.map((c) => (c.id === courseId ? { ...c, sharedToPool: nextShared } : c)),
    );
    showToast(
      nextShared
        ? `Shared ${target?.courseCode ?? 'course'} questions — community pool unlocked`
        : `Sharing paused for ${target?.courseCode ?? 'course'}`,
      nextShared ? 'success' : 'neutral',
    );
  };

  const handleCopyPoolEntry = (entry: CommunityPoolEntry) => {
    const todayStr = getTodayVN();
    setPoolEntries((prev) =>
      prev.map((e) => (e.id === entry.id ? { ...e, copiedToMySet: true } : e)),
    );
    const copiedQuestion: QuestionItem = {
      id: `q-pool-${Date.now()}`,
      question: entry.question,
      answer: entry.answer,
      sourceType: 'personal',
      courseId: entry.courseId,
      topicId: 'personal-default',
      topicTitle: entry.topicTitle,
      dueDate: todayStr,
      intervalDays: 0,
      reviewCount: 0,
      editable: true,
    };
    setQuestions((prev) => [copiedQuestion, ...prev]);
    showToast('Copied to your set — due today', 'success');
  };

  const handleToggleVotePool = (entryId: string) => {
    setPoolEntries((prev) =>
      prev.map((e) =>
        e.id === entryId
          ? {
              ...e,
              votedByMe: !e.votedByMe,
              votes: e.votedByMe ? e.votes - 1 : e.votes + 1,
            }
          : e,
      ),
    );
  };

  const handleSaveWriteFirstPairs = (
    topicId: string,
    pairs: { question: string; answer: string }[],
  ) => {
    const topic = topics.find((t) => t.id === topicId);
    const todayStr = getTodayVN();
    const created: QuestionItem[] = pairs.map((p, idx) => ({
      id: `q-wf-${Date.now()}-${idx}`,
      question: p.question,
      answer: p.answer,
      sourceType: 'personal',
      courseId: topic?.courseId,
      topicId: 'personal-default',
      topicTitle: topic?.title ?? 'Personal set',
      dueDate: todayStr,
      intervalDays: 0,
      reviewCount: 0,
      editable: true,
    }));
    setQuestions((prev) => [...created, ...prev]);
    handleStartTopic(topicId);
  };

  // Sign-in screen or Design System accessed from Sign-in
  if (!signedInUser && route !== 'design-system') {
    return (
      <>
        <SignInView
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          errorMessage={signInError}
          onSignInGoogle={handleSignInGoogle}
          onSimulateCancelError={handleSimulateSignInCancel}
          onOpenDesignSystem={() => setRoute('design-system')}
        />
        <ToastOverlay toasts={toasts} />
      </>
    );
  }

  // Design System viewed before sign-in
  if (!signedInUser && route === 'design-system') {
    return (
      <div className="min-h-dvh bg-[var(--sl-canvas)] text-[var(--sl-ink)] px-4 sm:px-8 py-6">
        <div className="max-w-5xl mx-auto space-y-6">
          <button
            type="button"
            onClick={() => setRoute('signin')}
            className="text-sm font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4"
          >
            ← Back to Sign-in
          </button>
          <DesignSystemView
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            direction={direction}
            onChangeDirection={setDirection}
            simulatedKeyboardOpen={simulatedKeyboardOpen}
            onToggleSimulatedKeyboard={() => setSimulatedKeyboardOpen((k) => !k)}
            onOpenReviewSession={() => {
              handleSignInGoogle('fuv');
              setRoute('review');
            }}
            onShowToast={(msg) => showToast(msg)}
          />
        </div>
        <ToastOverlay toasts={toasts} />
      </div>
    );
  }

  const activeCourse =
    courses.find((c) => c.id === selectedCourseId) ?? joinedCourses[0] ?? courses[0];

  return (
    <>
      <Shell
        user={signedInUser!}
        activeRoute={route}
        dueTodayCount={dueTodayCount}
        communityMissingCount={communityMissingCount}
        theme={theme}
        hideMobileBottomNav={route === 'review' && reviewSessionActive}
        onNavigate={handleNavigate}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onSignOut={handleSignOut}
      >
        {route === 'home' && (
          <HomeView
            user={signedInUser!}
            courses={courses}
            topics={topics}
            questions={questions}
            publicSets={publicSets}
            onStartReviewAll={() => {
              setReviewInitialGroupId(null);
              setRoute('review');
            }}
            onStartReviewGroup={(groupId) => {
              setReviewInitialGroupId(groupId);
              setRoute('review');
            }}
            onOpenCourse={(courseId) => {
              setSelectedCourseId(courseId);
              setRoute('course');
            }}
            onOpenJoinCourse={() => setRoute('join')}
            onOpenMyQuestions={(openAdd) => {
              setOpenAddOnQuestions(Boolean(openAdd));
              setRoute('questions');
            }}
            onOpenCommunity={(courseId) => {
              if (courseId) setSelectedCourseId(courseId);
              setRoute('community');
            }}
            onStartPublicSet={handleStartPublicSet}
          />
        )}

        {route === 'review' && (
          <ReviewSessionView
            questions={questions}
            initialGroupId={reviewInitialGroupId}
            simulateTimeout={simulateTimeout}
            onToggleSimulateTimeout={() => setSimulateTimeout((s) => !s)}
            simulatedKeyboardOpen={simulatedKeyboardOpen}
            onUpdateQuestionSchedule={handleUpdateQuestionSchedule}
            onReportQuestion={handleReportQuestion}
            onExitToHome={() => setRoute('home')}
            onSessionActiveChange={setReviewSessionActive}
          />
        )}

        {route === 'join' && (
          <JoinCourseView
            courses={courses}
            onJoinSuccess={handleJoinCourseSuccess}
            onBack={() => setRoute('home')}
          />
        )}

        {route === 'course' && activeCourse && (
          <div className="space-y-5">
            {joinedCourses.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--sl-surface-subtle)] border border-[var(--sl-border)]">
                  {joinedCourses.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCourseId(c.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        activeCourse.id === c.id
                          ? 'bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-xs'
                          : 'text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)]'
                      }`}
                    >
                      {c.courseCode}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setRoute('join')}
                  className="text-xs font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4 whitespace-nowrap"
                >
                  + Join another course
                </button>
              </div>
            )}

            <CourseView
              course={activeCourse}
              topics={topics.filter((t) => t.courseId === activeCourse.id)}
              questions={questions.filter((q) => q.courseId === activeCourse.id)}
              onStartTopic={handleStartTopic}
              onReviewTopic={(topicId) => {
                setReviewInitialGroupId(topicId);
                setRoute('review');
              }}
              onOpenWriteFirstWireframe={(topicId) => {
                setWireframeInitialTab('write-first');
                setWireframeTopicId(topicId);
                setRoute('wireframes');
              }}
              onOpenCommunityWireframe={(courseId) => {
                setSelectedCourseId(courseId);
                setRoute('community');
              }}
              onBackHome={() => setRoute('home')}
            />
          </div>
        )}

        {route === 'questions' && (
          <MyQuestionsView
            questions={questions}
            initialOpenAdd={openAddOnQuestions}
            onConsumeInitialOpenAdd={() => setOpenAddOnQuestions(false)}
            onAddQuestion={handleAddQuestion}
            onEditQuestion={handleEditQuestion}
            onDeleteQuestion={handleDeleteQuestion}
          />
        )}

        {route === 'community' && (
          <CommunityView
            courses={courses}
            questions={questions}
            poolEntries={poolEntries}
            selectedCourseId={selectedCourseId}
            onSelectCourse={(courseId) => setSelectedCourseId(courseId)}
            onToggleShareCourse={handleToggleShareCourse}
            onToggleVotePool={handleToggleVotePool}
            onCopyPoolEntry={handleCopyPoolEntry}
            onReportPoolEntry={() => showToast("Thanks, we'll look into it")}
            onOpenJoinCourse={() => setRoute('join')}
          />
        )}

        {route === 'wireframes' && (
          <WireframesView
            initialTab={wireframeInitialTab}
            courses={courses}
            topics={topics}
            questions={questions}
            poolEntries={poolEntries}
            selectedCourseId={selectedCourseId}
            selectedTopicId={wireframeTopicId}
            onShareCourseToPool={handleShareCourseToPool}
            onToggleVotePool={handleToggleVotePool}
            onCopyPoolEntry={handleCopyPoolEntry}
            onReportPoolEntry={() => showToast("Thanks, we'll look into it")}
            onSaveWriteFirstPairs={handleSaveWriteFirstPairs}
            onSkipWriteFirst={(topicId) => handleStartTopic(topicId)}
            onBack={() => setRoute('home')}
          />
        )}

        {route === 'design-system' && (
          <DesignSystemView
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            direction={direction}
            onChangeDirection={setDirection}
            simulatedKeyboardOpen={simulatedKeyboardOpen}
            onToggleSimulatedKeyboard={() => setSimulatedKeyboardOpen((k) => !k)}
            onOpenReviewSession={() => {
              setReviewInitialGroupId(null);
              setRoute('review');
            }}
            onShowToast={(msg) => showToast(msg)}
          />
        )}
      </Shell>
      <ToastOverlay toasts={toasts} />
    </>
  );
}

function ToastOverlay({ toasts }: { toasts: ToastMessage[] }) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="fixed bottom-16 lg:bottom-6 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 items-end pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto max-w-sm w-full sm:w-auto px-4 py-3 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-surface)] text-[var(--sl-ink)] shadow-lg flex items-center gap-2.5 text-sm font-medium"
        >
          {t.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[var(--sl-correct-ink)] shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[var(--sl-accent)] shrink-0" />
          )}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}
