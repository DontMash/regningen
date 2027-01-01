import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/features/invoicing/database/schema.ts',
  out: './src/features/invoicing/database/migrations',
})
