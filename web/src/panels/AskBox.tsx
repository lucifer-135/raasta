import { useState, type FormEvent, type RefObject } from "react"
import { answerTo, type Answer } from "../ask/answer"
import { MAX_QUESTION_LENGTH, namedLanguage, type Language, type Question } from "../ask/question"
import { savedQuestions } from "../ask/savedQuestions"
import type { City } from "../data/types"
import { readQuestion } from "../report/client"

type Props = {
  city: City
  shownStormId: string
  /** The saved questions make room for the findings once a storm is played. */
  showSaved: boolean
  input: RefObject<HTMLInputElement | null>
  /** The language is the one the question names, or else the one it is written in. */
  onAnswer: (answer: Answer, language: Language) => void
}

/** Answers a question about the storms in its own language and shows the answer on the map. */
export function AskBox({ city, shownStormId, showSaved, input, onAnswer }: Props) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [reply, setReply] = useState<{ language: Language; text: string } | null>(null)

  const run = async (asked: string, find: (asked: string) => Promise<Question>, otherwise: string) => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      const answer = await answerTo(await find(asked), city, shownStormId)
      setReply(answer)
      onAnswer(answer, namedLanguage(asked) ?? answer.language)
    } catch (error) {
      const reason = error instanceof Error ? error.message : "The question could not be answered."
      setReply({ language: "en", text: `${reason} ${otherwise}` })
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const ask = (event: FormEvent) => {
    event.preventDefault()
    const question = text.trim()
    if (question) void run(question, readQuestion, "Choose one of the saved questions instead.")
  }

  return (
    <div className="ask">
      <form onSubmit={ask}>
        <label htmlFor="question">Ask about the floods</label>
        <div className="field">
          <input
            ref={input}
            id="question"
            type="text"
            enterKeyHint="send"
            autoComplete="off"
            maxLength={MAX_QUESTION_LENGTH}
            placeholder="हिंदी या English"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" className="fix" disabled={busy || !text.trim()}>
            {busy ? "Reading…" : "Ask"}
          </button>
        </div>
      </form>
      <div aria-live="polite">
        {reply && (
          <p className="answer" lang={reply.language}>
            {reply.text}
          </p>
        )}
      </div>
      {(showSaved || failed) && (
        <ul className="saved" aria-label="Saved questions">
          {savedQuestions.map(({ text: saved, question }) => (
            <li key={saved}>
              <button
                type="button"
                className="fix quiet"
                lang={question.language}
                disabled={busy}
                onClick={() => {
                  setText(saved)
                  void run(saved, async () => question, "Reload the page to try again.")
                }}
              >
                {saved}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="note">
        Adaption’s model finds what you ask about. The answer comes from the results stored in this app. Leave out
        personal details, because the question is sent to the model.
      </p>
    </div>
  )
}
