import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, Info } from 'lucide-react';
import { KNOWN_UNIVERSITIES } from '../data/seedData';
import type { Course } from '../types/revision';

interface JoinCourseViewProps {
  courses: Course[];
  onJoinSuccess: (courseId: string, studentId: string, alreadyJoined: boolean) => void;
  onBack: () => void;
}

export const JoinCourseView: React.FC<JoinCourseViewProps> = ({
  courses,
  onJoinSuccess,
  onBack,
}) => {
  const [universityCode, setUniversityCode] = useState('FUV');
  const [studentId, setStudentId] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const uni = universityCode.trim().toUpperCase();
    const sid = studentId.trim();
    const code = courseCode.trim().toUpperCase();

    if (!uni || !sid || !code) {
      setErrorMessage('Please fill in your university code, student ID, and course code.');
      return;
    }

    if (!KNOWN_UNIVERSITIES[uni]) {
      setErrorMessage(
        `University code "${uni}" is unknown. Check your university code (for example, FUV).`,
      );
      return;
    }

    const matchedCourse = courses.find(
      (c) => c.universityCode.toUpperCase() === uni && c.courseCode.toUpperCase() === code,
    );

    if (!matchedCourse) {
      setErrorMessage(
        `Course code "${code}" is unknown at ${uni}. Try CS203, AI301, or ECON102.`,
      );
      return;
    }

    setErrorMessage(null);
    onJoinSuccess(matchedCourse.id, sid, matchedCourse.joined);
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="min-h-[40px] inline-flex items-center gap-2 text-sm font-medium text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Home</span>
      </button>

      <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-6 sm:p-8 space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--sl-ink)]">
            Join a university course
          </h1>
          <p className="mt-1.5 text-sm text-[var(--sl-ink-secondary)]">
            Public sets like IELTS Academic Vocabulary need none of these fields.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--sl-notquite-border)] bg-[var(--sl-notquite-bg)] p-3.5 flex items-start gap-2.5 text-sm text-[var(--sl-notquite-ink)]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="uni-code"
              className="block text-sm font-medium text-[var(--sl-ink)] mb-1.5"
            >
              University code
            </label>
            <input
              id="uni-code"
              type="text"
              value={universityCode}
              onChange={(e) => setUniversityCode(e.target.value)}
              placeholder="e.g. FUV"
              autoComplete="organization"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] text-sm font-mono uppercase focus:outline-2 focus:outline-[var(--sl-accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="student-id"
              className="block text-sm font-medium text-[var(--sl-ink)] mb-1.5"
            >
              Student ID
            </label>
            <input
              id="student-id"
              type="text"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="e.g. 230184"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] text-sm font-mono focus:outline-2 focus:outline-[var(--sl-accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="course-code"
              className="block text-sm font-medium text-[var(--sl-ink)] mb-1.5"
            >
              Course code
            </label>
            <input
              id="course-code"
              type="text"
              value={courseCode}
              onChange={(e) => setCourseCode(e.target.value)}
              placeholder="e.g. ECON102 or CS203"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] text-sm font-mono uppercase focus:outline-2 focus:outline-[var(--sl-accent)]"
            />
            <p className="mt-1.5 text-xs text-[var(--sl-ink-muted)]">
              Available pilot courses at FUV: CS203, AI301 (joined), ECON102 (available to join).
            </p>
          </div>

          {/* Plain-language notice required by brief */}
          <div className="rounded-xl bg-[var(--sl-surface-subtle)] p-4 flex items-start gap-2.5 text-xs sm:text-sm text-[var(--sl-ink-secondary)] leading-relaxed">
            <Info className="w-4 h-4 text-[var(--sl-ink-muted)] shrink-0 mt-0.5" />
            <p>
              Your student ID is stored to count pilot participants, and review results are used in the background to improve the pilot. There is no separate consent step.
            </p>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--sl-border)] hover:bg-[var(--sl-surface-subtle)] text-sm font-medium text-[var(--sl-ink)] transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium transition-colors whitespace-nowrap"
            >
              Join course
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
