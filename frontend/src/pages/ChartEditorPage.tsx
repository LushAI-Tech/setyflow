import { useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { songQueryOptions, useUpdateSong } from '../api/songs'
import { ChartEditor } from '../components/chart-editor/ChartEditor'
import { PageError, PageLoading } from '../components/QueryStates'

/** A library song's chart in the Chart Editor. */
export function ChartEditorPage() {
  const { songId = '' } = useParams()
  const song = useQuery(songQueryOptions(songId))
  const update = useUpdateSong()
  if (song.isPending) return <PageLoading />
  if (song.isError) return <PageError error={song.error} retry={() => song.refetch()} notFoundLabel="song" />
  const s = song.data
  return (
    <ChartEditor
      key={s.id}
      title={s.title}
      songKey={s.key}
      chart={s.chart}
      backTo={`/my-songs/${s.id}`}
      saving={update.isPending}
      saveError={update.error}
      onSave={(chart, done) => update.mutate({ id: s.id, chart }, { onSuccess: done })}
    />
  )
}
