import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api/client'
import type { components } from '../api/schema'

type Item = components['schemas']['Item']
type ItemFormat = Item['format']

const FORMAT_LABELS: Record<ItemFormat, string> = {
  exam_concept: 'Exam concept',
  vocabulary: 'Vocabulary',
}

const inputClass = 'w-full rounded border border-gray-300 px-2 py-1'
const buttonClass = 'rounded border border-gray-300 px-3 py-1 hover:bg-gray-100 disabled:opacity-50'

export function ItemsPage() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api
      .GET('/api/items')
      .then(({ data }) => (data ? setItems(data) : setError('Could not load your items.')))
      .catch(() => setError('Could not load your items.'))
  }, [])

  async function add(question: string, answer: string, format: ItemFormat): Promise<boolean> {
    const { data } = await api.POST('/api/items', { body: { question, answer, format } })
    if (!data) {
      setError('Could not add the item.')
      return false
    }
    setError(null)
    setItems((current) => [data, ...(current ?? [])])
    return true
  }

  async function save(id: string, question: string, answer: string): Promise<boolean> {
    const { data } = await api.PATCH('/api/items/{item_id}', {
      params: { path: { item_id: id } },
      body: { question, answer },
    })
    if (!data) {
      setError('Could not save the item.')
      return false
    }
    setError(null)
    setItems((current) => (current ?? []).map((item) => (item.id === id ? data : item)))
    return true
  }

  async function remove(id: string) {
    const { response } = await api.DELETE('/api/items/{item_id}', {
      params: { path: { item_id: id } },
    })
    if (!response.ok) {
      setError('Could not remove the item.')
      return
    }
    setError(null)
    setItems((current) => (current ?? []).filter((item) => item.id !== id))
  }

  return (
    <>
      <section className="mt-8">
        <h2 className="text-lg font-semibold">Add item</h2>
        <AddItemForm onAdd={add} />
      </section>

      {error && (
        <p className="mt-4 text-red-700" role="alert">
          {error}
        </p>
      )}

      <section className="mt-8">
        <h2 className="text-lg font-semibold">My items</h2>
        {items === null && !error && <p className="mt-2">Loading…</p>}
        {items?.length === 0 && <p className="mt-2 text-gray-600">No items yet. Add your first one above.</p>}
        {items && items.length > 0 && (
          <table className="mt-2 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-gray-300">
                <th className="py-2 pr-4">Question</th>
                <th className="py-2 pr-4">Answer</th>
                <th className="py-2 pr-4">Format</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <ItemRow key={item.id} item={item} onSave={save} onRemove={remove} />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}

function AddItemForm({
  onAdd,
}: {
  onAdd: (question: string, answer: string, format: ItemFormat) => Promise<boolean>
}) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [format, setFormat] = useState<ItemFormat>('exam_concept')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const added = await onAdd(question, answer, format)
    setBusy(false)
    if (added) {
      setQuestion('')
      setAnswer('')
    }
  }

  return (
    <form className="mt-2 grid gap-3" onSubmit={submit}>
      <label className="grid gap-1">
        Question
        <textarea
          className={inputClass}
          rows={2}
          maxLength={2000}
          required
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
      </label>
      <label className="grid gap-1">
        Answer
        <textarea
          className={inputClass}
          rows={2}
          maxLength={2000}
          required
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
        />
      </label>
      <label className="grid gap-1">
        Format
        <select
          className={inputClass}
          value={format}
          onChange={(event) => setFormat(event.target.value as ItemFormat)}
        >
          {Object.entries(FORMAT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div>
        <button
          className={buttonClass}
          type="submit"
          disabled={busy || !question.trim() || !answer.trim()}
        >
          Add item
        </button>
      </div>
    </form>
  )
}

function ItemRow({
  item,
  onSave,
  onRemove,
}: {
  item: Item
  onSave: (id: string, question: string, answer: string) => Promise<boolean>
  onRemove: (id: string) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [question, setQuestion] = useState(item.question)
  const [answer, setAnswer] = useState(item.answer)

  function startEditing() {
    setQuestion(item.question)
    setAnswer(item.answer)
    setEditing(true)
  }

  async function saveEdit() {
    if (await onSave(item.id, question, answer)) setEditing(false)
  }

  if (editing) {
    return (
      <tr className="border-b border-gray-200 align-top">
        <td className="py-2 pr-4">
          <textarea
            className={inputClass}
            aria-label="Question"
            rows={2}
            maxLength={2000}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
          />
        </td>
        <td className="py-2 pr-4">
          <textarea
            className={inputClass}
            aria-label="Answer"
            rows={2}
            maxLength={2000}
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
          />
        </td>
        <td className="py-2 pr-4">{FORMAT_LABELS[item.format]}</td>
        <td className="py-2 whitespace-nowrap">
          <button
            className={buttonClass}
            type="button"
            disabled={!question.trim() || !answer.trim()}
            onClick={saveEdit}
          >
            Save
          </button>{' '}
          <button className={buttonClass} type="button" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </td>
      </tr>
    )
  }

  return (
    <tr className="border-b border-gray-200 align-top">
      <td className="py-2 pr-4 whitespace-pre-wrap">{item.question}</td>
      <td className="py-2 pr-4 whitespace-pre-wrap">{item.answer}</td>
      <td className="py-2 pr-4">{FORMAT_LABELS[item.format]}</td>
      <td className="py-2 whitespace-nowrap">
        {item.is_own && (
          <>
            <button className={buttonClass} type="button" onClick={startEditing}>
              Edit
            </button>{' '}
          </>
        )}
        <button className={buttonClass} type="button" onClick={() => onRemove(item.id)}>
          Remove
        </button>
      </td>
    </tr>
  )
}
