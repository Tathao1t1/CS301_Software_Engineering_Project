import React, { useEffect, useMemo, useState } from 'react';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { ArrowUpDown, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { QuestionItem, QuestionStatus } from '../types/revision';
import { formatDueDateVN, getQuestionStatus, getTodayVN } from '../utils/vietnamDate';
import { MathText } from './MathText';

interface MyQuestionsViewProps {
  questions: QuestionItem[];
  initialOpenAdd?: boolean;
  onConsumeInitialOpenAdd?: () => void;
  onAddQuestion: (question: string, answer: string, topicTitle: string) => void;
  onEditQuestion: (id: string, question: string, answer: string, topicTitle: string) => void;
  onDeleteQuestion: (id: string) => void;
}

interface QuestionRow {
  id: string;
  question: string;
  answer: string;
  topicTitle: string;
  citation?: string;
  status: QuestionStatus;
  dueDate: string | null;
  dueLabel: string;
  editable: boolean;
}

const columnHelper = createColumnHelper<QuestionRow>();

export const MyQuestionsView: React.FC<MyQuestionsViewProps> = ({
  questions,
  initialOpenAdd = false,
  onConsumeInitialOpenAdd,
  onAddQuestion,
  onEditQuestion,
  onDeleteQuestion,
}) => {
  const today = getTodayVN();

  const [sorting, setSorting] = useState<SortingState>([]);
  const [topicFilter, setTopicFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Add / Edit modal state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formQuestion, setFormQuestion] = useState('');
  const [formAnswer, setFormAnswer] = useState('');
  const [formTopic, setFormTopic] = useState('Personal set');
  const [fieldErrors, setFieldErrors] = useState<{ question?: string; answer?: string }>({});

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState<QuestionRow | null>(null);

  useEffect(() => {
    if (initialOpenAdd) {
      openAddModal();
      onConsumeInitialOpenAdd?.();
    }
  }, [initialOpenAdd, onConsumeInitialOpenAdd]);

  const rows = useMemo<QuestionRow[]>(() => {
    return questions.map((q) => ({
      id: q.id,
      question: q.question,
      answer: q.answer,
      topicTitle: q.topicTitle,
      citation: q.citation,
      status: getQuestionStatus(q, today),
      dueDate: q.dueDate,
      dueLabel: formatDueDateVN(q.dueDate, today),
      editable: q.editable,
    }));
  }, [questions, today]);

  const uniqueTopics = useMemo(() => {
    return Array.from(new Set(rows.map((r) => r.topicTitle))).sort();
  }, [rows]);

  const filteredRows = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (topicFilter !== 'ALL' && row.topicTitle !== topicFilter) return false;
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (
        qLower &&
        !row.question.toLowerCase().includes(qLower) &&
        !row.answer.toLowerCase().includes(qLower) &&
        !row.topicTitle.toLowerCase().includes(qLower)
      ) {
        return false;
      }
      return true;
    });
  }, [rows, topicFilter, statusFilter, searchQuery]);

  const columns = useMemo(
    () => [
      columnHelper.accessor('question', {
        header: 'Question',
        cell: (info) => (
          <div className="max-w-sm space-y-1">
            <div className="text-sm font-medium text-[var(--sl-ink)] leading-snug">
              <MathText text={info.getValue()} />
            </div>
            {info.row.original.citation && (
              <p className="text-xs text-[var(--sl-ink-muted)]">
                {info.row.original.citation}
              </p>
            )}
          </div>
        ),
      }),
      columnHelper.accessor('answer', {
        header: 'Answer',
        cell: (info) => (
          <p className="max-w-xs text-sm text-[var(--sl-ink-secondary)] leading-snug line-clamp-3">
            {info.getValue()}
          </p>
        ),
      }),
      columnHelper.accessor('topicTitle', {
        header: 'Topic',
        cell: (info) => (
          <span className="text-sm text-[var(--sl-ink-secondary)] whitespace-nowrap">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor('status', {
        header: 'Status',
        cell: (info) => {
          const val = info.getValue();
          const colorClass =
            val === 'Mastered'
              ? 'text-[var(--sl-correct-ink)]'
              : val === 'Learning'
                ? 'text-[var(--sl-accent-ink)]'
                : 'text-[var(--sl-ink-muted)]';
          return (
            <span className={`text-sm font-medium whitespace-nowrap ${colorClass}`}>
              {val}
            </span>
          );
        },
      }),
      columnHelper.accessor('dueLabel', {
        header: 'Next review',
        sortingFn: (rowA, rowB) => {
          const a = rowA.original.dueDate ?? '9999-99-99';
          const b = rowB.original.dueDate ?? '9999-99-99';
          return a.localeCompare(b);
        },
        cell: (info) => (
          <span className="text-sm text-[var(--sl-ink-secondary)] tabular-nums whitespace-nowrap">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'actions',
        header: '',
        cell: (info) => {
          const row = info.row.original;
          if (!row.editable) {
            return (
              <span className="text-xs text-[var(--sl-ink-muted)] whitespace-nowrap">
                Course item
              </span>
            );
          }
          return (
            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => openEditModal(row)}
                aria-label="Edit question"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--sl-ink-secondary)] hover:text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)] transition-colors"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(row)}
                aria-label="Remove question"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--sl-ink-secondary)] hover:text-[var(--sl-notquite-ink)] hover:bg-[var(--sl-surface-subtle)] transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          );
        },
      }),
    ],
    [],
  );

  const table = useReactTable({
    data: filteredRows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  function openAddModal() {
    setEditingId(null);
    setFormQuestion('');
    setFormAnswer('');
    setFormTopic('Personal set');
    setFieldErrors({});
    setFormModalOpen(true);
  }

  function openEditModal(row: QuestionRow) {
    setEditingId(row.id);
    setFormQuestion(row.question);
    setFormAnswer(row.answer);
    setFormTopic(row.topicTitle);
    setFieldErrors({});
    setFormModalOpen(true);
  }

  function handleSaveQuestion(e: React.FormEvent) {
    e.preventDefault();
    const errors: { question?: string; answer?: string } = {};
    if (!formQuestion.trim()) {
      errors.question = 'Please enter a question prompt.';
    }
    if (!formAnswer.trim()) {
      errors.answer = 'Please enter the target answer.';
    }
    if (errors.question || errors.answer) {
      // Keep typed text intact and mark empty fields
      setFieldErrors(errors);
      return;
    }

    if (editingId) {
      onEditQuestion(editingId, formQuestion.trim(), formAnswer.trim(), formTopic.trim() || 'Personal set');
    } else {
      onAddQuestion(formQuestion.trim(), formAnswer.trim(), formTopic.trim() || 'Personal set');
    }
    setFormModalOpen(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--sl-ink)]">
            My questions
          </h1>
          <p className="mt-1 text-sm text-[var(--sl-ink-secondary)]">
            Personal and active revision items. Mastered marks questions scheduled 21 days or more away.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add question</span>
        </button>
      </div>

      {/* Filters & Search */}
      {rows.length > 0 && (
        <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-4 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--sl-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search questions or answers…"
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] focus:outline-2 focus:outline-[var(--sl-accent)]"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex gap-3">
            <select
              aria-label="Filter by topic"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)] focus:outline-2 focus:outline-[var(--sl-accent)]"
            >
              <option value="ALL">All topics</option>
              {uniqueTopics.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)] focus:outline-2 focus:outline-[var(--sl-accent)]"
            >
              <option value="ALL">All statuses</option>
              <option value="Unattempted">Unattempted</option>
              <option value="Learning">Learning</option>
              <option value="Mastered">Mastered</option>
            </select>
          </div>
        </div>
      )}

      {/* Empty State */}
      {rows.length === 0 ? (
        <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-8 text-center space-y-4">
          <h2 className="font-display text-lg font-semibold text-[var(--sl-ink)]">
            No questions yet
          </h2>
          <p className="text-sm text-[var(--sl-ink-secondary)] max-w-md mx-auto">
            Add your first question and answer pair to begin spaced repetition. You can include KaTeX math like <code className="font-mono text-xs">$E = mc^2$</code>.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Add your first question</span>
          </button>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-8 text-center space-y-3">
          <p className="font-medium text-sm text-[var(--sl-ink)]">No questions match those filters</p>
          <button
            type="button"
            onClick={() => {
              setTopicFilter('ALL');
              setStatusFilter('ALL');
              setSearchQuery('');
            }}
            className="text-sm font-medium text-[var(--sl-accent-ink)] hover:underline underline-offset-4"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          {/* Desktop TanStack Table */}
          <div className="hidden md:block bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr
                      key={headerGroup.id}
                      className="border-b border-[var(--sl-border)] bg-[var(--sl-surface-subtle)]"
                    >
                      {headerGroup.headers.map((header) => {
                        const canSort = header.column.getCanSort();
                        return (
                          <th
                            key={header.id}
                            className="px-4 py-3 text-xs font-semibold text-[var(--sl-ink-secondary)] whitespace-nowrap"
                          >
                            {header.isPlaceholder ? null : canSort ? (
                              <button
                                type="button"
                                onClick={header.column.getToggleSortingHandler()}
                                className="inline-flex items-center gap-1.5 hover:text-[var(--sl-ink)] transition-colors"
                              >
                                {flexRender(header.column.columnDef.header, header.getContext())}
                                <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                              </button>
                            ) : (
                              flexRender(header.column.columnDef.header, header.getContext())
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-[var(--sl-border)]">
                  {table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-[var(--sl-canvas)] transition-colors align-top"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-4 py-3.5">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Stacked List (zero horizontal overflow at 360px) */}
          <div className="md:hidden space-y-3">
            {table.getRowModel().rows.map((row) => {
              const item = row.original;
              return (
                <div
                  key={item.id}
                  className="bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--sl-ink-muted)]">
                    <span className="truncate">{item.topicTitle}</span>
                    <span className="shrink-0 font-medium text-[var(--sl-ink-secondary)]">
                      {item.status} · <span className="tabular-nums">{item.dueLabel}</span>
                    </span>
                  </div>

                  <div className="text-sm font-medium text-[var(--sl-ink)] leading-snug">
                    <MathText text={item.question} />
                  </div>

                  <p className="text-xs text-[var(--sl-ink-secondary)] leading-relaxed">
                    Answer: {item.answer}
                  </p>

                  {item.editable && (
                    <div className="pt-2 border-t border-[var(--sl-border)] flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[var(--sl-border)] text-xs font-medium text-[var(--sl-ink)]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[var(--sl-border)] text-xs font-medium text-[var(--sl-notquite-ink)]"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Add / Edit Question Dialog */}
      {formModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="question-modal-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <form
            onSubmit={handleSaveQuestion}
            className="w-full sm:max-w-lg bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div>
              <h2 id="question-modal-title" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
                {editingId ? 'Edit question' : 'Add personal question'}
              </h2>
              <p className="mt-1 text-xs text-[var(--sl-ink-muted)]">
                {editingId
                  ? 'Saving edits keeps your existing review schedule unchanged.'
                  : 'Both question and answer are required. Supports inline math like $O(\\log n)$.'}
              </p>
            </div>

            <div>
              <label htmlFor="q-prompt" className="block text-sm font-medium text-[var(--sl-ink)] mb-1">
                Question
              </label>
              <textarea
                id="q-prompt"
                rows={3}
                value={formQuestion}
                onChange={(e) => {
                  setFormQuestion(e.target.value);
                  if (fieldErrors.question) setFieldErrors((f) => ({ ...f, question: undefined }));
                }}
                placeholder="Write a recall prompt…"
                className={`w-full px-3.5 py-2.5 rounded-xl border bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] focus:outline-2 focus:outline-[var(--sl-accent)] ${
                  fieldErrors.question
                    ? 'border-[var(--sl-notquite-ink)]'
                    : 'border-[var(--sl-border)]'
                }`}
              />
              {fieldErrors.question && (
                <p className="mt-1 text-xs text-[var(--sl-notquite-ink)]">{fieldErrors.question}</p>
              )}
            </div>

            <div>
              <label htmlFor="q-answer" className="block text-sm font-medium text-[var(--sl-ink)] mb-1">
                Target answer (in words)
              </label>
              <textarea
                id="q-answer"
                rows={2}
                value={formAnswer}
                onChange={(e) => {
                  setFormAnswer(e.target.value);
                  if (fieldErrors.answer) setFieldErrors((f) => ({ ...f, answer: undefined }));
                }}
                placeholder="Write the core answer you want to recall…"
                className={`w-full px-3.5 py-2.5 rounded-xl border bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)] placeholder:text-[var(--sl-ink-muted)] focus:outline-2 focus:outline-[var(--sl-accent)] ${
                  fieldErrors.answer
                    ? 'border-[var(--sl-notquite-ink)]'
                    : 'border-[var(--sl-border)]'
                }`}
              />
              {fieldErrors.answer && (
                <p className="mt-1 text-xs text-[var(--sl-notquite-ink)]">{fieldErrors.answer}</p>
              )}
            </div>

            <div>
              <label htmlFor="q-topic" className="block text-sm font-medium text-[var(--sl-ink)] mb-1">
                Group
              </label>
              <input
                id="q-topic"
                type="text"
                value={formTopic}
                onChange={(e) => setFormTopic(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-canvas)] text-sm text-[var(--sl-ink)]"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--sl-border)] text-sm font-medium text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[var(--sl-accent)] hover:bg-[var(--sl-accent-hover)] text-[var(--sl-accent-fg)] text-sm font-medium"
              >
                {editingId ? 'Save changes' : 'Add question'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Remove Confirmation Dialog */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md bg-[var(--sl-surface)] border border-[var(--sl-border)] rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl">
            <h2 id="delete-title" className="font-display text-lg font-semibold text-[var(--sl-ink)]">
              Remove this question?
            </h2>
            <p className="text-sm text-[var(--sl-ink-secondary)] leading-relaxed">
              Removing this question also deletes its review history and schedule. This cannot be undone.
            </p>
            <div className="p-3 rounded-xl bg-[var(--sl-surface-subtle)] text-xs text-[var(--sl-ink-secondary)] line-clamp-2">
              {deleteTarget.question}
            </div>
            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--sl-border)] text-sm font-medium text-[var(--sl-ink)] hover:bg-[var(--sl-surface-subtle)]"
              >
                Keep question
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteQuestion(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sl-notquite-ink)] text-white text-sm font-medium hover:opacity-90"
              >
                Remove question
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
