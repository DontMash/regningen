import journal from './migrations/meta/_journal.json'

const files = import.meta.glob<string>('./migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/**
 * Drizzle's generated migrations, oldest first. Its own migrator needs a
 * filesystem. The database's `user_version` counts the ones it already has.
 */
export const migrations: string[] = journal.entries.map(({ tag }) => {
  const path = `./migrations/${tag}.sql`
  if (!Object.hasOwn(files, path))
    throw new Error(`Migration ${tag} is not bundled.`)
  return files[path]
})
