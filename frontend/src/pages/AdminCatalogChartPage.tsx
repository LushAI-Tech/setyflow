import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { adminCatalogSongQueryOptions, useUpdateCatalogSong } from '../api/catalog'
import { ChartEditor } from '../components/chart-editor/ChartEditor'
import { BackLink, PageError, PageLoading } from '../components/QueryStates'

/** A catalog song's chart in the Chart Editor (admins; public-domain songs only). */
export function AdminCatalogChartPage() {
  const { catalogSongId = '' } = useParams()
  const song = useQuery(adminCatalogSongQueryOptions(catalogSongId))
  const update = useUpdateCatalogSong()
  if (song.isPending) return <PageLoading />
  if (song.isError) return <PageError error={song.error} retry={() => song.refetch()} notFoundLabel="catalog song" />
  const s = song.data
  const back = `/admin/catalog/${s.id}`

  if (!s.publicDomain) {
    return (
      <>
        <BackLink to={back}>{s.title}</BackLink>
        <p className="text-white/70">
          Only public-domain songs carry lyrics and chords in the catalog.{' '}
          <Link to={back} className="text-violet hover:underline">
            Back to the song
          </Link>
        </p>
      </>
    )
  }
  return (
    <ChartEditor
      key={s.id}
      title={s.title}
      songKey={s.key}
      chart={s.chart}
      backTo={back}
      saving={update.isPending}
      saveError={update.error}
      onSave={(chart, done) => update.mutate({ id: s.id, chart }, { onSuccess: done })}
    />
  )
}
