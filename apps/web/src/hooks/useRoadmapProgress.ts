import { useEffect, useState } from 'react'
import type { RoadmapProgressResponse } from '@preParena/shared'
import { apiErrorMessage } from '../lib/api'
import { roadmapApi } from '../lib/roadmap'

/** Loads the user's roadmap state and question-bank tallies once per mount. */
export function useRoadmapProgress() {
  const [progress, setProgress] = useState<RoadmapProgressResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    roadmapApi
      .progress()
      .then((p) => active && setProgress(p))
      .catch((err) => active && setError(apiErrorMessage(err, 'Could not load your roadmap progress')))
    return () => {
      active = false
    }
  }, [])

  return { progress, error, loading: !progress && !error }
}
