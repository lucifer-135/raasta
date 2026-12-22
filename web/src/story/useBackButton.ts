import { useEffect, useRef } from "react"

const onPage = () => Boolean((window.history.state as { page?: boolean } | null)?.page)

/**
 * Lets the browser's Back button close an open page of the app. Without this it leaves the site,
 * which on a phone is the first thing people press.
 */
export function useBackButton(open: boolean, close: () => void): void {
  const latestClose = useRef(close)
  useEffect(() => {
    latestClose.current = close
  })

  useEffect(() => {
    // The mark of an open page survives a reload, but the page does not.
    if (onPage()) window.history.replaceState(null, "")
    const goBack = () => {
      if (!onPage()) latestClose.current()
    }
    window.addEventListener("popstate", goBack)
    return () => window.removeEventListener("popstate", goBack)
  }, [])

  useEffect(() => {
    if (open && !onPage()) window.history.pushState({ page: true }, "")
    if (!open && onPage()) window.history.back()
  }, [open])
}
